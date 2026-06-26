// 主控：摄像头、WebGL、HandTracker + RippleEffect、主循环、坐标镜像、调试窗、日志
import { HandTracker } from "./hand-tracker.js";
import { RippleEffect } from "./effects/ripple.js";
import * as logger from "./logger.js";

const stage = document.getElementById("stage");
const video = document.getElementById("cam");
const overlay = document.getElementById("overlay");
const overlayMsg = document.getElementById("overlay-msg");
const statusEl = document.getElementById("status");
const debugCanvas = document.getElementById("debug-canvas");
const dctx = debugCanvas.getContext("2d");

// 日志面板：绑定列表容器 + 导出/清空按钮
logger.initLogger({ list: document.getElementById("log-list") });
document.getElementById("log-export").addEventListener("click", () => logger.exportLog());
document.getElementById("log-clear").addEventListener("click", () => logger.clearLog());

const gl = stage.getContext("webgl", { antialias: false, alpha: false });
if (!gl) {
  logger.error("WebGL 不可用");
  showOverlay("当前浏览器不支持 WebGL，请换 Chrome / Safari 最新版");
  throw new Error("WebGL not supported");
}

const tracker = new HandTracker({ numHands: 1 });
const effect = new RippleEffect();

// effect 必须先 init 才能调 resize：未初始化时 resize 只同步画布尺寸，不碰 effect
let effectReady = false;

let lastVideoTime = -1;
let prevTips = null; // 上一帧五指尖（镜像后坐标），用于帧间速度计算；丢检测时保留不清空
let fpsTime = performance.now();
let fpsFrames = 0;
let curFps = 0;

// active 保持（hold）：检测到手后保持一段时间「有手」状态，
// 让稀疏检测（demo 下识别率低）也能维持连贯追踪；代价是无手时偶发误检会短暂注入
const HOLD_FRAMES = 30; // 保持帧数（约 0.5 秒@60fps）
let activeHold = 0;
let smoothActive = false;
let lastSmoothActive = false;

// 心跳统计：每秒汇总，raw 与平滑双指标，便于调参
let hbStart = performance.now();
let hbFrames = 0;
let hbRawActiveFrames = 0; // 原始检测到手 的帧数
let hbActiveFrames = 0; // 平滑后判定有手 的帧数
let hbMaxSpeed = 0;
let hbInjectTips = 0;

function showOverlay(msg) {
  overlayMsg.textContent = msg;
  overlay.classList.remove("hidden");
}
function hideOverlay() {
  overlay.classList.add("hidden");
}

// 画布随窗口尺寸更新；仅尺寸变化时才重建水波网格，避免每帧清零
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.floor(window.innerWidth * dpr);
  const h = Math.floor(window.innerHeight * dpr);
  if (stage.width !== w || stage.height !== h) {
    stage.width = w;
    stage.height = h;
    if (effectReady) effect.resize(w, h);
  }
}

async function startCamera() {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: false,
  });
  video.srcObject = stream;
  await video.play();
  logger.info(`摄像头就绪 ${video.videoWidth}x${video.videoHeight}`);
}

async function main() {
  logger.info("启动 GestureFX");
  try {
    statusEl.textContent = "加载手部识别模型…";
    await tracker.init();
    logger.info("手部识别模型加载完成");
    await startCamera();
    statusEl.textContent = "已就绪 · 划动手指";
    hideOverlay();
  } catch (err) {
    logger.error("初始化失败: " + (err && err.message ? err.message : err));
    const msg =
      err && err.name === "NotAllowedError"
        ? "摄像头权限被拒绝，请在浏览器设置中允许后刷新"
        : "初始化失败：" + (err && err.message ? err.message : err);
    showOverlay(msg);
    statusEl.textContent = "出错";
    return;
  }

  // 先同步画布到窗口尺寸，再初始化 effect（init 内部会按当前画布尺寸建网格）
  resize();
  effect.init(gl, video, stage);
  effectReady = true;
  window.addEventListener("resize", resize);
  requestAnimationFrame(loop);
}

function loop(now) {
  // 帧率统计（每 0.5s 更新一次）
  fpsFrames++;
  if (now - fpsTime >= 500) {
    curFps = Math.round((fpsFrames * 1000) / (now - fpsTime));
    fpsTime = now;
    fpsFrames = 0;
  }

  resize();

  // 仅在新视频帧时检测，避免对同一帧重复推理
  let detection = { active: false, fingertips: [], landmarks: null };
  if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    detection = tracker.detect(video, now);
  }

  // hold：检测到则刷新保持期，否则递减；保持期内认为有手，保证稀疏检测下的连贯性
  if (detection.active) {
    activeHold = HOLD_FRAMES;
  } else if (activeHold > 0) {
    activeHold--;
  }
  smoothActive = activeHold > 0;

  // 构造带速度的指尖列表：镜像 x 到显示空间，speed 为本帧归一化移动距离
  const tips = [];
  if (detection.active && detection.fingertips.length) {
    const ft = detection.fingertips;
    for (let i = 0; i < ft.length; i++) {
      const nx = 1 - ft[i].x;
      const ny = ft[i].y;
      let speed = 0;
      if (prevTips && prevTips[i]) {
        speed = Math.hypot(nx - prevTips[i].x, ny - prevTips[i].y);
        // 瞬移（手离开画面再从别处回来）不计为划动，避免一次巨型波纹
        if (speed > 0.3) speed = 0;
      }
      tips.push({ x: nx, y: ny, speed });
    }
    prevTips = tips.map((t) => ({ x: t.x, y: t.y }));
  }
  // 丢检测时不清空 prevTips，让恢复检测后的速度计算保持连续

  // 仅平滑判定为「有手」时才注入，过滤误检产生的杂波；否则传空让 effect 进入 calming
  effect.onPointers(smoothActive ? tips : []);
  effect.render(now);

  // —— 心跳：同时统计 raw 与平滑活跃率，便于判断置信度/阈值是否合适 ——
  hbFrames++;
  if (detection.active) hbRawActiveFrames++;
  if (smoothActive) {
    hbActiveFrames++;
    for (const t of tips) {
      if (t.speed > hbMaxSpeed) hbMaxSpeed = t.speed;
      if (t.speed > 0.0015) hbInjectTips++;
    }
  }
  if (smoothActive !== lastSmoothActive) {
    logger.info(smoothActive ? ">> 检测到手" : "<< 丢失手");
    lastSmoothActive = smoothActive;
  }
  if (now - hbStart >= 1000) {
    const rawRate = hbFrames ? Math.round((hbRawActiveFrames / hbFrames) * 100) : 0;
    const rate = hbFrames ? Math.round((hbActiveFrames / hbFrames) * 100) : 0;
    logger.info(
      `心跳 ${curFps}fps raw${rawRate}% 平滑${rate}% 最大速${hbMaxSpeed.toFixed(4)} 注入${hbInjectTips}`,
    );
    hbStart = now;
    hbFrames = 0;
    hbRawActiveFrames = 0;
    hbActiveFrames = 0;
    hbMaxSpeed = 0;
    hbInjectTips = 0;
  }

  drawDebug(detection);
  if (smoothActive) {
    let mx = 0;
    for (const t of tips) if (t.speed > mx) mx = t.speed;
    statusEl.textContent = `追踪中 指尖${tips.length} 最大速${mx.toFixed(3)} · ${curFps}fps`;
  } else {
    statusEl.textContent = `未检测 · ${curFps}fps`;
  }

  requestAnimationFrame(loop);
}

// 手部 21 关键点骨架连线（用于调试窗绘制）
const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

// 五个指尖索引集合（调试窗高亮）
const FINGERTIP_SET = new Set([4, 8, 12, 16, 20]);

// 调试窗：绘制摄像头画面 + 手部骨架 + 五指尖高亮（canvas 用 CSS 镜像，故画原始坐标）
function drawDebug(detection) {
  const w = debugCanvas.width;
  const h = debugCanvas.height;
  dctx.clearRect(0, 0, w, h);
  dctx.drawImage(video, 0, 0, w, h);
  if (!detection.landmarks) return;

  const lm = detection.landmarks;
  dctx.strokeStyle = "rgba(80, 220, 120, 0.85)";
  dctx.lineWidth = 2;
  for (const [a, b] of HAND_CONNECTIONS) {
    dctx.beginPath();
    dctx.moveTo(lm[a].x * w, lm[a].y * h);
    dctx.lineTo(lm[b].x * w, lm[b].y * h);
    dctx.stroke();
  }
  for (let i = 0; i < lm.length; i++) {
    const isTip = FINGERTIP_SET.has(i);
    dctx.beginPath();
    dctx.arc(lm[i].x * w, lm[i].y * h, isTip ? 5 : 3, 0, Math.PI * 2);
    dctx.fillStyle = isTip ? "#ff3030" : "#ffd000";
    dctx.fill();
  }
}

main();
