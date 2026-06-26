// MediaPipe HandLandmarker 封装：输出五个指尖归一化坐标（可复用，所有效果共享）
import {
  HandLandmarker,
  FilesetResolver,
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/vision_bundle.mjs";

// wasm 目录与上方 ESM bundle 保持同一个版本，避免版本不匹配
const WASM_URL =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm";
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

// 五个指尖在 MediaPipe 21 个手部关键点中的索引：拇指、食指、中指、无名指、小指
export const FINGERTIP_INDICES = [4, 8, 12, 16, 20];

export class HandTracker {
  /**
   * @param {{ numHands?: number }} opts
   */
  constructor({ numHands = 1 } = {}) {
    this._numHands = numHands;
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
      // 置信度阈值：0.3 误检严重、0.5 几乎漏检，取中间 0.4（真手与背景噪声的分界）
      minHandDetectionConfidence: 0.4,
      minHandPresenceConfidence: 0.4,
      minTrackingConfidence: 0.4,
    });
  }

  /**
   * @param {HTMLVideoElement} video
   * @param {number} timestampMs 单调递增时间戳（performance.now）
   * @returns {{ active: boolean, fingertips: Array<{x:number,y:number}>, landmarks: Array<{x:number,y:number,z:number}> | null }}
   *   fingertips 为五个指尖归一化坐标 [0,1]，左上原点，基于原始「未镜像」video
   */
  detect(video, timestampMs) {
    if (!this._landmarker || video.readyState < 2) {
      return { active: false, fingertips: [], landmarks: null };
    }
    const result = this._landmarker.detectForVideo(video, timestampMs);
    const hands = result && result.landmarks;
    if (!hands || hands.length === 0) {
      return { active: false, fingertips: [], landmarks: null };
    }
    const lm = hands[0];
    const fingertips = FINGERTIP_INDICES.map((i) => ({ x: lm[i].x, y: lm[i].y }));
    return { active: true, fingertips, landmarks: lm };
  }

  dispose() {
    if (this._landmarker) {
      this._landmarker.close();
    }
    this._landmarker = null;
  }
}
