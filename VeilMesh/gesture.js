// 手势识别模块（ES module，由 main.js 在 GUI 开关首次开启时动态 import 懒加载）
//
// 用 @mediapipe/tasks-vision 的 HandLandmarker 识别手部 21 关键点，把手势映射为
// 「虚拟指针事件」，回调 main.js 的 applyPointerDown/Move/Up —— 与鼠标走完全相同的逻辑，
// 于是拖拽 / 切割 / 折叠 / 拉手全部自动复用，无需改物理层。
//
// 手势映射（状态机带滞回防抖）：
//   食指+拇指捏合  → 左键按住（拖拽，ctrl=false）
//   剪刀手 ✌️       → Ctrl+左键（切割，ctrl=true；食指+中指伸、无名指+小指弯）
//   其它/无手       → 释放
//
// 复用 main.js 已启动的摄像头 videoEl，不另开摄像头。
// 坐标镜像：摄像头前置 + 画面已水平镜像（main.js layoutCamera scale.x=-1），
// 而 MediaPipe 读的是未镜像原始帧，故指针 x 取 1-x，否则左右反。

import { HandLandmarker, FilesetResolver } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35';

const WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

// :param videoEl: 摄像头 <video>（main.js 已启动）
// :param opts: main.js 的 opts（读 pinchClose/pinchOpen）
// :param canvasW/canvasH: 返回画布宽高的函数（指针坐标按画布尺寸映射）
// :param onDown/onMove/onUp: 回调 main.js 的 applyPointerDown/Move/Up
// :return: { enable(), disable() }
export function createGestureController({ videoEl, opts, canvasW, canvasH, onDown, onMove, onUp }) {
  let landmarker = null;
  let rafId = null;
  let enabled = false;
  let lastVideoTime = -1;
  let state = 'release'; // 'release' | 'drag' | 'cut'

  function dist(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  // 单根手指是否伸展：指尖到手腕距离 明显大于(×1.1) 中节(PIP)到手腕距离。
  // 用距离比值而非 y 坐标比较，对手朝向更鲁棒。
  function isFingerExtended(lm, tipIdx, pipIdx, wrist) {
    return dist(lm[tipIdx], wrist) > dist(lm[pipIdx], wrist) * 1.1;
  }

  // 剪刀手 ✌️ 判定：食指+中指伸展，无名指+小指弯曲（拇指不约束，自然即可）。
  // 与捏合（食指弯曲）天然不冲突，比"伸展指数 ≥ N"更精准。
  function isScissor(lm) {
    const wrist = lm[0];
    return (
      isFingerExtended(lm, 8, 6, wrist) && // 食指 伸
      isFingerExtended(lm, 12, 10, wrist) && // 中指 伸
      !isFingerExtended(lm, 16, 14, wrist) && // 无名指 弯
      !isFingerExtended(lm, 20, 18, wrist) // 小指 弯
    );
  }

  // 一帧识别结果 → 状态机 → 回调
  function process(results) {
    if (!enabled) return;
    const hands = results && results.landmarks;
    if (!hands || !hands.length) {
      if (state !== 'release') {
        state = 'release';
        onUp();
      }
      return;
    }

    const lm = hands[0];
    const pointer = lm[8]; // 食指尖作为指针（拖拽/切割统一用它）
    const x = (1 - pointer.x) * canvasW(); // 水平镜像（前置摄像头自拍镜像）
    const y = pointer.y * canvasH();

    const pinch = dist(lm[4], lm[8]); // 拇指尖 ↔ 食指尖（归一化距离）
    const scissor = isScissor(lm);

    // 滞回状态判定：进入阈值更严，退出阈值更宽，避免边缘抖动
    let next;
    if (state === 'release') {
      if (pinch < opts.pinchClose) next = 'drag';
      else if (scissor) next = 'cut';
      else next = 'release';
    } else if (state === 'drag') {
      if (pinch > opts.pinchOpen) next = 'release';
      else if (scissor) next = 'cut';
      else next = 'drag';
    } else {
      // cut：剪刀手不再满足 → 释放
      if (!scissor) next = 'release';
      else next = 'cut';
    }

    if (next === 'release') {
      if (state !== 'release') {
        state = 'release';
        onUp();
      }
    } else {
      const ctrl = next === 'cut';
      if (state === 'release') {
        state = next;
        onDown(x, y, 1, ctrl);
      } else {
        state = next;
        onMove(x, y, ctrl);
      }
    }
  }

  async function ensureLandmarker() {
    if (landmarker) return;
    const vision = await FilesetResolver.forVisionTasks(WASM_CDN);
    try {
      landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numHands: 1,
      });
    } catch (err) {
      // GPU context 可能被 PIXI 占用，回退 CPU
      console.warn('HandLandmarker GPU 失败，回退 CPU：', err);
      landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numHands: 1,
      });
    }
  }

  function loop() {
    if (!enabled) return;
    // 仅在视频推进到新帧时检测（避免对同一帧重复推理）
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
      await ensureLandmarker();
      enabled = true;
      state = 'release';
      lastVideoTime = -1;
      if (rafId == null) loop();
    },
    disable() {
      enabled = false;
      if (rafId != null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      state = 'release';
    },
  };
}
