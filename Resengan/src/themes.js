// 主题配色：hsvRgb / THEMES / GLOW_COLORS / getColor / mainColor / setTheme。
// theme 为模块级状态；getColor 读它（旧螺旋算法用，现 fibers 改用 mainColor）。
// mainColor（B 方案）：圆环 fibers + 核心光球 coreGlow 共用的统一主色；
//   setTheme 切主题时设为该主题核心色（GLOW_COLORS），颜色选择器可手动覆盖。
// HSV 公式与原文件一字不改。
import * as THREE from 'three';

export function hsvRgb(h, s, v) {
    h = ((h % 1) + 1) % 1;
    const i = Math.floor(h * 6), f = h * 6 - i,
        p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
    switch (i % 6) {
        case 0: return [v, t, p]; case 1: return [q, v, p];
        case 2: return [p, v, t]; case 3: return [p, q, v];
        case 4: return [t, p, v]; default: return [v, p, q];
    }
}

export const THEMES = {
    spectral: {
        fog: 0x010210,
        particle: 0x88ccff,
        getColor(hue, lv) {
            const h = 0.52 + 0.38 * Math.sin(hue * Math.PI);
            const s = 0.75 + 0.2 * lv;
            return hsvRgb(h, s, 0.95 + 0.3 * lv);
        }
    },
    inferno: {
        fog: 0x030104,
        particle: 0xff8833,
        getColor(hue, lv) {
            const h = 0.0 + 0.12 * Math.pow(Math.sin(hue * Math.PI), 1.3);
            const s = 0.92 + 0.08 * lv;
            return hsvRgb(h, s, 1.0 + 0.35 * lv);
        }
    },
    aether: {
        fog: 0x010806,
        particle: 0x66ffaa,
        getColor(hue, lv) {
            const h = 0.22 + 0.22 * Math.sin(hue * Math.PI * 2);
            const s = 0.7 + 0.25 * lv;
            return hsvRgb(h, s, 0.9 + 0.35 * lv);
        }
    }
};

// 中心光源在三主题下的颜色（独立于 THEMES.particle）；同时作为 mainColor 的主题预设。
export const GLOW_COLORS = { spectral: 0x4488ff, inferno: 0xff6622, aether: 0x44ff88 };

// 当前主题（模块级，getColor 读取）
let theme = 'inferno';
export function getTheme() { return theme; }
export function getColor(hue, lv) { return THEMES[theme].getColor(hue, lv); }

// 主色（B 方案）：圆环 fibers + 核心光球 coreGlow 共用，统一主色。
// setTheme 切主题时设为 GLOW_COLORS[t]；颜色选择器（UI）可手动覆盖。
function hexToRgb(hex) {
    return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}
let mainColor = hexToRgb(GLOW_COLORS[theme]);   // 默认 = 当前主题（inferno）核心色
export function getMainColor() { return mainColor; }
export function setMainColor(rgb) { mainColor = rgb; }

// 由 main 装配时注入 scene / 粒子材质，返回 setTheme（切 fog/粒子 + 主色预设）。
// glowMat 不再在此设色：coreGlow 每帧用 mainColor 覆盖（B 方案统一）。参数保留以兼容 main 调用。
export function createThemeApplier({ scene, particleMat, glowMat }) {
    function setTheme(t) {
        theme = t;
        const cfg = THEMES[t];
        scene.fog.color.setHex(cfg.fog);
        particleMat.uniforms.uColor.value.setHex(cfg.particle);
        setMainColor(hexToRgb(GLOW_COLORS[t]));   // 主色 = 该主题核心色（圆环+核心统一）
    }
    setTheme(theme); // 初始化为默认主题（inferno）
    return { setTheme };
}
