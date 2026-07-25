// LensFrame — 手势识别（ES module）
//
// 识别两只手，按屏幕左右排序输出 [左手, 右手] 的各 21 关键点（已镜像）。
// 具体取景区域（哪两根手指）由 main.js 的 REGION_DEFS 配置决定，本模块只负责识别。
//
// 坐标镜像：MediaPipe 读未镜像帧，画面显示已 scaleX(-1)，故 x 取 1-x。

import { HandLandmarker, FilesetResolver } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35';

const WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const WRIST = 0;

function mirror(p) {
  return { x: 1 - p.x, y: p.y };
}

// :param videoEl: 摄像头 <video>
// :param onUpdate: 每帧回调 { handsCount, hands:[left21, right21] }（镜像坐标）
// :param onStatus: 状态回调 { stage:'loading'|'ready'|'error', message? }
// :return: { enable(), disable() }
export function createLensGesture({ videoEl, onUpdate, onStatus }) {
  let landmarker = null;
  let rafId = null;
  let enabled = false;
  let lastVideoTime = -1;

  function process(results) {
    if (!enabled) return;
    const hands = results && results.landmarks;
    const n = hands ? hands.length : 0;

    if (n >= 2) {
      // 按手腕屏幕 x 分左右（镜像后 x 小 = 用户左手）
      const a = hands[0];
      const b = hands[1];
      const aIsLeft = mirror(a[WRIST]).x <= mirror(b[WRIST]).x;
      const L = aIsLeft ? a : b;
      const R = aIsLeft ? b : a;
      onUpdate({ handsCount: 2, hands: [L, R].map((h) => h.map(mirror)) });
    } else if (n === 1) {
      onUpdate({ handsCount: 1, hands: [hands[0].map(mirror)] });
    } else {
      onUpdate({ handsCount: 0, hands: [] });
    }
  }

  async function ensureLandmarker() {
    if (landmarker) return;
    onStatus && onStatus({ stage: 'loading' });
    const vision = await FilesetResolver.forVisionTasks(WASM_CDN);
    try {
      landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numHands: 2,
      });
    } catch (err) {
      console.warn('HandLandmarker GPU 失败，回退 CPU：', err);
      landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numHands: 2,
      });
    }
  }

  function loop() {
    if (!enabled) return;
    if (videoEl.readyState >= 2 && videoEl.currentTime !== lastVideoTime) {
      lastVideoTime = videoEl.currentTime;
      try {
        process(landmarker.detectForVideo(videoEl, performance.now()));
      } catch (err) {
        console.error('手势检测出错：', err);
      }
    }
    rafId = requestAnimationFrame(loop);
  }

  return {
    async enable() {
      try {
        await ensureLandmarker();
      } catch (err) {
        onStatus && onStatus({ stage: 'error', message: err && err.message ? err.message : String(err) });
        throw err;
      }
      onStatus && onStatus({ stage: 'ready' });
      enabled = true;
      lastVideoTime = -1;
      if (rafId == null) loop();
    },
    disable() {
      enabled = false;
      if (rafId != null) cancelAnimationFrame(rafId);
      rafId = null;
    },
  };
}
