# GestureFX

基于 Mac 前置摄像头的手势驱动视觉特效演示。**第一版：手指划动 → 画面水波纹折射**。

摄像头实时画面作为水面背景，五个手指尖划过水面时在划过位置激发波纹，画面被折射扭曲并带高光与暗角。**手指静止时不产生波纹**，旧波纹随物理衰减自然消失——波纹随「划过」产生。

技术栈：**MediaPipe Hands**（识别五指尖坐标）+ **原生 WebGL**（水波物理 + 折射 shader）。零构建、零 npm 依赖，CDN 加载。

## 运行

前置条件：联网（首次加载 MediaPipe wasm + 在线模型）、Chrome 或 Safari 最新版。

> `getUserMedia` 与 ES Module 的 CDN 导入都要求在 **localhost / HTTPS** 下运行，不能直接双击 html 打开。浏览器若缓存旧文件，需硬刷新（Cmd+Shift+R）。

```bash
cd tests/GestureFX
python3 -m http.server 8000
```

浏览器打开 http://localhost:8000 ，允许摄像头权限，在镜头前划动手指即可看到水波纹。

## 交互逻辑

- 同时追踪**五个指尖**（拇指、食指、中指、无名指、小指）。
- 每帧计算每个指尖的**移动速度**：速度超过阈值才注入波源，强度随速度增大。
- 手指静止 → 不注入 → 波纹衰减消失；划动 → 沿轨迹产生波纹。

## 架构

追踪层与渲染层解耦，便于持续扩展新效果：

| 文件 | 职责 |
|------|------|
| `js/hand-tracker.js` | MediaPipe HandLandmarker 封装，输出五个指尖归一化坐标。所有效果共用 |
| `js/effects/base.js` | Effect 统一接口：`init / onPointers / render / resize / dispose` |
| `js/effects/ripple.js` | 水波纹效果（CPU 高度图物理 + WebGL 折射） |
| `js/main.js` | 摄像头、WebGL、主循环、坐标镜像、帧间速度计算、调试窗 |
| `css/style.css` | 全屏布局、镜像、调试窗样式 |

数据流：

```
getUserMedia(前置摄像头) → <video>
      ├→ MediaPipe HandLandmarker.detectForVideo() → 五指尖坐标
      └→ WebGL texture（每帧上传）→ 水面背景
              ↑ 移动中的指尖(镜像 x、映射网格、按速度注入) 激发波源
      CPU 水波高度图物理 + 折射 shader → <canvas>
```

## 新增效果（后续扩展方式）

1. 在 `js/effects/` 下新建文件，`extends Effect` 实现五个接口方法。
2. `onPointers(tips)` 收到 `[{ x, y, speed }]`：`x,y` 为镜像后归一化坐标，`speed` 为帧间移动距离，手丢失时为空数组。
3. 在 `js/main.js` 用新类替换 `new RippleEffect()`。追踪层（`HandTracker`）完全复用。

> 已规划后续效果：掀幕布（`curtain.js`，用 `x,y` 绝对位置掀起区域）、多指尖 / 手势（捏合、挥手）触发不同特效、顶部效果切换 UI。

## 可调参数

`js/effects/ripple.js` 的 `RippleEffect` 构造参数：

| 参数 | 默认 | 含义 |
|------|------|------|
| `gridScale` | 0.3 | 水波网格密度，越大越细腻、越耗 CPU |
| `damping` | 0.985 | 波纹衰减速度，越小消失越快 |
| `strength` | 0.5 | 单次波源基础强度 |
| `radius` | 3 | 波源半径（网格单位） |
| `refract` | 0.2 | 折射扭曲强度 |
| `specular` | 0.35 | 高光强度 |
| `movementThreshold` | 0.003 | 低于此移动量不产生波纹（滤抖动），越小越敏感 |
| `speedScale` | 15 | 移动速度 → 波纹强度倍率，越大划动越易出强波 |

## 已知限制

- 画面按窗口比例铺满（stretch），摄像头 16:9 与窗口比例不一致时会有轻微拉伸。
- 水波物理在 CPU 计算（分辨率受 `gridScale` 限制），未来可迁移到 GPU ping-pong 以提升精度与性能。
- MediaPipe wasm 与模型走在线 CDN，首次运行需联网。
- 速度阈值需按实际摄像头帧率/分辨率微调：太敏感则手抖也起波，太迟钝则轻划无反应。

## 来源

- MediaPipe Hand Landmarker（Web）：https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker/web_js
- @mediapipe/tasks-vision CDN：https://www.jsdelivr.com/package/npm/@mediapipe/tasks-vision
