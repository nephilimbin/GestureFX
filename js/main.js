// 主控：摄像头初始化、WebGL 上下文、HandTracker + RippleEffect 装配、主循环、坐标镜像、调试窗
import { HandTracker } from "./hand-tracker.js";
import { RippleEffect } from "./effects/ripple.js";

const stage = document.getElementById("stage");
const video = document.getElementById("cam");
const overlay = document.getElementById("overlay");
const overlayMsg = document.getElementById("overlay-msg");
const statusEl = document.getElementById("status");
const debugCanvas = document.getElementById("debug-canvas");
const dctx = debugCanvas.getContext("2d");

const gl = stage.getContext("webgl", { antialias: false, alpha: false });
if (!gl) {
  showOverlay("当前浏览器不支持 WebGL，请换 Chrome / Safari 最新版");
  throw new Error("WebGL not supported");
}

const tracker = new HandTracker({ numHands: 1 });
const effect = new RippleEffect();

// effect 必须先 init 才能调 resize：未初始化时 resize 只同步画布尺寸，不碰 effect
let effectReady = false;

let lastVideoTime = -1;
let fpsTime = performance.now();
let fpsFrames = 0;
let curFps = 0;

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
}

async function main() {
  try {
    statusEl.textContent = "加载手部识别模型…";
    await tracker.init();
    await startCamera();
    statusEl.textContent = "已就绪 · 移动食指";
    hideOverlay();
  } catch (err) {
    console.error(err);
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
  let detection = { active: false, x: 0, y: 0, landmarks: null };
  if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    detection = tracker.detect(video, now);
  }

  // 坐标镜像：MediaPipe 基于原始未镜像 video，显示空间需翻转 x
  const nx = detection.active ? 1 - detection.x : 0;
  const ny = detection.active ? detection.y : 0;
  effect.onPointer(nx, ny, detection.active);
  effect.render(now);

  drawDebug(detection);
  statusEl.textContent = `${detection.active ? "追踪中" : "未检测"} · ${curFps}fps`;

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

// 调试窗：绘制摄像头画面 + 手部骨架 + 食指尖高亮（canvas 用 CSS 镜像，故画原始坐标）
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
    dctx.beginPath();
    dctx.arc(lm[i].x * w, lm[i].y * h, i === 8 ? 5 : 3, 0, Math.PI * 2);
    dctx.fillStyle = i === 8 ? "#ff3030" : "#ffd000";
    dctx.fill();
  }
}

main();
