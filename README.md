# GestureFX

基于 Mac 前置摄像头的**手势驱动视觉特效**试验集合——用 MediaPipe 识别手部关键点，驱动各种可交互的视觉特效。每个特效独立探索一种「手 × 画面」的交互可能，互不耦合，便于持续试验新点子。

> 当前内置特效：**VeilMesh**、**LensFrame**。更多特效探索中。

---

## 特效

### VeilMesh（面纱网格）

一块贴着**摄像头实时流**的「伪透明」可形变幕布：布料与全屏摄像头背景像素级对齐，视觉上像一块透明面纱；通过手势让它形变，露出底层底图。

**手势**（dat.GUI「手势识别」开关，开启时鼠标让位、手势独占）：

| 手势 | 动作 |
|------|------|
| 食指+拇指 **捏合** | 抓住并拖拽布料 |
| **剪刀手 ✌️**（食+中指伸、无名+小指弯）扫过 | 切割撕裂，露底图 |
| 底部上拖 | 折叠收起 |
| 下拉拉手 | 展开 |

也可继续用鼠标：左键拖拽、`Ctrl`+左键切割。

**技术栈**：[PIXI v4.8.7](https://github.com/pixijs/pixijs)（可撕裂布料网格物理）· [MediaPipe Tasks Vision](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker/web_js)（手部关键点 + 手势状态机）· [dat.GUI](https://github.com/dataarts/dat.gui)（控制面板）· 原生 `getUserMedia`。零构建、零 npm 依赖，CDN 加载。

**运行**：

```bash
cd VeilMesh
python3 -m http.server 8000
```

浏览器打开 http://localhost:8000 ，允许摄像头权限。`getUserMedia` 与 ES Module 的 CDN 导入都要求 **localhost / HTTPS**，不能直接双击 html 打开；首次运行需联网加载 MediaPipe wasm + 模型。

📁 架构、核心机制、可调参数、交互细节详见 [`VeilMesh/技术说明.md`](./VeilMesh/技术说明.md)。

### LensFrame（手势取景框）

拇指与食指撑成 **L 形**，那块被两根手指圈出的区域实时套上**复古胶片滤镜**：暖褐调 + 颗粒 + 暗角 + 扫描线，外加取景框描边与 `● REC` / 计时角标。手指张合即缩放、转手腕即旋转，框随手走。

**手势**（自动识别，无需开关）：

| 手势 | 动作 |
|------|------|
| 拇指+食指伸、其余指弯（**L 形**） | 取景框渐显跟随，框内套胶片滤镜 |
| 其它 / 无手 | 取景框渐隐消散 |

**技术栈**：[MediaPipe Tasks Vision](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker/web_js)（L 形手势 + 四角几何）· CSS `clip-path: polygon` + `filter`（取景框裁剪与胶片氛围，GPU 加速）· Canvas 2D（边框/角标）。零构建、零 npm 依赖，CDN 加载。

**运行**：

```bash
cd LensFrame
python3 -m http.server 8000
```

浏览器打开 http://localhost:8000 ，允许摄像头权限，举起手撑成 L 即可。同样要求 localhost / HTTPS。

📁 架构、手势映射、几何推导、可调参数详见 [`LensFrame/技术说明.md`](./LensFrame/技术说明.md)。
