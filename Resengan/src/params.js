// 环线层参数（单层）+ coreGlow 参数。UI 读写，渲染层每帧读取。
// density 改变需 fibers.rebuild()（顶点数变）；其余每帧读，即时生效。
export const layers = [
    { visible: true, density: 18, pulseSpeed: 3.5, radius: 1.5, spark: true, ringTurns: 4 },
];

// coreGlow 中心光源参数（Core 面板控制，coreGlow 每帧读）
export const coreConfig = { size: 0.5, bright: 0.8 };
