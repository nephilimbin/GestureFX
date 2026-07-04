// UI 控件：全局（Palette/Color/Bloom strength/Particles）+ 折叠面板（Ring/Core/Bloom）。
// Ring=环线(layers), Core=中心光源(coreConfig), Bloom=泛光 radius/threshold。
// 颜色版（B 方案）：选色 → setMainColor → 圆环+核心统一主色。
import { layers, coreConfig, bladesConfig } from './params.js';
import { setMainColor } from './themes.js';

export function setupUI({ setTheme, setBloom, setBloomRadius, setBloomThreshold, setParticlesVisible, rebuildFibers }) {
    // 主题切换（预设：setTheme 同时设主色为该主题核心色 → 圆环+核心统一）
    document.querySelectorAll('.btn').forEach(b => {
        b.addEventListener('click', e => {
            document.querySelectorAll('.btn').forEach(x => x.classList.remove('active'));
            e.target.classList.add('active');
            setTheme(e.target.dataset.t);
            const colorEl = document.getElementById('colorPicker');
            if (colorEl) colorEl.value = '#' + GLOW_HEX[e.target.dataset.t];
        });
    });

    // 颜色版（B 方案）：圆环 + 核心统一主色
    document.getElementById('colorPicker').addEventListener('input', e => {
        setMainColor(hexToRgb(e.target.value));
    });

    // Particles 开关
    const pToggle = document.getElementById('particlesToggle');
    pToggle.addEventListener('click', () => {
        const on = !pToggle.classList.contains('active');
        pToggle.classList.toggle('active', on);
        pToggle.textContent = on ? 'ON' : 'OFF';
        setParticlesVisible(on);
    });

    // 折叠面板：Ring / Core / Bloom
    buildPanels(rebuildFibers, setBloomRadius, setBloomThreshold);
}

// 主题预设色（hex 字符串，用于同步颜色选择器显示）
const GLOW_HEX = { spectral: '#4488ff', inferno: '#ff6622', aether: '#44ff88' };

// 生成 Ring / Core / Bloom 三面板，事件委托到 #panels
function buildPanels(rebuildFibers, setBloomRadius, setBloomThreshold) {
    const root = document.getElementById('panels');
    root.innerHTML = '';
    const L = layers[0];

    root.innerHTML = `
        <div class="layer-panel open" data-panel="ring">
            <div class="layer-head"><span class="layer-title">Ring</span><span class="caret">▾</span></div>
            <div class="layer-body">
                ${slider('Density', 'density', L.density, 4, 360, 1)}
                ${slider('Pulse', 'pulseSpeed', L.pulseSpeed.toFixed(1), 0.5, 30, 0.1)}
                ${slider('Radius', 'radius', L.radius.toFixed(2), 0.3, 3, 0.05)}
                ${slider('Particles/Ring', 'ringTurns', L.ringTurns, 1, 16, 1)}
                <div class="slider-group"><div class="slider-label">Sparks</div>
                    <div class="toggle-row"><div class="toggle ${L.spark ? 'active' : ''}" data-param="spark">${L.spark ? 'ON' : 'OFF'}</div></div>
                </div>
            </div>
        </div>
        <div class="layer-panel" data-panel="core">
            <div class="layer-head"><span class="layer-title">Core</span><span class="caret">▾</span></div>
            <div class="layer-body">
                ${slider('Size', 'size', coreConfig.size.toFixed(2), 0.1, 1.5, 0.05, 'core')}
                ${slider('Brightness', 'bright', coreConfig.bright.toFixed(2), 0, 2, 0.05, 'core')}
            </div>
        </div>
        <div class="layer-panel open" data-panel="bloom">
            <div class="layer-head"><span class="layer-title">Bloom</span><span class="caret">▾</span></div>
            <div class="layer-body">
                ${slider('Strength', 'bloomStrength', '1.4', 0, 3, 0.1, 'bloom')}
                ${slider('Radius', 'bloomRadius', '0.55', 0, 2, 0.05, 'bloom')}
                ${slider('Threshold', 'bloomThreshold', '0.18', 0, 1, 0.01, 'bloom')}
            </div>
        </div>
        <div class="layer-panel" data-panel="blades">
            <div class="layer-head"><span class="layer-title">Blades</span><span class="caret">▾</span></div>
            <div class="layer-body">
                ${slider('Speed', 'speed', bladesConfig.speed.toFixed(2), -100, 100, 0.1, 'blades')}
                ${slider('Width', 'width', bladesConfig.width.toFixed(2), 0.2, 8, 0.1, 'blades')}
                ${slider('Length', 'length', bladesConfig.length.toFixed(2), 0.2, 8, 0.1, 'blades')}
                ${slider('Opacity', 'opacity', bladesConfig.opacity.toFixed(2), 0, 1, 0.05, 'blades')}
            </div>
        </div>
    `;

    // 点击委托：Sparks 开关 / 折叠
    root.addEventListener('click', e => {
        const tog = e.target.closest('.toggle[data-param="spark"]');
        if (tog) {
            const on = !L.spark;
            L.spark = on;
            tog.classList.toggle('active', on);
            tog.textContent = on ? 'ON' : 'OFF';
            return;
        }
        const head = e.target.closest('.layer-head');
        if (head) { head.parentElement.classList.toggle('open'); return; }
    });

    // 滑块委托：按 data-target 分发（ring 省略 / core / bloom）
    root.addEventListener('input', e => {
        const rng = e.target.closest('input[type=range]');
        if (!rng) return;
        const target = rng.dataset.target;        // undefined=ring
        const param = rng.dataset.param;
        const val = parseFloat(rng.value);
        const valEl = rng.closest('.slider-group').querySelector('[data-val]');

        if (target === 'core') {
            if (param === 'size') coreConfig.size = val;
            else if (param === 'bright') coreConfig.bright = val;
            if (valEl) valEl.textContent = val.toFixed(2);
        } else if (target === 'bloom') {
            if (param === 'bloomStrength') setBloom(val);
            else if (param === 'bloomRadius') setBloomRadius(val);
            else if (param === 'bloomThreshold') setBloomThreshold(val);
            if (valEl) valEl.textContent = (param === 'bloomStrength') ? val.toFixed(1) : val.toFixed(2);
        } else if (target === 'blades') {
            if (param === 'speed') bladesConfig.speed = val;
            else if (param === 'width') bladesConfig.width = val;
            else if (param === 'length') bladesConfig.length = val;
            else if (param === 'opacity') bladesConfig.opacity = val;
            if (valEl) valEl.textContent = val.toFixed(2);
        } else {   // ring
            if (param === 'density') { L.density = parseInt(rng.value); rebuildFibers(); }
            else if (param === 'pulseSpeed') L.pulseSpeed = val;
            else if (param === 'radius') L.radius = val;
            else if (param === 'ringTurns') L.ringTurns = parseInt(rng.value);
            if (valEl) {
                valEl.textContent = (param === 'density' || param === 'ringTurns') ? parseInt(rng.value)
                    : param === 'radius' ? val.toFixed(2) : val.toFixed(1);
            }
        }
    });
}

// 滑块 HTML（target 省略=ring）
function slider(label, param, val, min, max, step, target) {
    const t = target ? ` data-target="${target}"` : '';
    return `<div class="slider-group"><div class="slider-label">${label} <span data-val="${param}">${val}</span></div>
        <input type="range" min="${min}" max="${max}" value="${val}" step="${step}" data-param="${param}"${t}></div>`;
}

// #rrggbb → [r,g,b]（0-1），供颜色版。
function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

// FPS：返回 { tick }，主循环每帧调用一次。
export function createFpsTracker() {
    const fpsEl = document.getElementById('fps');
    let frameCount = 0, lastFpsTime = performance.now();
    function tick() {
        frameCount++;
        const now = performance.now();
        if (now - lastFpsTime > 500) {
            fpsEl.textContent = Math.round(frameCount / ((now - lastFpsTime) / 1000)) + ' FPS';
            frameCount = 0; lastFpsTime = now;
        }
    }
    return { tick };
}
