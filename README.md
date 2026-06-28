# GestureFX

基于 Mac 前置摄像头的手势驱动视觉特效演示。**当前效果：拇指+食指捏合 → 掀开幕布露出图片**。

摄像头真实画面作为背景，中央悬一个图片框，半透明绒布盖住图片。拇指与食指**捏合（pinch）**即抓住幕布——捏住离手最近的那个角，向画面中央掀起，被掀起的三角布面**翻折过来**（带折痕阴影、褶皱、布边高光），露出该三角区域的图片；**松手后布弹簧式回弹**盖回。底图内置默认照片，可点「换图片」上传本地图替换。

技术栈：**MediaPipe Hands**（识别五指尖坐标）+ **原生 Canvas 2D**（摄像头背景 + 图片框 + offscreen 幕布合成 + 翻折几何 + 弹簧回弹）。零构建、零 npm 依赖，CDN 加载。

## 运行

前置条件：联网（首次加载 MediaPipe wasm + 在线模型；默认底图走 picsum）、Chrome 或 Safari 最新版。

> `getUserMedia` 与 ES Module 的 CDN 导入都要求在 **localhost / HTTPS** 下运行，不能直接双击 html 打开。浏览器若缓存旧文件，需硬刷新（Cmd+Shift+R）。

```bash
python3 -m http.server 8000
```

浏览器打开 http://localhost:8000 ，允许摄像头权限，把手伸到**图片框某一角附近**，**捏合拇指与食指**即抓住该角，向画面中央拖动掀起；松手幕布回弹。点左上角「换图片」可替换底图。

## 交互逻辑

- 追踪**五指尖**，取**拇指尖**与**食指尖**计算归一化距离。
- 距离 EMA 平滑后，进入 `PINCH_ON` → 判定捏合（抓住）；激活后 `PINCH_HOLD` 帧内不释放，退出阈值 `PINCH_OFF`（迟滞 + hold，根治关键点抖动导致的抓/放横跳）。
- 激活瞬间锁定**离手最近的图片框角**作为掀起角；peel 进度 = pinch 点到该角的距离 / 对角线长（0=盖住，1=揭到对角线）。
- 掀起几何：折痕连接该角两条邻边上的两点 D、E，三角形 CDE 被掀起；其关于折痕的镜像 C' 决定**翻折面 C'DE**。
- 松手 → peel 弹簧归零，幕布回弹盖住（**动态可恢复**）。手丢失 → hold 耗尽后自动释放。

## 架构

追踪层与渲染层解耦，便于持续扩展新效果：

| 文件 | 职责 |
|------|------|
| `js/hand-tracker.js` | MediaPipe HandLandmarker 封装，输出五个指尖归一化坐标。所有效果共用 |
| `js/effects/base.js` | Effect 统一接口：`init(canvas, video) / onPointers / render / resize / dispose` |
| `js/effects/curtain.js` | 揭幕效果（Canvas 2D：摄像头背景 + 图片框 + offscreen 幕布 + 翻折几何 + 弹簧回弹 + pinch hold 去抖） |
| `js/main.js` | 摄像头、主循环、坐标镜像、捏合心跳、调试窗、图片上传 |
| `css/style.css` | 全屏布局、调试窗、换图按钮样式 |

数据流：

```
getUserMedia(前置摄像头) → <video>
      ├→ MediaPipe HandLandmarker.detectForVideo() → 五指尖坐标
      │        ↓ 取拇指尖/食指尖 → 距离 EMA + hold → pinch 状态 + 抓取点(镜像后)
      │        ↓ 抓取点 → 最近角 + peel 进度(弹簧)
      └→ <canvas>(2D)：
              ① 摄像头画面(镜像 cover) + 压暗
              ② 图片框 R：图片 cover
              ③ 幕布层(offscreen)：半透明幕布，destination-out 擦掀起三角 CDE → 露出图片
              ④ 翻折面 C'DE + 折痕阴影 + 褶皱线 + 捏合点
```

## 新增效果（后续扩展方式）

1. 在 `js/effects/` 下新建文件，`extends Effect` 实现接口方法，自行 `getContext`。
2. `onPointers(tips)` 收到 `[{ x, y, speed }]`：`x,y` 为镜像后归一化坐标；顺序固定为 [拇指尖, 食指尖, 中指尖, 无名指尖, 小指尖]；`speed` 为帧间移动距离；手丢失时为空数组（应复位状态）。
3. 在 `js/main.js` 用新类替换 `new CurtainEffect()`。追踪层（`HandTracker`）完全复用。

> 后续可扩展：沿拖动轨迹的带状撕开（非固定角）、布料网格物理（更真实褶皱）、双手各拉一角、顶部效果切换 UI。

## 可调参数

`js/effects/curtain.js` 顶部常量：

| 常量 | 默认 | 含义 |
|------|------|------|
| `PINCH_ON` | 0.07 | 捏合进入阈值（归一化距离，EMA 后），越小越难抓 |
| `PINCH_OFF` | 0.12 | 捏合退出阈值（迟滞），应大于 `PINCH_ON` |
| `PINCH_HOLD` | 20 | 激活后保持帧数，滤关键点抖动（横跳时调大） |
| `DIST_EMA` | 0.6 | 两指距离平滑系数，越大越稳 |
| `SPRING_STIFF` | 0.18 | peel 弹簧刚度 |
| `SPRING_DAMP` | 0.72 | peel 弹簧阻尼 |
| `CURTAIN_ALPHA` | 0.82 | 幕布不透明度（半透明透出图片） |
| 图片框 | `62%×55%` 居中 | 见 `resize()` |

## 已知限制

- 默认底图走 **picsum**（在线），首次需联网；失败显示占位，可「换图片」上传本地图（离线可用）。
- 掀起角固定为图片框**四角之一**（离手最近），peel 最多到对角线（掀开约半张）；非任意形状撕开。
- 幕布是半透明盖住整张图片框，未揭开处隐约可见图片。
- 默认底图/图片框尺寸/位置固定，未做拖拽调整。
- MediaPipe wasm 与模型走在线 CDN，首次运行需联网。

## 来源

- MediaPipe Hand Landmarker（Web）：https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker/web_js
- @mediapipe/tasks-vision CDN：https://www.jsdelivr.com/package/npm/@mediapipe/tasks-vision
- 默认底图 picsum：https://picsum.photos
