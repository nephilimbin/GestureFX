// LensFrame — 多区域手势取景框 + 可切换滤镜
//
// 配置驱动：REGION_DEFS 定义每个区域（哪两根手指 + 默认滤镜 + 描边色），
// 动态生成 viewport 与 GUI。加新区域只需往数组加一项。
//
// 每个区域：双手各取两指尖 → 四角四边形 → clip-path 裁滤镜视频。
// 手指合并（张开度低于阈值）则该区域不显示。

import { createLensGesture } from './gesture.js';

const videoEl = document.getElementById('cam');
const layersEl = document.getElementById('layers');
const frameCanvas = document.getElementById('frame');
const fctx = frameCanvas.getContext('2d');
const statusEl = document.getElementById('status');
const hintEl = document.getElementById('hint');
const recEl = document.getElementById('rec');
const timeEl = document.getElementById('time');
const tagTREl = document.getElementById('tagTR');
const tagBLEl = document.getElementById('tagBL');

// ---------- 滤镜库 ----------
// 离屏 canvas（canvas 滤镜下采样复用，避免每帧重建）
const offCanvas = document.createElement('canvas');
const offCtx = offCanvas.getContext('2d');
// 像素化（马赛克）：下采样→上采样，drawImage 技巧，GPU 友好（非逐像素，性能好）
function pixelate(ctx, video, w, h) {
  const size = 14; // 马赛克块大小（像素）
  const sw = Math.max(1, Math.floor(w / size));
  const sh = Math.max(1, Math.floor(h / size));
  ctx.imageSmoothingEnabled = false;
  offCanvas.width = sw;
  offCanvas.height = sh;
  offCtx.drawImage(video, 0, 0, sw, sh);
  ctx.drawImage(offCanvas, 0, 0, sw, sh, 0, 0, w, h);
}
// 真·热成像 LUT（按亮度 0-255 预计算伪彩色：蓝→紫→红→橙→白）
const THERMAL_LUT = (() => {
  const lut = new Uint8ClampedArray(256 * 3);
  const stops = [
    [0, [10, 0, 60]], [0.2, [30, 0, 160]], [0.4, [150, 0, 180]],
    [0.6, [255, 40, 50]], [0.8, [255, 160, 0]], [1, [255, 255, 200]],
  ];
  for (let v = 0; v < 256; v++) {
    const t = v / 255;
    let c = stops[stops.length - 1][1];
    for (let i = 1; i < stops.length; i++) {
      if (t <= stops[i][0]) {
        const [t0, c0] = stops[i - 1], [t1, c1] = stops[i];
        const k = (t - t0) / (t1 - t0);
        c = [c0[0] + (c1[0] - c0[0]) * k, c0[1] + (c1[1] - c0[1]) * k, c0[2] + (c1[2] - c0[2]) * k];
        break;
      }
    }
    lut[v * 3] = c[0]; lut[v * 3 + 1] = c[1]; lut[v * 3 + 2] = c[2];
  }
  return lut;
})();
// 真·热成像：亮度→伪彩 LUT（逐像素，320 宽低分辨率处理再放大）
function thermal(ctx, video, w, h) {
  const sw = 320, sh = Math.max(1, Math.round(sw * h / w));
  offCanvas.width = sw; offCanvas.height = sh;
  offCtx.drawImage(video, 0, 0, sw, sh);
  const img = offCtx.getImageData(0, 0, sw, sh);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) | 0;
    d[i] = THERMAL_LUT[lum * 3];
    d[i + 1] = THERMAL_LUT[lum * 3 + 1];
    d[i + 2] = THERMAL_LUT[lum * 3 + 2];
  }
  offCtx.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(offCanvas, 0, 0, sw, sh, 0, 0, w, h);
}
// 边缘线稿：Sobel 边缘检测，黑底亮线（逐像素，320 宽处理）
function edges(ctx, video, w, h) {
  const sw = 320, sh = Math.max(1, Math.round(sw * h / w));
  offCanvas.width = sw; offCanvas.height = sh;
  offCtx.drawImage(video, 0, 0, sw, sh);
  const src = offCtx.getImageData(0, 0, sw, sh).data;
  const gray = new Float32Array(sw * sh);
  for (let p = 0, i = 0; i < src.length; p++, i += 4) {
    gray[p] = 0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2];
  }
  const out = offCtx.createImageData(sw, sh);
  const od = out.data;
  for (let y = 1; y < sh - 1; y++) {
    for (let x = 1; x < sw - 1; x++) {
      const i = y * sw + x;
      const gx = -gray[i - sw - 1] - 2 * gray[i - 1] - gray[i + sw - 1] + gray[i - sw + 1] + 2 * gray[i + 1] + gray[i + sw + 1];
      const gy = -gray[i - sw - 1] - 2 * gray[i - sw] - gray[i - sw + 1] + gray[i + sw - 1] + 2 * gray[i + sw] + gray[i + sw + 1];
      const g = Math.min(255, Math.hypot(gx, gy));
      const oi = i * 4;
      od[oi] = od[oi + 1] = od[oi + 2] = g; od[oi + 3] = 255;
    }
  }
  offCtx.putImageData(out, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(offCanvas, 0, 0, sw, sh, 0, 0, w, h);
}

// canvas 滤镜的逐帧渲染函数表（ctx, video, w, h）。加新 canvas 滤镜只需在此登记。
const CANVAS_FX = { 像素化: pixelate, 真热成像: thermal, 边缘线稿: edges };

const FILTERS = [
  { name: '复古胶片', filter: 'sepia(0.45) saturate(1.5) hue-rotate(-12deg) contrast(1.12) brightness(1.05)', fx: ['vignette', 'scanlines', 'grain'] },
  { name: '赛博霓虹', filter: 'saturate(2.4) hue-rotate(170deg) contrast(1.25) brightness(1.08)', fx: ['vignette'] },
  { name: '黑白素描', filter: 'grayscale(1) contrast(1.45) brightness(1.05)', fx: ['vignette'] },
  { name: '模糊柔焦', filter: 'blur(4px) brightness(1.12) saturate(1.25)', fx: [] },
  { name: '反色负片', filter: 'invert(1) hue-rotate(180deg)', fx: [] },
  { name: '热成像', filter: 'sepia(1) saturate(3.2) hue-rotate(-20deg) contrast(1.25) brightness(1.05)', fx: ['vignette'] },
  { name: '暖阳', filter: 'sepia(0.55) saturate(1.7) hue-rotate(-18deg) brightness(1.12) contrast(1.05)', fx: ['vignette'] },
  { name: '冷夜', filter: 'saturate(1.4) hue-rotate(200deg) brightness(0.92) contrast(1.12)', fx: ['vignette', 'scanlines'] },
  { name: '鲜艳', filter: 'saturate(2.8) contrast(1.25) brightness(1.05)', fx: [] },
  { name: '矩阵', filter: 'sepia(1) saturate(2.2) hue-rotate(55deg) brightness(0.95) contrast(1.1)', fx: ['scanlines'] },
  { name: '日落渐变', filter: 'saturate(1.3) contrast(1.05) brightness(1.05)', fx: ['grad1', 'vignette'] },
  { name: '青橙电影', filter: 'contrast(1.15) saturate(1.2)', fx: ['grad2', 'vignette'] },
  { name: '暗调电影', filter: 'brightness(0.82) saturate(0.85) contrast(1.22)', fx: ['vignette'] },
  { name: '过曝', filter: 'brightness(1.4) contrast(0.92) saturate(1.3)', fx: [] },
  { name: '像素化', filter: '', fx: [], canvas: true },
  { name: '真热成像', filter: '', fx: [], canvas: true },
  { name: '边缘线稿', filter: '', fx: [], canvas: true },
];
const FX_LAYERS = ['vignette', 'scanlines', 'grain', 'grad1', 'grad2'];

// ---------- 区域定义（手指对 + 默认滤镜 + 描边色） ----------
// 关键点：拇指4 / 食指8 / 中指12 / 无名指16 / 小指20
const REGION_DEFS = [
  { id: 'r1', name: '1 · 拇指+食指', tips: [4, 8], filter: '复古胶片' },
  { id: 'r2', name: '2 · 食指+中指', tips: [8, 12], filter: '赛博霓虹' },
  { id: 'r3', name: '3 · 中指+无名指', tips: [12, 16], filter: '黑白素描' },
  { id: 'r4', name: '4 · 无名指+小指', tips: [16, 20], filter: '反色负片' },
];

// GUI 配置（每区域 filter/show + 共用张开阈值）
const config = { openThr: 0.45, extThr: 1.0 };
const viewports = {};
for (const def of REGION_DEFS) {
  config[def.id + 'Filter'] = def.filter;
  config[def.id + 'Show'] = true;
}

let state = { handsCount: 0, hands: [] };
let shown = false;
let startTime = 0;

// ---------- 动态创建 viewport ----------
function buildViewports() {
  for (const def of REGION_DEFS) {
    const vp = document.createElement('div');
    vp.className = 'viewport';
    vp.innerHTML =
      '<video class="camFx" playsinline muted></video>' +
      '<canvas class="fxCanvas"></canvas>' +
      '<div class="vignette"></div><div class="scanlines"></div><div class="grain"></div>' +
      '<div class="grad1"></div><div class="grad2"></div>';
    layersEl.appendChild(vp);
    viewports[def.id] = vp;
    applyFilter(def.id, config[def.id + 'Filter']);
  }
}

// ---------- 摄像头 ----------
async function startCamera() {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: false,
  });
  videoEl.srcObject = stream;
  const cams = document.querySelectorAll('.camFx');
  cams.forEach((v) => (v.srcObject = stream));
  await Promise.all([videoEl.play(), ...Array.from(cams).map((v) => v.play())]);
}

// ---------- 滤镜应用 ----------
function applyFilter(id, name) {
  const vp = viewports[id];
  const f = FILTERS.find((x) => x.name === name) || FILTERS[0];
  const camFx = vp.querySelector('.camFx');
  const fxCanvas = vp.querySelector('.fxCanvas');
  const useCanvas = f.canvas && CANVAS_FX[name];
  if (useCanvas) {
    // canvas 滤镜：隐藏 video，显示 canvas，登记逐帧渲染函数
    camFx.style.display = 'none';
    fxCanvas.style.display = 'block';
    vp._canvasRenderer = CANVAS_FX[name];
  } else {
    // CSS 滤镜：显示 video（套 filter），隐藏 canvas
    camFx.style.display = 'block';
    fxCanvas.style.display = 'none';
    camFx.style.filter = f.filter;
    vp._canvasRenderer = null;
  }
  for (const cls of FX_LAYERS) {
    vp.querySelector('.' + cls).style.display = f.fx.includes(cls) ? '' : 'none';
  }
}

// ---------- 手势 ----------
const gesture = createLensGesture({
  videoEl,
  onUpdate(s) {
    state = s;
  },
  onStatus({ stage, message }) {
    if (stage === 'loading') {
      statusEl.textContent = '加载手部识别模型…（首次需联网，稍候）';
    } else if (stage === 'ready') {
      statusEl.textContent = '未检测到手 — 举起两只手';
    } else if (stage === 'error') {
      statusEl.textContent = '模型加载失败：' + (message || '未知错误') + '（多为网络 / CDN 问题）';
      statusEl.classList.add('err');
    }
  },
});

// ---------- 尺寸 ----------
function resize() {
  frameCanvas.width = window.innerWidth;
  frameCanvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);

// ---------- 几何工具 ----------
function dist(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}
// 五指尖索引链（拇→食→中→无名→小），用于判断两指之间是否还夹着别的手指
const FINGER_TIPS = [4, 8, 12, 16, 20];
// 指尖 → 中间关节索引（判断手指是否伸展用）
const FINGER_MID = { 4: 3, 8: 6, 12: 10, 16: 14, 20: 18 };
// 手指是否伸展（伸直）：指尖到手腕距离 > 中节到手腕 × extThr（距离比值，对手朝向较鲁棒）
// 注：基于 2D 投影，手指正对镜头时距离会被压缩，extThr 调低可放宽（默认 1.0）
function isExtended(h, tip) {
  const mid = FINGER_MID[tip];
  return dist(h[tip], h[0]) > dist(h[mid], h[0]) * config.extThr;
}
// 区域是否生成：组成区域的两根手指【都伸展】且【之间所有相邻手指对都分开】。
// 故握拳/弯曲的手指不会和伸出的手指误配成区域
// （如做「拇+食」时中指弯曲 → 食+中、中+无名 等都不生成）。两只手都需满足。
function regionOpened(tipA, tipB) {
  if (state.hands.length < 2) return false;
  const lo = Math.min(FINGER_TIPS.indexOf(tipA), FINGER_TIPS.indexOf(tipB));
  const hi = Math.max(FINGER_TIPS.indexOf(tipA), FINGER_TIPS.indexOf(tipB));
  const opened = (h) => {
    if (!isExtended(h, tipA) || !isExtended(h, tipB)) return false;
    const scale = dist(h[0], h[9]) || 1;
    for (let i = lo; i < hi; i++) {
      if (dist(h[FINGER_TIPS[i]], h[FINGER_TIPS[i + 1]]) / scale <= config.openThr) return false;
    }
    return true;
  };
  return opened(state.hands[0]) && opened(state.hands[1]);
}
// 双手四指尖四角：左A → 左B → 右B → 右A（顺序统一，不自交）
function regionCorners(tipA, tipB) {
  if (state.hands.length < 2) return null;
  const L = state.hands[0];
  const R = state.hands[1];
  return [L[tipA], L[tipB], R[tipB], R[tipA]];
}
function unit(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L = Math.hypot(dx, dy) || 1;
  return { x: dx / L, y: dy / L };
}

// ---------- 取景框描边 + 四角 L 角标 ----------
// 取景框：白色细线描边 + 四角 L 角标（统一风格，不区分颜色）
function drawFrame(c) {
  const W = frameCanvas.width;
  const H = frameCanvas.height;
  const pts = c.map((p) => ({ x: p.x * W, y: p.y * H }));
  fctx.lineWidth = 1.5;
  fctx.strokeStyle = 'rgba(255,255,255,0.9)';
  fctx.shadowColor = 'rgba(0,0,0,0.5)';
  fctx.shadowBlur = 4;
  fctx.lineJoin = 'round';
  fctx.beginPath();
  pts.forEach((p, i) => (i ? fctx.lineTo(p.x, p.y) : fctx.moveTo(p.x, p.y)));
  fctx.closePath();
  fctx.stroke();
  fctx.shadowBlur = 0;
  fctx.strokeStyle = '#ffffff';
  fctx.lineWidth = 2;
  const LEN = 24;
  for (let i = 0; i < 4; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % 4];
    const d = pts[(i + 3) % 4];
    const e1 = unit(a, b);
    const e2 = unit(a, d);
    fctx.beginPath();
    fctx.moveTo(a.x + e1.x * LEN, a.y + e1.y * LEN);
    fctx.lineTo(a.x, a.y);
    fctx.lineTo(a.x + e2.x * LEN, a.y + e2.y * LEN);
    fctx.stroke();
  }
}

// ---------- HUD ----------
function placeHud(el, nx, ny) {
  el.style.left = (nx * 100) + '%';
  el.style.top = (ny * 100) + '%';
  el.style.opacity = '1';
}
function hideHud() {
  [recEl, timeEl, tagTREl, tagBLEl].forEach((el) => (el.style.opacity = '0'));
}
function positionHud(c) {
  const xs = c.map((p) => p.x);
  const ys = c.map((p) => p.y);
  const minx = Math.min(...xs);
  const maxx = Math.max(...xs);
  const miny = Math.min(...ys);
  const maxy = Math.max(...ys);
  placeHud(recEl, minx, miny);
  placeHud(tagTREl, maxx, miny);
  placeHud(tagBLEl, minx, maxy);
  placeHud(timeEl, maxx, maxy);
}
function pad(n) {
  return String(n).padStart(2, '0');
}
function setViewport(vp, corners) {
  if (corners) {
    const poly = corners
      .map((p) => `${(p.x * 100).toFixed(2)}% ${(p.y * 100).toFixed(2)}%`)
      .join(', ');
    vp.style.clipPath = `polygon(${poly})`;
    vp.classList.add('show');
  } else {
    vp.classList.remove('show');
  }
}

// canvas 滤镜逐帧渲染：把视频画进该区域的 fxCanvas 并做像素处理
function renderCanvasFx(vp) {
  const fxCanvas = vp.querySelector('.fxCanvas');
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (fxCanvas.width !== w) {
    fxCanvas.width = w;
    fxCanvas.height = h;
  }
  vp._canvasRenderer(fxCanvas.getContext('2d'), videoEl, w, h);
}

// ---------- 主循环 ----------
function render() {
  fctx.clearRect(0, 0, frameCanvas.width, frameCanvas.height);

  const cornersMap = {};
  const onMap = {};
  for (const def of REGION_DEFS) {
    const vp = viewports[def.id];
    const c = regionCorners(def.tips[0], def.tips[1]);
    cornersMap[def.id] = c;
    const on = config[def.id + 'Show'] && c && regionOpened(def.tips[0], def.tips[1]);
    onMap[def.id] = on;
    setViewport(vp, on ? c : null);
    if (on) {
      drawFrame(c);
      if (vp._canvasRenderer) renderCanvasFx(vp);
    }
  }

  // HUD 跟随区域1
  if (onMap.r1 && cornersMap.r1) {
    if (!shown) {
      shown = true;
      startTime = performance.now();
    }
    positionHud(cornersMap.r1);
    const t = (performance.now() - startTime) / 1000;
    timeEl.textContent = `${pad(Math.floor(t / 60))}:${pad(Math.floor(t % 60))}`;
  } else {
    shown = false;
    hideHud();
  }

  // 状态条
  if (!statusEl.classList.contains('err')) {
    if (state.handsCount < 2) {
      statusEl.textContent =
        state.handsCount === 1 ? '只检测到一只手 — 需要两只手' : '未检测到手 — 举起两只手';
    } else {
      const any = Object.values(onMap).some(Boolean);
      if (!any) {
        statusEl.textContent = '✓ 双手 — 张开任一对手指以显示区域';
      } else {
        statusEl.textContent =
          '✓ 双手 — ' + REGION_DEFS.map((d) => d.name.slice(0, 1) + (onMap[d.id] ? '●' : '○')).join(' ');
      }
    }
  }
  if (state.handsCount > 0) hintEl.classList.add('hide');

  requestAnimationFrame(render);
}

// ---------- GUI ----------
function setupGUI() {
  const names = FILTERS.map((f) => f.name);
  const gui = new dat.GUI({ autoPlace: false });
  const main = gui.addFolder('⚙ 取景框控制'); // 总控件：点击标题可整体展开/折叠
  for (const def of REGION_DEFS) {
    const f = main.addFolder('区域 ' + def.name);
    f.add(config, def.id + 'Filter', names).name('滤镜').onChange((v) => applyFilter(def.id, v));
    f.add(config, def.id + 'Show').name('显示');
    f.open();
  }
  main.add(config, 'openThr', 0.2, 1.2, 0.05).name('张开灵敏度');
  main.add(config, 'extThr', 0.8, 1.3, 0.05).name('伸展灵敏度');
  main.open();

  // 可拖拽容器：顶部手柄按住拖动到任意位置（鼠标 + 触屏）
  const wrap = document.createElement('div');
  wrap.className = 'gui-wrap';
  const drag = document.createElement('div');
  drag.className = 'gui-drag';
  drag.textContent = '⋮⋮  按住拖动';
  wrap.appendChild(drag);
  wrap.appendChild(gui.domElement);
  document.body.appendChild(wrap);

  let dragging = false;
  let ox = 0;
  let oy = 0;
  const onStart = (cx, cy) => {
    dragging = true;
    ox = cx - wrap.offsetLeft;
    oy = cy - wrap.offsetTop;
  };
  const onMove = (cx, cy) => {
    if (!dragging) return;
    wrap.style.left = (cx - ox) + 'px';
    wrap.style.top = (cy - oy) + 'px';
    wrap.style.right = 'auto';
  };
  drag.addEventListener('mousedown', (e) => onStart(e.clientX, e.clientY));
  window.addEventListener('mousemove', (e) => onMove(e.clientX, e.clientY));
  window.addEventListener('mouseup', () => (dragging = false));
  drag.addEventListener('touchstart', (e) => onStart(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
  window.addEventListener('touchmove', (e) => onMove(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
  window.addEventListener('touchend', () => (dragging = false));
}

// ---------- 启动 ----------
async function main() {
  buildViewports();
  setupGUI();
  resize();
  statusEl.textContent = '正在启动摄像头…';
  await startCamera();
  statusEl.textContent = '加载手部识别模型…（首次需联网，稍候）';
  await gesture.enable();
  render();
}
main().catch((err) => {
  console.error(err);
  statusEl.classList.add('err');
  statusEl.textContent = '启动失败：' + (err && err.message ? err.message : err);
});
