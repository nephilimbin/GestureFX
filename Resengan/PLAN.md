# 螺旋丸 (Resengan) 实现计划

> 目标:开启摄像头 → MediaPipe 识别手 → 在手掌生成、跟随手掌移动的 3D 螺旋丸特效。
> 本文是**评估 + 架构计划**,不含实现代码。`tests/` 下有两个参考效果,本计划是对它们的综合。

---

## 一、两个参考效果拆解

| 维度 | `chakra-energy-orb-animation.html` | `hopf-fibration.html` |
|---|---|---|
| 形态 | **正球体**(radial-gradient 白心→青蓝 `#11e2e2`) | **非球体**(Hopf 纤维立体投影,交织流线网,中心空洞) |
| "螺旋"来源 | 倾斜 `rotateX(80deg)` 的 `chakra-thread` 圆环 + 旋转动画 + 能量爆闪 | 球面纤维数学:`N_LEVELS=5` 层 × `N_PHI=18` 条纤维 × `N_SEG=140` 段,四元数旋转+立体投影 |
| 技术 | **纯 CSS + 少量 JS**,600+ 个 DOM 元素 | **Three.js 0.170**(importmap/ESM)+ OrbitControls |
| 渲染质量 | CSS 动画,无后处理 | `UnrealBloomPass` 泛光 + 自定义 `film` shader(色差/颗粒/暗角)+ 400 浮游粒子 + 6000 星点 + 星云 |
| 配色 | 青蓝(#fff→#11e2e2→#0c9b9b)、白边爆闪 | 3 主题(spectral 蓝/inferno 橙/aether 绿),HSV |
| **螺旋丸契合** | ✅ 形态对、色彩对、流线对、爆闪对 | ✅ 引擎强、有真 3D 球面流线数学 |
| 缺点 | DOM 太重无法实时随手;CSS 3D 视角固定 | 形态不是球(没有球壳),像抽象能量场而非螺旋丸 |

### 综合结论
- **chakra-orb** 给出"螺旋丸该长什么样":明确球壳 + 球面螺旋流线 + 能量爆闪 + 青蓝冷色调。
- **hopf** 给出"怎么高质量渲染它":Three.js 管线、球面纤维流线数学、Bloom、粒子。
- 两者**正交**:一个有形无引擎,一个有引擎无形。
- **合成方向** = 用 hopf 的 Three.js 引擎,渲染 chakra-orb 的形态:一个**明确的球壳** + **缠绕在球面上的螺旋流线**(spherical spiral),配 Bloom 泛光与爆闪,跟随手移动。

---

## 二、目标效果(一句话)

手掌摊开 → 手掌中心凝聚出一颗 3D 螺旋丸:蓝色半透明球壳 + 球面高速旋转的螺旋流线 + 中心白核 + 周围浮游粒子 + 外层爆闪;手掌移动它跟着移动,手掌张得越大球越大,握拳时蓄力爆闪、移出画面则消散。

---

## 三、画布分层(几个画布)

**结论:2 个图层(1 个 `<video>` + 1 个透明 WebGL canvas),开发期可加 1 个 2D debug canvas。**

不采用多 WebGL canvas 方案。理由:螺旋丸和手都在同一屏幕空间,一个透明 Three.js canvas 叠在镜像视频上即可,多 canvas 只增复杂度(Rule 2)。这也与 VeilMesh"摄像头做背景层、特效在上层"的成熟模式一致。

```
z-order 从下到上:
┌─────────────────────────────────────────────┐
│ Layer 1: <video>            摄像头镜像(CSS 镜像 transform: scaleX(-1)) │  z-index: 0
│           (背景层,不进 WebGL,省性能/省纹理)                          │
├─────────────────────────────────────────────┤
│ Layer 2: <canvas> WebGL     Three.js 螺旋丸(renderer alpha:true 透明)  │  z-index: 1
│           - 球壳 + 球面螺旋流线 + 白核 + 粒子 + 爆闪                    │
├─────────────────────────────────────────────┤
│ Layer 3: <canvas> 2D (可选) 手部 21 关键点 debug(开发期,开关控制)      │  z-index: 2
└─────────────────────────────────────────────┘
        Layer 4: dat.GUI 控制面板(右上角,DOM)                          z-index: 10
```

**关键**:Layer 2 的 WebGL renderer 用 `alpha:true` + `clearColor` 透明,让下层视频透出来。螺旋丸位置 = 手掌中心(2D 归一化坐标)反投影到 Three.js 世界。

---

## 四、技术栈

| 用途 | 选型 | 来源 / 理由 |
|---|---|---|
| 3D 渲染引擎 | **Three.js 0.170.0**(importmap + ESM) | 与 hopf 参考完全一致,可直接复用其 Bloom/film/粒子代码 |
| 后处理 | `UnrealBloomPass` + 自定义 `film` shader | 从 hopf 直接移植(色差/颗粒/暗角) |
| 手势识别 | **MediaPipe Tasks Vision 0.10.35** `HandLandmarker` | 复用 VeilMesh `gesture.js` 的懒加载 + GPU/CPU 回退模式 |
| 摄像头 | 原生 `getUserMedia` | 复用 VeilMesh 模式(`muted/playsinline`) |
| 控制面板 | dat.GUI 0.7.9 | 调参(流线密度/旋转速度/Bloom/手势阈值) |
| 构建 | **零构建、零 npm、CDN 加载** | 与 VeilMesh 一致;`localhost:8000` 运行 |

---

## 五、手势 → 螺旋丸 映射(核心交互设计)

复用 VeilMesh `gesture.js` 的状态机骨架,但映射目标从"虚拟指针事件"改为"螺旋丸参数"。MediaPipe 输出 21 关键点,提取:

- **手掌中心** ≈ 关键点 0(手腕)与 9(中指根)中点 → 决定螺旋丸**位置**。
- **手掌尺度** ≐ 关键点 0↔12(中指尖)距离(归一化)→ 决定螺旋丸**大小**。
- **张开度** ≐ 指尖到手掌中心的平均距离(归一化)→ 决定**球壳完整度/能量强度**(可选)。
- **握拳** ≐ 所有手指弯曲(复用 `isFingerExtended` 反向判定)→ 触发**蓄力爆闪**(密度/Bloom 暴增)。

推荐映射:

| 手势 | 螺旋丸状态 |
|---|---|
| 检测到手 | 螺旋丸出现在手掌中心,**渐显**(透明度 0→1,尺寸 0→目标) |
| 手掌移动 | 螺旋丸**平滑跟随**(lerp,避免抖动) |
| 手掌越大(近摄像头) | 螺旋丸**越大**(尺寸 ∝ 手掌尺度) |
| 握拳 | **蓄力**:尺寸略缩、流线密度暴增、Bloom↑、爆闪(模仿螺旋丸压缩) |
| 手离开画面 | **渐隐消散**(粒子向外飞散后清空) |

> 与 VeilMesh 的差异:VeilMesh 是"捏合=拖拽、剪刀手=切割"这种离散动作;螺旋丸是"**连续状态**(位置/大小/能量)",更适合手掌中心连续驱动,而非离散点击。这是合理的方案调整。

---

## 六、核心技术点

### 6.1 球面螺旋线(spherical spiral)— 综合两个参考的关键
螺旋丸的视觉本质 = 查克拉沿球面高速螺旋流动。数学上用**球面螺旋参数方程**:

```
对每条流线 i,参数 θ ∈ [0, π],相位偏移 φ_i:
  x = R · sin(θ) · cos(k·θ + φ_i)
  y = R · sin(θ) · sin(k·θ + φ_i)
  z = R · cos(θ)
```
- `R` = 球半径(由手掌尺度驱动)
- `k` = 缠绕圈数(密度),越大越密(握拳时增大)
- 多条 `φ_i` 错开 → 一簇螺旋线覆盖球面

用 `LineSegments` + `AdditiveBlending`(来自 hopf 的纤维渲染套路),每帧沿参数方向**平移相位**(`θ - t·speed`)制造"流线流动"的动感——这正是 chakra-orb 里 `chakra-thread` 旋转的 3D 升级版。

### 6.2 球壳 + 白核
- 球壳:`ShaderMaterial` 的半透明球体,内壁菲涅尔边缘发光(参考 hopf 的 `glowMesh` BackSide shader)。
- 白核:小半径 `radial-gradient` 风格的发光点(Bloom 让它溢出成白心,对应 chakra-orb 的 `#fff` 心)。

### 6.3 跟随手(2D→3D 反投影)
- 透视相机固定不动(保留立体感),螺旋丸是一个 `THREE.Group`。
- 每帧把手掌中心归一化坐标 `(u,v)` → NDC `(2u-1, 1-2v)` → `Vector3.unproject(camera)` 投到世界,放在 `z=0` 平面附近。
- 用 `lerp` 平滑(系数 ~0.2),消除 MediaPipe 单帧抖动。

### 6.4 性能
- 流线用预分配 `Float32Array` 每帧原地更新(同 hopf `updateFibers`),不重建几何。
- `pixelRatio = min(dpr, 2)`;流线总数默认 ~10 条 × 200 段,握拳可临时加倍。
- 手势识别仅在 `video.currentTime` 变化时推理(同 VeilMesh,避免重复帧)。

---

## 七、文件结构(预期)

```
Resengan/
├── PLAN.md          ← 本文件
├── 技术说明.md       ← 实现完成后补(对齐 VeilMesh 文档风格)
├── index.html       ← 加载 video + Three.js canvas + dat.GUI
├── main.js          ← Three.js 场景/球壳/球面螺旋/粒子/Bloom/跟随手循环
└── gesture.js       ← 复用 VeilMesh 的 HandLandmarker,输出手掌中心/尺度/握拳(改造回调)
```

> 单文件起步(Rule 2),`main.js` 若超 800 行再拆 `orb.js`(球面螺旋)/`fx.js`(后处理)。

---

## 八、分阶段实现路线

| 里程碑 | 内容 | 验收 |
|---|---|---|
| **M1 静态螺旋丸** | Three.js 场景 + 球壳 + 球面螺旋流线 + 白核 + Bloom,屏幕中央自转 | 看起来是"螺旋丸",可鼠标 OrbitControls 转 |
| **M2 视频背景** | `<video>` 镜像背景层 + WebGL 透明叠加 | 摄像头作背景,螺旋丸浮在其上 |
| **M3 手势驱动** | 接入 MediaPipe;手掌中心驱动位置、手掌尺度驱动大小、握拳蓄力 | 手移球移、手大球大、握拳爆闪 |
| **M4 打磨** | 粒子/星点/爆闪(从 hopf 移植)、film shader、消散动画、dat.GUI 调参、主题切换 | 视觉达到 chakra-orb + hopf 综合水准 |

每个里程碑独立可运行(渐进增强),不依赖后续。

---

## 九、风险与注意

- **getUserMedia 需 secure context**:必须 `localhost:8000`(`python3 -m http.server 8000`),`file://` 被拒(VeilMesh 同款约束)。
- **坐标镜像**:摄像头前置 + 视频已 `scaleX(-1)` 镜像,但 MediaPipe 读未镜像帧,故手掌 x 取 `1-x`(同 VeilMesh `gesture.js`)。
- **GPU 竞争**:MediaPipe `delegate:'GPU'` 可能与 Three.js 抢 WebGL 上下文,需 CPU 回退(VeilMesh 已有此 fallback,照搬)。
- **抖动**:手掌关键点单帧抖动大,必须 `lerp` 平滑位置/尺寸。
- **形态风险**:球面螺旋若 `k`/线数调不好,可能像毛线球而非螺旋丸——M1 即需视觉验收迭代。
- **性能**:流线 + Bloom + 粒子在低端机可能掉帧,M4 需保留降级开关(线数/Bloom 强度/像素比)。

---

## 十、决策记录(已确认)

1. **配色主题**:保留多主题切换(spectral 蓝 / inferno 橙 / aether 绿),默认 spectral。
2. **手势映射**:连续驱动(手掌中心→位置、手掌尺度→大小、握拳→蓄力),与 VeilMesh 解耦。
3. **debug 关键点层**:保留(Layer 3,默认关)。
4. **实现顺序**:先做 M1(静态螺旋丸,无摄像头/手势,纯 3D 自转 + OrbitControls),其余里程碑待 M1 视觉验收后再迭代。

---

## 十一、进度

- [~] **M1 静态螺旋丸**(进行中:Three.js 球壳 + 球面螺旋流线 + 白核 + Bloom + 多主题 + dat.GUI 调参)
- [ ] M2 视频背景
- [ ] M3 手势驱动
- [ ] M4 打磨(粒子/星点/film/消散动画)

---

*M1 完成后,根据视觉验收结果再迭代参数与形态。*
