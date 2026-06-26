// MediaPipe HandLandmarker 封装：输出食指尖归一化坐标（可复用，所有效果共享）
import {
  HandLandmarker,
  FilesetResolver,
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/vision_bundle.mjs";

// wasm 目录与上方 ESM bundle 保持同一版本，避免版本不匹配
const WASM_URL =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm";
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

// 食指尖在 MediaPipe 21 个手部关键点中的索引
const INDEX_FINGER_TIP = 8;

export class HandTracker {
  /**
   * @param {{ numHands?: number, tipIndex?: number }} opts
   */
  constructor({ numHands = 1, tipIndex = INDEX_FINGER_TIP } = {}) {
    this._numHands = numHands;
    this._tipIndex = tipIndex;
    this._landmarker = null;
  }

  /**
   * 加载 wasm 与模型，需在 detect 前调用
   */
  async init() {
    const vision = await FilesetResolver.forVisionTasks(WASM_URL);
    this._landmarker = await HandLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: MODEL_URL, delegate: "GPU" },
      runningMode: "VIDEO",
      numHands: this._numHands,
    });
  }

  /**
   * @param {HTMLVideoElement} video
   * @param {number} timestampMs
   * @returns {{ active: boolean, x: number, y: number, landmarks: Array<{x:number,y:number,z:number}> | null }}
   *   x, y 为归一化坐标 [0,1]，左上原点，基于原始「未镜像」video
   */
  detect(video, timestampMs) {
    if (!this._landmarker || video.readyState < 2) {
      return { active: false, x: 0, y: 0, landmarks: null };
    }
    const result = this._landmarker.detectForVideo(video, timestampMs);
    const hands = result && result.landmarks;
    if (!hands || hands.length === 0) {
      return { active: false, x: 0, y: 0, landmarks: null };
    }
    const lm = hands[0];
    const tip = lm[this._tipIndex] || lm[INDEX_FINGER_TIP];
    return { active: true, x: tip.x, y: tip.y, landmarks: lm };
  }

  dispose() {
    if (this._landmarker) {
      this._landmarker.close();
    }
    this._landmarker = null;
  }
}
