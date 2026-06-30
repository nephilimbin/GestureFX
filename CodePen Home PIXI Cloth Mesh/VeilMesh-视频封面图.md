# VeilMesh 视频封面图制作指引

> 项目:VeilMesh(面纱网格) · 比例 4:3 · 用途:演示视频封面

---

## 一、关于「产品」的一句话

不用纠结。「产品」的核心是**有人用 + 解决了某个需求**。VeilMesh 现在更像一个**交互 demo / 技术作品**——是 Vibe Coding 的产物,但还不一定是「产品」。哪天有人因为「想掀开看看底下是什么」而真的用它,它就成了产品。在那之前,叫 demo、作品、实验都很合适,词不重要,好玩且能用就行。

---

## 二、⚠️ 关键现实:AI 生成中文文字会乱码

AI 绘图模型(无论 Midjourney / SD / DALL-E)生成「中文文字」基本会乱码,英文 `VeilMesh` 还能赌一把,中文「面纱网格」几乎必崩。

**专业做法 = 两步走:**

1. **AI 只生成背景场景**(人物掀面纱 + 上方留白)。
2. **文字后期用 PS / Figma / Canva 叠加**(中英文都稳)。

下面的提示词按这个思路给出「干净的背景图」。

---

## 三、🎨 AI 绘图提示词(背景场景,英文)

```
A 3D animated character, Pixar-Disney style, young and expressive,
eyes wide open with curiosity and wonder, gently lifting up one
corner of a translucent shimmering veil. The veil has a subtle
glowing wireframe/grid texture giving a tech-magic feel. The
character peeks behind the lifted veil, surprised and intrigued.
Soft cinematic rim lighting, shallow depth of field, dreamy bokeh
background in cool blue-teal tones. Generous clean negative space
in the TOP portion of the frame reserved for a title. Character
composed in the lower-center, veil flowing diagonally upward.
Magical reveal atmosphere, highly detailed, clean minimal
composition. --ar 4:3 --style raw --v 6
```

> **用法**:Midjourney 直接用(带 `--ar 4:3`)。用 DALL-E / Stable Diffusion 的话,删掉末尾参数,手动设比例 4:3。

**提示词解读**

| 要素 | 设定 |
|---|---|
| 人物 | Pixar/Disney 风 3D 动画人物,表情丰富 |
| 状态 | 好奇、睁大眼,掀起面纱一角探头 |
| 面纱 | 半透明流光,带网格光感(tech-magic 呼应「网格」) |
| 背景 | 冷蓝青色调,虚化 bokeh,突出人物 |
| 构图 | **上半部分强制留白**(给标题腾位置),人物居中下 |
| 氛围 | 揭秘、魔法感 |

---

## 四、📐 文字布局规格(后期叠加,4:3)

以 **1600×1200** 画布为例:

| 元素 | 位置 | 规格 |
|---|---|---|
| 主标题「面纱网格」 | 水平居中,垂直中心 ≈ 画面顶下 **25%(~300px)** | 字高 ≈ 画面高 **1/4(~300px)**,特粗体,白色 + 发光/投影 |
| 副标题「VeilMesh」 | 主标题正下方,紧贴 | 字号 ≈ 主标题的 1/3(~100px),细体,浅灰/淡青,字距拉开 |
| 人物 | 画面下 1/2(~50%–95%),水平居中或略偏 | — |

**可读性技巧**:文字区背景若不够干净,叠一层**顶部向下渐变的半透明深色遮罩**(从透明到 ~30% 黑),白字就清晰了。

---

## 五、🖼 布局示意

```
┌───────────────────────────────┐
│                               │  ← 顶部留白(负空间)
│                               │
│        面  纱  网  格          │  ← 主标题:居中,垂直~1/4,字高~1/4
│          VeilMesh             │  ← 副标题:主标题下,较小
│                               │
│            ╲ (掀起的面纱)      │
│          🧍 人物(好奇探头)     │  ← 下半区
│                               │
└───────────────────────────────┘   4:3
```

---

## 六、可选调整方向

- **人物风格**:写实 / 二次元 / Q 版 / 赛博朋克 —— 换提示词里的 `Pixar-Disney style`。
- **色调**:暖橙金(更温暖)/ 深紫(更神秘)/ 赛博霓虹 —— 换 `cool blue-teal tones`。
- **面纱质感**:更透 / 更厚的织物 / 纯发光线框 —— 调 `translucent shimmering veil` 和 `wireframe/grid texture` 的比重。
- **副标题文案**:若想强调 Vibe Coding,副标题可改为 `VeilMesh — a Vibe Coding demo`。
