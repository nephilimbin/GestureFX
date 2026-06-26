// 效果统一接口：所有手势视觉效果实现这些方法，main.js 只持有实例并按需切换。
// 后续「掀幕布」等新效果只需 extends Effect 实现同接口，追踪层完全复用。
export class Effect {
  /**
   * @param {WebGLRenderingContext} gl
   * @param {HTMLVideoElement} video
   * @param {HTMLCanvasElement} canvas
   */
  init(gl, video, canvas) {}

  /**
   * 接收本帧指尖信息（归一化，已镜像到显示空间）
   * @param {Array<{ x: number, y: number, speed: number }>} tips
   *   x,y ∈ [0,1] 左上原点；speed 为本帧归一化移动距离（静止≈0，含轻微抖动）；
   *   手丢失时为空数组，效果应停止注入
   */
  onPointers(tips) {}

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
