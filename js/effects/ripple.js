// 水波纹效果：CPU 高度图物理（Hugo Elias 经典水波算法）+ WebGL 折射 shader
// 摄像头画面作为水面背景，移动的指尖注入波源，画面被折射扭曲并带高光/暗角。
// 静止指尖不注入，波纹随划过产生、随后自然衰减。
import { Effect } from "./base.js";

// 网格分辨率上限，避免高 DPI 大屏下 CPU 物理过重
const MAX_GRID_W = 360;
const MAX_GRID_H = 240;

// 全屏 quad 顶点着色器
const VERT_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  // vUv 取左上原点（y 向下），与摄像头图像/手部坐标方向一致，避免画面上下翻转
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// 折射片元着色器：高度图梯度 → 法线 → 折射采样 video + 高光 + 暗角
const FRAG_SRC = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uHeight;   // 水波高度图（R 通道）
uniform sampler2D uVideo;    // 摄像头画面
uniform vec2 uHeightPx;      // 高度图像素尺寸
uniform float uRefract;      // 折射强度
uniform float uSpecular;     // 高光强度
void main() {
  vec2 px = 1.0 / uHeightPx;
  float hL = texture2D(uHeight, vUv - vec2(px.x, 0.0)).r;
  float hR = texture2D(uHeight, vUv + vec2(px.x, 0.0)).r;
  float hU = texture2D(uHeight, vUv - vec2(0.0, px.y)).r;
  float hD = texture2D(uHeight, vUv + vec2(0.0, px.y)).r;
  vec2 grad = vec2(hR - hL, hD - hU);

  // 前置摄像头自拍镜像（x 翻转）+ 折射偏移采样 video
  vec2 videoUv = vec2(1.0 - vUv.x, vUv.y) - grad * uRefract;
  vec3 col = texture2D(uVideo, videoUv).rgb;

  // 法线高光
  vec3 normal = normalize(vec3(-grad * 3.0, 1.0));
  vec3 light = normalize(vec3(0.35, -0.4, 0.85));
  float diff = max(dot(normal, light), 0.0);
  col += pow(diff, 18.0) * uSpecular;

  // 暗角
  float vig = smoothstep(1.25, 0.35, length(vUv - 0.5));
  col *= 0.8 + 0.2 * vig;

  gl_FragColor = vec4(col, 1.0);
}
`;

export class RippleEffect extends Effect {
  /**
   * @param {{ gridScale?: number, damping?: number, strength?: number, radius?: number, refract?: number, specular?: number, movementThreshold?: number, speedScale?: number }} opts
   */
  constructor(opts = {}) {
    super();
    this._gridScale = opts.gridScale ?? 0.3; // 网格密度（相对画布尺寸）
    this._damping = opts.damping ?? 0.993; // 每帧衰减（值越接近 1 波纹持续越久）
    this._strength = opts.strength ?? 0.5; // 单次波源基础强度
    this._radius = opts.radius ?? 3; // 波源半径（网格单位）
    this._refract = opts.refract ?? 0.2; // 折射扭曲强度
    this._specular = opts.specular ?? 0.35; // 高光强度
    this._movementThreshold = opts.movementThreshold ?? 0.0015; // 低于此移动量不产生波纹（滤抖动）
    this._speedScale = opts.speedScale ?? 25; // 移动速度 → 波纹强度倍率
    this._calming = false; // 无指尖时为 true，加速衰减残留波纹
  }

  init(gl, video, canvas) {
    this._gl = gl;
    this._video = video;
    this._canvas = canvas;

    const program = this._createProgram(gl, VERT_SRC, FRAG_SRC);
    this._program = program;
    gl.useProgram(program);

    // 全屏 quad（两个三角形）
    this._quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this._quad);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const aPos = gl.getAttribLocation(program, "aPos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    // video 纹理
    this._videoTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this._videoTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    // 高度图纹理
    this._heightTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this._heightTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    // 纹理单元绑定
    this._uHeight = gl.getUniformLocation(program, "uHeight");
    this._uVideo = gl.getUniformLocation(program, "uVideo");
    this._uHeightPx = gl.getUniformLocation(program, "uHeightPx");
    this._uRefract = gl.getUniformLocation(program, "uRefract");
    this._uSpecular = gl.getUniformLocation(program, "uSpecular");
    gl.uniform1i(this._uHeight, 0);
    gl.uniform1i(this._uVideo, 1);
    gl.uniform1f(this._uRefract, this._refract);
    gl.uniform1f(this._uSpecular, this._specular);

    this.resize(canvas.width, canvas.height);
  }

  resize(width, height) {
    const gl = this._gl;
    let gw = Math.round(width * this._gridScale);
    let gh = Math.round(height * this._gridScale);
    gw = Math.min(Math.max(gw, 32), MAX_GRID_W);
    gh = Math.min(Math.max(gh, 32), MAX_GRID_H);
    this._gridW = gw;
    this._gridH = gh;

    const n = gw * gh;
    this._cur = new Float32Array(n);
    this._prev = new Float32Array(n);
    this._heightData = new Uint8Array(n * 4);

    gl.bindTexture(gl.TEXTURE_2D, this._heightTex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gw,
      gh,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      this._heightData,
    );

    gl.useProgram(this._program);
    gl.uniform2f(this._uHeightPx, gw, gh);
  }

  // 仅对移动中的指尖注入波源：速度越高波纹越强，静止不注入。
  // 无指尖时进入「快速平静」模式，让残留波纹迅速消散，避免无手时仍有波纹。
  onPointers(tips) {
    this._calming = tips.length === 0;
    for (const t of tips) {
      if (t.speed < this._movementThreshold) continue;
      const intensity = Math.min(t.speed * this._speedScale, 1.0) * this._strength;
      this._inject(t.x, t.y, intensity);
    }
  }

  // 在归一化坐标 (nx, ny) 处向高度图注入一个圆形脉冲
  _inject(nx, ny, intensity) {
    const gw = this._gridW;
    const gh = this._gridH;
    const cx = Math.floor(nx * gw);
    const cy = Math.floor(ny * gh);
    const r = this._radius;
    const r2 = r * r;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const d2 = dx * dx + dy * dy;
        if (d2 > r2) continue;
        const x = cx + dx;
        const y = cy + dy;
        if (x < 1 || y < 1 || x >= gw - 1 || y >= gh - 1) continue;
        const falloff = 1 - d2 / r2;
        this._cur[y * gw + x] += intensity * falloff;
      }
    }
  }

  render(time) {
    const gl = this._gl;
    this._updatePhysics();
    this._uploadHeight();
    this._uploadVideo();

    gl.viewport(0, 0, this._canvas.width, this._canvas.height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  // Hugo Elias 水波：next = (四邻和)/2 - prev，再衰减；结果写入 prev 后交换
  _updatePhysics() {
    const gw = this._gridW;
    const gh = this._gridH;
    const cur = this._cur;
    const prev = this._prev;
    // 无手时用稍快的衰减，让残留波缓慢消散（而非瞬间抽干）
    const damping = this._calming ? 0.95 : this._damping;
    for (let y = 1; y < gh - 1; y++) {
      const row = y * gw;
      for (let x = 1; x < gw - 1; x++) {
        const i = row + x;
        const sum = cur[i - 1] + cur[i + 1] + cur[i - gw] + cur[i + gw];
        let v = sum * 0.5 - prev[i];
        v *= damping;
        prev[i] = v;
      }
    }
    // 交换：cur 指向刚算出的新值，prev 指向旧的当前值（下一轮作为上一帧）
    this._cur = prev;
    this._prev = cur;
  }

  // 高度图写入 R 通道并上传纹理
  _uploadHeight() {
    const gl = this._gl;
    const cur = this._cur;
    const data = this._heightData;
    for (let i = 0; i < cur.length; i++) {
      let v = (cur[i] * 0.5 + 0.5) * 255;
      if (v < 0) v = 0;
      else if (v > 255) v = 255;
      const o = i * 4;
      data[o] = v;
      data[o + 1] = v;
      data[o + 2] = v;
      data[o + 3] = 255;
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this._heightTex);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      0,
      this._gridW,
      this._gridH,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      data,
    );
  }

  // 摄像头当前帧上传纹理
  _uploadVideo() {
    const gl = this._gl;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this._videoTex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      this._video,
    );
  }

  _createProgram(gl, vs, fs) {
    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        throw new Error("shader compile: " + gl.getShaderInfoLog(sh));
      }
      return sh;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error("program link: " + gl.getProgramInfoLog(prog));
    }
    return prog;
  }

  dispose() {
    const gl = this._gl;
    if (this._quad) gl.deleteBuffer(this._quad);
    if (this._heightTex) gl.deleteTexture(this._heightTex);
    if (this._videoTex) gl.deleteTexture(this._videoTex);
    if (this._program) gl.deleteProgram(this._program);
  }
}
