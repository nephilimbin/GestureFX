// 每层（L1-L5）独立参数：UI 读写，fibers 每帧读取。
// 单一共享数组（零封装）：UI 改 layers[li].xxx，fibers 读 layers[li].xxx。
// density 改变需 fibers.rebuild()（顶点数变）；其余每帧读，即时生效。
export const layers = [
    { visible: true, density: 18, pulseSpeed: 3.5, radius: 0.9, spark: true }, // L1
    { visible: true, density: 18, pulseSpeed: 3.5, radius: 1.1, spark: true }, // L2
    { visible: true, density: 18, pulseSpeed: 3.5, radius: 1.3, spark: true }, // L3
    { visible: true, density: 18, pulseSpeed: 3.5, radius: 1.5, spark: true }, // L4
    { visible: true, density: 18, pulseSpeed: 3.5, radius: 1.7, spark: true }, // L5
];
