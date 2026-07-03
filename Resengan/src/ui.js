// UI 控件：全局（Palette/Bloom/Particles）+ 每层独立（折叠面板 L1-L5，数据驱动自 layers）。
// 层面板由 layers 数组动态生成，事件委托到 #layerPanels。
// 滑块改 layers[li].xxx；density 变触发 rebuildFibers（顶点数变），其余即时（fibers 每帧读）。
import { layers } from './params.js';

export function setupUI({ setTheme, setBloom, setParticlesVisible, rebuildFibers }) {
    // 主题切换
    document.querySelectorAll('.btn').forEach(b => {
        b.addEventListener('click', e => {
            document.querySelectorAll('.btn').forEach(x => x.classList.remove('active'));
            e.target.classList.add('active');
            setTheme(e.target.dataset.t);
        });
    });

    // Bloom → 泛光强度
    document.getElementById('bloom').addEventListener('input', e => {
        const v = parseFloat(e.target.value);
        setBloom(v);
        document.getElementById('bloomVal').textContent = v.toFixed(1);
    });

    // Particles 开关
    const pToggle = document.getElementById('particlesToggle');
    pToggle.addEventListener('click', () => {
        const on = !pToggle.classList.contains('active');
        pToggle.classList.toggle('active', on);
        pToggle.textContent = on ? 'ON' : 'OFF';
        setParticlesVisible(on);
    });

    // 纤维层：由 layers 动态生成面板
    buildLayerPanels(rebuildFibers);
}

// 由 layers 生成每层面板（单一数据源：layers 改默认值/层数，UI 自动跟随）
function buildLayerPanels(rebuildFibers) {
    const root = document.getElementById('layerPanels');
    root.innerHTML = '';

    layers.forEach((L, li) => {
        const panel = document.createElement('div');
        panel.className = 'layer-panel';
        panel.dataset.layer = li;
        panel.innerHTML = `
            <div class="layer-head">
                <span class="layer-title">Layer ${li + 1}</span>
                <span class="layer-vis ${L.visible ? 'active' : ''}" data-layer="${li}">${L.visible ? 'ON' : 'OFF'}</span>
                <span class="caret">▾</span>
            </div>
            <div class="layer-body">
                <div class="slider-group">
                    <div class="slider-label">Density <span data-val="density">${L.density}</span></div>
                    <input type="range" min="4" max="32" value="${L.density}" step="1" data-layer="${li}" data-param="density">
                </div>
                <div class="slider-group">
                    <div class="slider-label">Pulse <span data-val="pulseSpeed">${L.pulseSpeed.toFixed(1)}</span></div>
                    <input type="range" min="0.5" max="8" value="${L.pulseSpeed}" step="0.1" data-layer="${li}" data-param="pulseSpeed">
                </div>
                <div class="slider-group">
                    <div class="slider-label">Radius <span data-val="radius">${L.radius.toFixed(2)}</span></div>
                    <input type="range" min="0.3" max="3" value="${L.radius}" step="0.05" data-layer="${li}" data-param="radius">
                </div>
                <div class="slider-group">
                    <div class="slider-label">Sparks</div>
                    <div class="toggle-row">
                        <div class="toggle ${L.spark ? 'active' : ''}" data-layer="${li}" data-param="spark">${L.spark ? 'ON' : 'OFF'}</div>
                    </div>
                </div>
            </div>
        `;
        root.appendChild(panel);
    });

    // 点击委托：显隐 / Sparks / 折叠
    root.addEventListener('click', e => {
        const vis = e.target.closest('.layer-vis');
        if (vis) {
            const li = parseInt(vis.dataset.layer);
            const on = !layers[li].visible;
            layers[li].visible = on;
            vis.classList.toggle('active', on);
            vis.textContent = on ? 'ON' : 'OFF';
            return;
        }
        const tog = e.target.closest('.toggle[data-param="spark"]');
        if (tog) {
            const li = parseInt(tog.dataset.layer);
            const on = !layers[li].spark;
            layers[li].spark = on;
            tog.classList.toggle('active', on);
            tog.textContent = on ? 'ON' : 'OFF';
            return;
        }
        const head = e.target.closest('.layer-head');
        if (head) {
            head.parentElement.classList.toggle('open');
            return;
        }
    });

    // 滑块委托：density → rebuild，pulseSpeed/radius 即时
    root.addEventListener('input', e => {
        const rng = e.target.closest('input[type=range]');
        if (!rng) return;
        const li = parseInt(rng.dataset.layer);
        const param = rng.dataset.param;
        const val = parseFloat(rng.value);
        if (param === 'density') {
            layers[li].density = parseInt(rng.value);
            rebuildFibers();
        } else if (param === 'pulseSpeed') {
            layers[li].pulseSpeed = val;
        } else if (param === 'radius') {
            layers[li].radius = val;
        }
        const valEl = rng.closest('.slider-group').querySelector('[data-val]');
        if (valEl) {
            valEl.textContent = param === 'density' ? parseInt(rng.value)
                : param === 'radius' ? val.toFixed(2) : val.toFixed(1);
        }
    });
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
