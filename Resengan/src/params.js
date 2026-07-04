// 环线层参数（单层）+ coreGlow 参数。UI 读写，渲染层每帧读取。
// density 改变需 fibers.rebuild()（顶点数变）；其余每帧读，即时生效。
export const layers = [
    { visible: true, density: 260, pulseSpeed: 3.5, radius: 1.25, spark: true, ringTurns: 4 },
];

// coreGlow 中心光源参数（Core 面板控制，coreGlow 每帧读）
export const coreConfig = { size: 0.5, bright: 0.8 };

// 四叶手里剑叶片参数（Blades 面板控制）
export const bladesConfig = { speed: 1.0, width: 8.0, length: 2.0, opacity: 0.5 };   // speed=旋转, width/length=宽/长, opacity=亮度/透明度
