console.clear();

let mesh;
let cloth;
let bgSprite = null; // 底层图（布料盖其上，掀开/撕裂/折叠处透出）
let cameraTexture = null; // 摄像头实时流 texture（布料贴图 + 全屏背景共用）
let videoEl = null; // 摄像头 <video> 元素
let bgCamera = null; // 全屏摄像头背景 sprite（填满画布，布料显示其中对应区域）
let spacingX = 5;
let spacingY = 5;
let accuracy = 4;

// 拉手交互参数（折叠阈值 foldRatio 已暴露到 GUI）
const HANDLE_DROP = 80; // 拉手下拉触发展开的距离(px)
const HANDLE_GRAB = 20; // 抓取拉手的垂直容差(px)

let opts = {
  bgImage: 'pic-4-3.png',
  gravity: 200,
  friction: 0.99,
  bounce: 0.3,
  pointsX: 20,
  pointsY: 22,
  renderCloth: true,
  debug: true,
  mouseInfluence: 35,
  cutDist: 8,
  foldRatio: 0.5,
  pinCorners: true,
  topRatio: 0.18,
  widthScale: 0.9,
  heightScale: 0.55,
  // 手势识别（阶段 B）：开关 + 捏合/张开阈值
  gesture: false, // 是否启用手势识别（捏合=左键拖拽，张开手掌=Ctrl+左键切割）
  pinchClose: 0.06, // 进入捏合阈值（拇指尖↔食指尖归一化距离 < 此值 = 按下拖拽）
  pinchOpen: 0.09, // 退出捏合阈值（> 此值 = 松开；滞回防抖，大于 pinchClose）
  // 演示遮罩：把摄像头画面（全屏背景 + 布料贴图）涂成纯色，隐藏摄像头内容，其他功能不变
  demoMask: false, // 开启后隐藏摄像头：有演示视频则播视频，否则纯色。物理/手势/撕裂/折叠照常
  maskColor: '#000000', // 纯色遮罩颜色（无演示视频时用）
  loadDemoVideo() {
    // 选本地视频作为演示遮罩内容（替代摄像头画面）
    demoVideoInput && demoVideoInput.click();
  },
  clearDemoVideo() {
    // 清除演示视频，回到纯色遮罩（或关闭遮罩时的摄像头）
    demoVideoTex = null;
    if (opts.demoMask) applyDemoMask(true);
  },
  saveLog() {
    if (!dbgLog.length) {
      console.log('日志为空，先操作再保存');
      return;
    }
    const blob = new Blob([dbgLog.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cloth-debug.log';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  },
};

let gui = new dat.GUI();
gui.closed = window.innerWidth < 600;
let renderCloth = gui.add(opts, 'renderCloth');
let debugLog = gui.add(opts, 'debug').name('调试日志');
let saveLogBtn = gui.add(opts, 'saveLog').name('保存日志');

let bgImage = gui
  .add(opts, 'bgImage', {
    本地图片: 'pic-4-3.png',
    水: 'https://picsum.photos/seed/water/400/400',
    黄帘: 'https://picsum.photos/seed/curtain/400/400',
    隧道: 'https://picsum.photos/seed/tunnel/400/400',
  })
  .name('底图');
bgImage.onChange(loadBgTexture);

let influence = gui.add(opts, 'mouseInfluence', 0, 200).step(1);
let cutDist = gui.add(opts, 'cutDist', 0, 50).step(1);
let foldRatio = gui.add(opts, 'foldRatio', 0, 1).step(0.05).name('折叠阈值');
let gravity = gui.add(opts, 'gravity', 0, 1000).step(20);
let friction = gui.add(opts, 'friction', 0.5, 1).step(0.005);
let bounce = gui.add(opts, 'bounce', 0, 2).step(0.1);

let pin = gui.add(opts, 'pinCorners');
pin.onChange(loadTexture);

let topRatio = gui.add(opts, 'topRatio', 0, 0.5).step(0.01).name('顶部留白');
let widthScale = gui.add(opts, 'widthScale', 0.1, 1).step(0.01).name('宽度占比');
let heightScale = gui.add(opts, 'heightScale', 0.1, 1).step(0.01).name('高度占比');
topRatio.onChange(loadTexture);
widthScale.onChange(loadTexture);
heightScale.onChange(loadTexture);

// 手势识别开关（阶段 B：MediaPipe 手势代替鼠标左键，模块首次开启时懒加载）
let gestureController = null;
let gestureToggle = gui.add(opts, 'gesture').name('手势识别');
gui.add(opts, 'pinchClose', 0.02, 0.2).step(0.01).name('捏合阈值');
gui.add(opts, 'pinchOpen', 0.03, 0.25).step(0.01).name('松开阈值');
gestureToggle.onChange(async function (on) {
  if (on) {
    if (!videoEl) {
      console.warn('摄像头未就绪，无法启用手势识别');
      opts.gesture = false;
      gestureToggle.updateDisplay();
      return;
    }
    try {
      // 首次开启：动态加载 gesture.js（ES module）并建控制器，复用现有摄像头 videoEl
      if (!gestureController) {
        const mod = await import('./gesture.js');
        gestureController = mod.createGestureController({
          videoEl,
          opts,
          canvasW: () => canvas.width,
          canvasH: () => canvas.height,
          onDown: (x, y, button, ctrl) => applyPointerDown(x, y, button, ctrl),
          onMove: (x, y, ctrl) => applyPointerMove(x, y, ctrl),
          onUp: () => applyPointerUp(),
        });
      }
      await gestureController.enable();
      console.log('gesture enabled');
    } catch (err) {
      console.error('手势识别启动失败：', err);
      opts.gesture = false;
      gestureToggle.updateDisplay();
    }
  } else {
    if (gestureController) gestureController.disable();
    applyPointerUp(); // 兜底释放（清除可能的残留按下态）
    console.log('gesture disabled');
  }
});

// 演示遮罩：隐藏摄像头内容（演示视频 > 纯色），其他功能不变
let demoToggle = gui.add(opts, 'demoMask').name('演示遮罩');
let demoColor = gui.addColor(opts, 'maskColor').name('纯色遮罩');
gui.add(opts, 'loadDemoVideo').name('选择演示视频…');
gui.add(opts, 'clearDemoVideo').name('清除演示视频');
demoToggle.onChange((on) => applyDemoMask(on));
demoColor.onChange((color) => {
  opts.maskColor = color; // 同步（dat.GUI 可能给 string 或 number）
  paintSolid(color);
  // 仅纯色遮罩模式（无演示视频）才给背景染色
  if (opts.demoMask && bgCamera && !demoVideoTex) bgCamera.tint = toHexNumber(color);
});

let canvas = document.createElement('canvas');
let ctx = canvas.getContext('2d');
document.body.appendChild(canvas);

ctx.strokeStyle = '#555';

let mouse = {
  down: false,
  button: 1,
  ctrl: false,
  x: 0,
  y: 0,
  px: 0,
  py: 0,
};

/*////////////////////////////////////////*/

let stage = new PIXI.Container();
let rendererWidth = window.innerWidth;
let rendererHeight = window.innerHeight;
let renderer = PIXI.autoDetectRenderer(rendererWidth, rendererHeight, { transparent: true });

document.body.insertBefore(renderer.view, canvas);
renderer.render(stage);

canvas.width = renderer.width;
canvas.height = renderer.height;

// 折叠态拉手（PIXI.Graphics）：折叠时画卷帘底杆 + 中央拉环，下拉触发展开
let handle = new PIXI.Graphics();
let handleGrabbing = false; // 是否正抓着拉手下拉
stage.addChild(handle);
handle.visible = false;

// 布料白边轮廓（PIXI.Graphics）：浅白描边便于看出布料边界/选中
let outline = new PIXI.Graphics();
stage.addChild(outline);

/*////////////////////////////////////////*/

// 用摄像头实时流 texture 重建布料 mesh（盖着=摄像头，掀起=露底图）
function loadTexture() {
  if (!cameraTexture) return;
  console.log('rebuild mesh from camera texture');

  if (mesh) {
    stage.removeChild(mesh);
  }

  const tex = cameraTexture;

  // 按 texture 宽高比自动计算网格点数，让每个小格子接近正方形（物理变形均匀）
  const baseSegs = 20; // 较短边段数：调大更精细更卡
  const MAX_SEG = 60; // 防极端比例点数爆炸
  const aspect = tex.width / tex.height;
  let segsX, segsY;
  if (aspect >= 1) {
    // 横向或正方形
    segsY = baseSegs;
    segsX = Math.min(MAX_SEG, Math.max(2, Math.round(baseSegs * aspect)));
  } else {
    // 纵向
    segsX = baseSegs;
    segsY = Math.min(MAX_SEG, Math.max(2, Math.round(baseSegs / aspect)));
  }
  opts.pointsX = segsX + 1;
  opts.pointsY = segsY + 1;
  console.log('auto mesh ' + opts.pointsX + 'x' + opts.pointsY + ' aspect ' + aspect.toFixed(2));

  // 按画布等比缩放布料尺寸。只通过 spacing 控制铺开范围，贴图顶点 = 物理点坐标。
  let scale = Math.min((canvas.width * opts.widthScale) / tex.width, (canvas.height * opts.heightScale) / tex.height);
  spacingX = (tex.width * scale) / (opts.pointsX - 1);
  spacingY = (tex.height * scale) / (opts.pointsY - 1);
  opts.cutDist = spacingX; // 切割半径跟随网格密度
  if (cutDist) cutDist.updateDisplay(); // 同步 GUI 滑块到新值

  // 可撕裂网格：uvs 每帧由 Cloth.update 按物理点画布位置动态写入（与全屏摄像头背景对齐）
  mesh = Tearable.createMesh(tex, opts.pointsX, opts.pointsY);

  cloth = new Cloth(opts.pointsX - 1, opts.pointsY - 1, !opts.pinCorners);

  // 尺寸：全屏摄像头背景 + 底图（布料区）
  if (bgCamera) layoutCamera();
  if (bgSprite) layoutBg();

  // 按 z-order 重排（从下到上）：摄像头背景 < 底图 < 布料 < 白边 < 拉手
  reorderLayers();

  // 重建后恢复演示遮罩（mesh 刚重建贴的是 cameraTexture，需重新换成纯色）
  applyDemoMask(opts.demoMask);
}

// ── 演示遮罩：隐藏摄像头真实内容，可用「演示视频」或「纯色」替代 ──
// bgCamera（全屏背景）+ mesh（布料）都换成遮罩源；物理/手势/撕裂/折叠/白边照常。
let solidCanvas = document.createElement('canvas');
solidCanvas.width = solidCanvas.height = 4;
let solidCtx = solidCanvas.getContext('2d');
let solidTex = new PIXI.Texture(new PIXI.BaseTexture(solidCanvas));

let demoVideoTex = null; // 演示视频 texture（选了本地视频后替代摄像头/纯色）
let meshMirrorUv = true; // 布料 uvs 是否水平镜像（前置摄像头自拍镜像=true；演示视频=false）

// 隐藏的文件选择器：选本地视频 → <video>(loop/muted) → VideoBaseTexture
let demoVideoInput = document.createElement('input');
demoVideoInput.type = 'file';
demoVideoInput.accept = 'video/*';
demoVideoInput.style.display = 'none';
document.body.appendChild(demoVideoInput);
demoVideoInput.addEventListener('change', function () {
  const f = demoVideoInput.files && demoVideoInput.files[0];
  if (!f) return;
  const v = document.createElement('video');
  v.src = URL.createObjectURL(f);
  v.loop = true;
  v.muted = true; // 自动播放策略要求
  v.playsInline = true;
  v.autoplay = true;
  v.onloadeddata = function () {
    v.play();
    demoVideoTex = new PIXI.Texture(PIXI.VideoBaseTexture.fromVideo(v));
    if (opts.demoMask) applyDemoMask(true); // 已开启则立即切到视频
    console.log('演示视频已加载', v.videoWidth, 'x', v.videoHeight);
  };
});

// dat.GUI addColor 的值可能是 string('#rrggbb') 或 number(0xrrggbb)，统一处理
function toCssColor(c) {
  return typeof c === 'number' ? '#' + (c >>> 0).toString(16).padStart(6, '0') : c;
}
function toHexNumber(c) {
  return typeof c === 'string' ? parseInt(c.replace('#', ''), 16) : c >>> 0;
}

function paintSolid(color) {
  solidCtx.fillStyle = toCssColor(color);
  solidCtx.fillRect(0, 0, solidCanvas.width, solidCanvas.height);
  solidTex.baseTexture.update(); // canvas 内容已变，触发重新上传纹理
}
paintSolid(opts.maskColor);

function applyDemoMask(on) {
  if (!bgCamera || !mesh) return; // 摄像头未就绪时跳过
  if (on && demoVideoTex) {
    // 演示视频：背景 + 布料都贴视频，按视频尺寸铺满（普通视频不做自拍镜像）
    bgCamera.tint = 0xffffff;
    bgCamera.texture = demoVideoTex;
    mesh.texture = demoVideoTex;
    bgCamera.scale.set(canvas.width / demoVideoTex.width, canvas.height / demoVideoTex.height);
    bgCamera.position.set(0, 0);
    meshMirrorUv = false; // 布料 uvs 也不镜像，与背景一致
  } else if (on) {
    // 纯色遮罩：背景贴摄像头 texture 并 tint 染色，布料换纯色贴图
    bgCamera.texture = cameraTexture;
    bgCamera.scale.set(-canvas.width / cameraTexture.width, canvas.height / cameraTexture.height);
    bgCamera.position.set(canvas.width, 0);
    bgCamera.tint = toHexNumber(opts.maskColor);
    mesh.texture = solidTex;
    meshMirrorUv = true;
  } else {
    // 关闭：恢复摄像头（前置摄像头自拍镜像）
    bgCamera.texture = cameraTexture;
    bgCamera.scale.set(-canvas.width / cameraTexture.width, canvas.height / cameraTexture.height);
    bgCamera.position.set(canvas.width, 0);
    bgCamera.tint = 0xffffff;
    mesh.texture = cameraTexture;
    meshMirrorUv = true;
  }
}

// 启动摄像头：getUserMedia → <video> → VideoBaseTexture → loadTexture 建布料
function startCamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    console.error('浏览器不支持 getUserMedia（摄像头功能不可用）');
    return;
  }
  navigator.mediaDevices
    .getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false })
    .then(function (stream) {
      videoEl = document.createElement('video');
      videoEl.autoplay = true;
      videoEl.muted = true; // 自动播放策略要求
      videoEl.playsInline = true;
      videoEl.srcObject = stream;
      videoEl.onloadedmetadata = function () {
        videoEl.play();
        cameraTexture = new PIXI.Texture(PIXI.VideoBaseTexture.fromVideo(videoEl));
        // 全屏摄像头背景（填满画布 + 镜像）
        if (!bgCamera) {
          bgCamera = new PIXI.Sprite(cameraTexture);
          stage.addChild(bgCamera);
        }
        loadTexture(); // 拿到摄像头流后建布料 mesh（内部 layoutCamera + 重排层级）
      };
    })
    .catch(function (err) {
      console.error('摄像头获取失败：', err);
    });
}

// 加载底层图（布料盖其上；掀开/撕裂/折叠处透出底图）
function loadBgTexture() {
  console.log('loading bg texture', opts.bgImage);

  // 用独立 BaseTexture（不走 Texture.fromImage 缓存）：
  // 否则与布料图同 url 时会拿到同一个缓存 Texture，其 'update' 事件串扰
  // 触发 loadTexture 重建 mesh+cloth，表现为布料抖动一次。
  let img = new Image();
  if (/^https?:/.test(opts.bgImage)) img.crossOrigin = 'anonymous'; // 在线图(picsum)跨域需要
  img.onload = function () {
    let tex = new PIXI.Texture(new PIXI.BaseTexture(img));
    if (!bgSprite) {
      bgSprite = new PIXI.Sprite(tex);
    } else {
      bgSprite.texture = tex;
    }
    if (cloth) layoutBg();
    reorderLayers(); // 底图加载后重排层级（在摄像头背景之上、布料之下）
  };
  img.onerror = function () {
    console.error('bg texture error');
  };
  img.src = opts.bgImage;
}

// 设置底图：保持原比例 cover 铺满布料区域（裁掉溢出，不变形），居中
function layoutBg() {
  if (!bgSprite || !cloth || !bgSprite.texture) return;
  const areaW = cloth.clothX * spacingX;
  const areaH = cloth.clothY * spacingY; // 布料初始高（与布料一致，保证布料能盖住）
  const tex = bgSprite.texture;
  const s = Math.max(areaW / tex.width, areaH / tex.height); // cover：保比例铺满布料初始区域
  bgSprite.scale.set(s, s);
  bgSprite.anchor.set(0.5, 0.5);
  bgSprite.position.set(cloth.startX + areaW / 2, cloth.startY + areaH / 2);
}

// 全屏摄像头背景：铺满画布 + 水平镜像（自拍镜像）
function layoutCamera() {
  if (!bgCamera || !cameraTexture) return;
  bgCamera.scale.set(-canvas.width / cameraTexture.width, canvas.height / cameraTexture.height);
  bgCamera.position.set(canvas.width, 0);
}

// 按 z-order 重排所有层（从下到上）：摄像头背景 < 底图 < 布料 < 白边 < 拉手
function reorderLayers() {
  stage.removeChildren();
  if (bgCamera) stage.addChild(bgCamera);
  if (bgSprite) stage.addChild(bgSprite);
  if (mesh) stage.addChild(mesh);
  if (outline) stage.addChild(outline);
  if (handle) stage.addChild(handle);
}

// 画布料外缘白边轮廓（顶→右→底→左），每段检测约束是否完好，撕裂处断开
function drawOutline(cloth) {
  const cols = cloth.clothX + 1;
  const p = cloth.points;
  // 两点间约束是否完好（任一方向持有都算）
  const intact = (a, b) => Tearable.edgeIntact(p, a, b) || Tearable.edgeIntact(p, b, a);
  outline.clear();
  outline.lineStyle(2, 0xffffff, 0.4); // 浅白边（宽 2px，alpha 0.4）
  outline.moveTo(p[0].x, p[0].y);
  for (let x = 1; x <= cloth.clothX; x++) {
    if (intact(x, x - 1)) outline.lineTo(p[x].x, p[x].y);
    else outline.moveTo(p[x].x, p[x].y);
  }
  for (let y = 1; y <= cloth.clothY; y++) {
    const c = cloth.clothX + y * cols;
    const u = cloth.clothX + (y - 1) * cols;
    if (intact(c, u)) outline.lineTo(p[c].x, p[c].y);
    else outline.moveTo(p[c].x, p[c].y);
  }
  for (let x = cloth.clothX - 1; x >= 0; x--) {
    const c = x + cloth.clothY * cols;
    const u = x + 1 + cloth.clothY * cols;
    if (intact(c, u)) outline.lineTo(p[c].x, p[c].y);
    else outline.moveTo(p[c].x, p[c].y);
  }
  for (let y = cloth.clothY - 1; y >= 0; y--) {
    const c = y * cols;
    const u = (y + 1) * cols;
    if (intact(c, u)) outline.lineTo(p[c].x, p[c].y);
    else outline.moveTo(p[c].x, p[c].y);
  }
}

startCamera();
loadBgTexture(); // 底图（布料盖其上，掀起露出）

(function update() {
  requestAnimationFrame(update);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (cloth) {
    cloth.update(0.016);
  }
  renderer.render(stage);
})(0);

/*////////////////////////////////////////*/

class Point {
  constructor(x, y) {
    this.x = x;
    this.y = y;
    this.px = x;
    this.py = y;
    this.vx = 0;
    this.vy = 0;
    this.pinX = null;
    this.pinY = null;

    this.constraints = [];

    this.dragPin = false; // 是否被左键拖拽 pin（区别于顶部固定 pin）
    this.dragOffX = 0; // 拖拽时点相对鼠标的偏移（让范围内的点保持形状整体平移）
    this.dragOffY = 0;

    this.foldPin = false; // 折叠态 pin 标记（区别于顶部固定 pin，展开时解除）
    this.topPin = false; // 顶部固定 pin 标记（pinCorners 顶部那行，折叠/展开都保持）
  }

  update(delta) {
    // 拖拽中的点：把 pin 位置同步到 鼠标+偏移（保持网格形状跟随鼠标，在下方 pin 跳过前执行）
    if (this.dragPin) {
      // 同步 px/py 为上一帧 pin 位置，使松开时 Verlet 速度≈0（否则 (x-px) 会是整段拖拽位移，造成强烈回弹）
      this.px = this.x;
      this.py = this.y;
      this.pinX = mouse.x + this.dragOffX;
      this.pinY = mouse.y + this.dragOffY;
    }

    if (this.pinX && this.pinY) return this;

    if (mouse.down) {
      let dx = this.x - mouse.x;
      let dy = this.y - mouse.y;
      let dist = Math.sqrt(dx * dx + dy * dy);

      if (mouse.ctrl && mouse.button === 1 && dist < opts.cutDist) {
        this.constraints = []; // Ctrl+左键：切割撕裂（扫过即断）
      } else if (!mouse.ctrl && mouse.button === 1 && dist < opts.mouseInfluence) {
        // 左键拖拽：pin 到鼠标（不受重力）。记录相对鼠标偏移，范围内点保持形状整体平移
        this.dragOffX = this.x - mouse.x;
        this.dragOffY = this.y - mouse.y;
        this.dragPin = true;
        this.pinX = this.x;
        this.pinY = this.y;
        return this;
      }
    }

    this.addForce(0, opts.gravity);

    let nx = this.x + (this.x - this.px) * opts.friction + this.vx * delta;
    let ny = this.y + (this.y - this.py) * opts.friction + this.vy * delta;

    this.px = this.x;
    this.py = this.y;

    this.x = nx;
    this.y = ny;

    this.vy = this.vx = 0;

    if (this.x >= canvas.width) {
      this.px = canvas.width + (canvas.width - this.px) * opts.bounce;
      this.x = canvas.width;
    } else if (this.x <= 0) {
      this.px *= -1 * opts.bounce;
      this.x = 0;
    }

    if (this.y >= canvas.height) {
      this.py = canvas.height + (canvas.height - this.py) * opts.bounce;
      this.y = canvas.height;
    } else if (this.y <= 0) {
      this.py *= -1 * opts.bounce;
      this.y = 0;
    }

    return this;
  }

  draw() {
    let i = this.constraints.length;
    while (i--) this.constraints[i].draw();
  }

  resolve() {
    if (this.pinX && this.pinY) {
      this.x = this.pinX;
      this.y = this.pinY;
      // 固定 pin 直接返回；拖拽 pin 继续 resolve 约束，让邻居被钉住的点带动
      if (!this.dragPin) return;
    }

    this.constraints.forEach((constraint) => constraint.resolve());
  }

  attach(point) {
    this.constraints.push(new Constraint(this, point));
  }

  free(constraint) {
    this.constraints.splice(this.constraints.indexOf(constraint), 1);
  }

  addForce(x, y) {
    this.vx += x;
    this.vy += y;
  }

  pin(pinx, piny) {
    this.pinX = pinx;
    this.pinY = piny;
  }

  unpin() {
    this.pinX = null;
    this.pinY = null;
  }
}

/*////////////////////////////////////////*/

class Constraint {
  constructor(p1, p2, length) {
    this.p1 = p1;
    this.p2 = p2;
    this.length = length || spacingX;
  }

  resolve() {
    let dx = this.p1.x - this.p2.x;
    let dy = this.p1.y - this.p2.y;
    let dist = Math.sqrt(dx * dx + dy * dy);

    if (dist < this.length) return;

    let diff = (this.length - dist) / dist;

    let mul = diff * 0.5 * (1 - this.length / dist);

    let px = dx * mul;
    let py = dy * mul;

    !this.p1.pinX && (this.p1.x += px);
    !this.p1.pinY && (this.p1.y += py);
    !this.p2.pinX && (this.p2.x -= px);
    !this.p2.pinY && (this.p2.y -= py);

    return this;
  }

  draw() {
    ctx.moveTo(this.p1.x, this.p1.y);
    ctx.lineTo(this.p2.x, this.p2.y);
  }
}

/*////////////////////////////////////////*/

let count = 0;
let dbgFrame = 0; // 调试日志帧计数
let dbgLog = []; // 调试日志缓冲（内存），点「保存日志」下载
const DBG_MAX = 5000; // 缓冲上限，超出丢弃最早一条

class Cloth {
  constructor(clothX, clothY, free) {
    this.clothX = clothX;
    this.clothY = clothY;
    this.points = [];
    this.folded = false; // 是否处于折叠隐藏态
    this.startY = 0; // 顶部锚定线 Y（折叠/判定基准，下面赋真值）

    let startX = canvas.width / 2 - (clothX * spacingX) / 2;
    let startY = canvas.height * opts.topRatio;
    this.startX = startX; // 顶部锚定线 X 起点（画拉手线用）
    this.startY = startY;

    for (let y = 0; y <= clothY; y++) {
      for (let x = 0; x <= clothX; x++) {
        let point = new Point(startX + x * spacingX - spacingX * Math.sin(y), y * spacingY + startY + (y !== 0 ? 5 * Math.cos(x) : 0));
        if (!free && y === 0) {
          point.pin(point.x, point.y);
          point.topPin = true; // 标记顶部固定 pin（折叠时保持，区别于拖拽 pin）
        }
        x !== 0 && point.attach(this.points[this.points.length - 1]);
        y !== 0 && point.attach(this.points[x + (y - 1) * (clothX + 1)]);

        this.points.push(point);
      }
    }
  }

  update(delta) {
    let i = accuracy;

    while (i--) {
      this.points.forEach((point) => {
        point.resolve();
      });
    }

    ctx.beginPath();

    this.points.forEach((point, i) => {
      point.update(delta * delta);

      if (opts.renderCloth) {
        point.draw();
      }

      if (mesh) {
        i *= 2;
        mesh.vertices[i] = point.x;
        mesh.vertices[i + 1] = point.y;
        // uvs 跟随物理点画布位置：布料像「透明窗口」显示该位置的背景画面（与背景对齐）
        mesh.uvs[i] = meshMirrorUv ? 1 - point.x / canvas.width : point.x / canvas.width; // 摄像头镜像 / 演示视频不镜像
        mesh.uvs[i + 1] = point.y / canvas.height;
      }
    });

    ctx.stroke();

    // 布料白边轮廓（便于看出边界/选中）
    if (outline) drawOutline(this);

    // 重建可撕裂 indices（撕裂渲染逻辑在 tearable.js）
    Tearable.rebuild(this, mesh);
    if (mesh) mesh.dirty++; // uvs 每帧随物理点变化，触发 uvs 重传

    // 折叠检测：底边超过顶部锚定线 FOLD_RATIO → 折叠隐藏，显示拉手线
    if (!this.folded) {
      const cols = this.clothX + 1;
      let overTop = 0;
      for (let x = 0; x <= this.clothX; x++) {
        if (this.points[x + this.clothY * cols].y < this.startY) overTop++;
      }
      if (overTop / cols > opts.foldRatio) this.fold();
    }

    // 调试日志：每帧统计写入内存缓冲（点 GUI「保存日志」下载）
    if (opts.debug) {
      dbgFrame++;
      let pinCount = 0,
        maxStretch = 1,
        maxSpeed = 0,
        worst = null;
      for (const p of this.points) {
        if (p.dragPin) pinCount++;
        let sp = Math.max(Math.abs(p.x - p.px), Math.abs(p.y - p.py));
        if (sp > maxSpeed) maxSpeed = sp;
        for (const c of p.constraints) {
          let d = Math.hypot(c.p1.x - c.p2.x, c.p1.y - c.p2.y);
          let r = d / c.length;
          if (r > maxStretch) {
            maxStretch = r;
            worst = { d, len: c.length };
          }
        }
      }
      let w = worst ? ` worst=${worst.d.toFixed(1)}/${worst.len.toFixed(1)}` : '';
      dbgLog.push(`f${dbgFrame} down=${mouse.down} pin=${pinCount} stretch=${maxStretch.toFixed(2)}x${w} speed=${maxSpeed.toFixed(2)}px/f`);
      if (dbgLog.length > DBG_MAX) dbgLog.shift();
    }
  }

  // 折叠：所有点收到顶部锚定线，隐藏 mesh，显示拉手线
  fold() {
    this.folded = true;
    this.points.forEach((p) => {
      p.dragPin = false;
      if (!p.topPin) {
        // 非顶部固定点：设折叠 pin 收到顶部（覆盖拖拽 pin）
        p.foldPin = true;
        p.pinX = p.x;
        p.pinY = this.startY;
      }
    });
    if (mesh) mesh.visible = false;
    drawHandle(this.startY);
    mouse.down = false; // 释放鼠标，避免拖拽状态残留干扰
    console.log('cloth folded');
  }

  // 展开：解除折叠 pin，显示 mesh，重力让其慢慢落下复位
  unfold() {
    this.folded = false;
    this.points.forEach((p) => {
      if (p.foldPin) {
        p.unpin();
        p.foldPin = false;
      }
      p.px = p.x; // 清零速度，避免展开瞬间回弹
      p.py = p.y;
    });
    if (mesh) mesh.visible = true;
    handle.visible = false;
    console.log('cloth unfolded');
  }
}

// 画拉手（折叠态）：卷帘底杆 + 中央拉环 + 下拉提示，整体 y 跟随下拉距离
function drawHandle(y) {
  if (!handle || !cloth) return;
  const left = cloth.startX;
  const right = cloth.startX + cloth.clothX * spacingX;
  const mid = (left + right) / 2;
  const color = 0x6a6a6a;
  handle.clear();
  // 卷帘底杆：圆角横条（布料卷在其后）
  handle.beginFill(color);
  handle.drawRoundedRect(left, y - 3, right - left, 6, 3);
  handle.endFill();
  // 中央拉环：空心圆挂在杆上，抓住下拉
  handle.lineStyle(3, color, 1);
  handle.drawCircle(mid, y, 9);
  // 下拉提示：环下方小三角
  handle.beginFill(color);
  handle.moveTo(mid - 4, y + 13);
  handle.lineTo(mid + 4, y + 13);
  handle.lineTo(mid, y + 19);
  handle.closePath();
  handle.endFill();
  handle.visible = true;
}

// ── 纯指针逻辑：鼠标和手势共用（行为一致，拖拽/切割/折叠/清理全部复用）──
// 手势识别（gesture.js）把捏合/张开映射成「虚拟指针事件」回调下面三个函数，
// 与鼠标走完全相同的路径 → 无需改物理层即可支持手势拖拽/切割/折叠。
function applyPointerMove(x, y, ctrl) {
  mouse.px = mouse.x || x;
  mouse.py = mouse.y || y;
  mouse.x = x;
  mouse.y = y;
  mouse.ctrl = !!ctrl;

  // 折叠态下拉拉手线：跟随指针，超过 HANDLE_DROP 触发展开
  if (cloth && cloth.folded && handleGrabbing && mouse.down) {
    const dy = mouse.y - cloth.startY;
    if (dy > 0) {
      drawHandle(cloth.startY + Math.min(dy, HANDLE_DROP));
      if (dy > HANDLE_DROP) {
        cloth.unfold();
        handleGrabbing = false;
      }
    }
  }
}

function applyPointerDown(x, y, button, ctrl) {
  mouse.down = true;
  mouse.button = button;
  applyPointerMove(x, y, ctrl);
  // 折叠态：靠近拉手线才视为抓住（下拉触发展开）
  handleGrabbing = !!(cloth && cloth.folded && Math.abs(mouse.y - cloth.startY) < HANDLE_GRAB);
}

function applyPointerUp() {
  mouse.down = false;
  mouse.px = null;
  mouse.py = null;
  handleGrabbing = false;
  // 折叠态下拉未到阈值：拉手回弹到顶部锚定线
  if (cloth && cloth.folded) drawHandle(cloth.startY);
  // 松开左键：释放拖拽 pin 的点（顶部固定 pin 不受影响），并清零所有点速度
  if (cloth) {
    cloth.points.forEach((p) => {
      if (p.dragPin) {
        p.unpin();
        p.dragPin = false;
      }
      // 清零速度：去掉拖拽带起的惯性（含被约束拽着跑的邻居），避免与约束弹性叠加成弹跳式回弹
      p.px = p.x;
      p.py = p.y;
    });
  }
  console.log('pointer up');
}

// ── DOM 鼠标/触摸薄封装：手势开启时让位（opts.gesture），交由 gesture.js 驱动 ──
function pointerDown(e) {
  if (opts.gesture) return; // 手势独占，鼠标让位
  const pointer = e.touches ? e.touches[0] : e;
  const button = e.touches ? 1 : e.which || e.button + 1;
  applyPointerDown(pointer.clientX, pointer.clientY, button, !e.touches && !!e.ctrlKey);
}

function pointerMove(e) {
  if (opts.gesture) return;
  const pointer = e.touches ? e.touches[0] : e;
  applyPointerMove(pointer.clientX, pointer.clientY, !e.touches && !!e.ctrlKey);
}

function pointerUp(e) {
  if (opts.gesture) return;
  applyPointerUp();
}

document.body.addEventListener('mousedown', pointerDown);
document.body.addEventListener('contextmenu', (e) => e.preventDefault());
document.body.addEventListener('touchstart', pointerDown);

document.body.addEventListener('mousemove', pointerMove);
document.body.addEventListener('touchmove', pointerMove);

document.body.addEventListener('mouseup', pointerUp);
document.body.addEventListener('touchend', pointerUp);
document.body.addEventListener('mouseleave', pointerUp);
