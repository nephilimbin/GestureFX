// 效果统一接口：所有手势视觉效果实现这些方法，main.js 只持有实例并按需切换。
export class Effect {
  /**
   * @param {WebGLRenderingContext} gl
   * @param {HTMLVideoElement} video
   * @param {HTMLCanvasElement} canvas
   */
  init(gl, video, canvas) {}

  /**
   * 接收指尖坐标（归一化，已镜像到显示空间）
   * @param {number} nx [0,1]
   * @param {number} ny [0,1]
   * @param {boolean} active 是否检测到手指
   */
  onPointer(nx, ny, active) {}

  /**
   * 每帧渲染
   * @param {number} time 当前时间戳 ms
   */
  render(time) {}

  /** 画布尺寸变化时重建内部资源 */
  resize(width, height) {}

  /** 释放 WebGL 资源 */
  dispose() {}
}
