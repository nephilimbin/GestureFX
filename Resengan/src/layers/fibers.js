// 第 2 层（主体）：[试验] 原"球面螺旋纤维" → 改为"随机朝向球面大圆 + 粒子周向流动"。
// 试验阶段：仅第 4 层（TEST_LAYER=3）跑新算法；其余层（L1/L2/L3/L5）旧螺旋算法已
// 整体注释保留于文件底部（勿删），待新效果确认后再决定去留 / 推广。
//
// 新算法（灵感来自 CSS 螺旋丸参考）：
//   N 个球面大圆（过球心的平面截球面所得），随机 3D 朝向、共享球心（围绕 coreGlow）。
//   每圆上光粒沿周向 α 流动，起点相位随机（不从极点发射）。
//   环线条有暗底色，粒子是流动亮点——视觉等价 CSS 参考的"非均匀环自转"：
//   均匀环自转看不出来（旋转对称），靠粒子局部高亮做周向移动制造旋转感。
// 参数复用：layers[TEST_LAYER].density=环数，radius=大圆半径，pulseSpeed=粒子流速，
//           spark=粒子开关，visible=显隐。density 变触发 rebuild（环数+朝向重排）。
import * as THREE from 'three';
import { getColor, getMainColor } from '../themes.js';   // getColor 供底部旧算法恢复
import { layers } from '../params.js';

const N_SEG = 80;   // 降采样平衡性能（原140→80：段数减半，环线条略糙，CPU减半）
const TAU = Math.PI * 2;

const TEST_LAYER = 0;                       // 唯一环线层（原 L4，radius=1.5）

// --- 球面均匀随机正交基 ---
function randUnit() {
    // Marsaglia 球面均匀采样：返回单位球面上一随机点，作为环平面法线 n
    let x, y, s;
    do { x = Math.random() * 2 - 1; y = Math.random() * 2 - 1; s = x * x + y * y; } while (s >= 1);
    const f = 2 * Math.sqrt(1 - s);
    return { x: x * f, y: y * f, z: 1 - 2 * s };
}
function normalize(v) {
    const len = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z) || 1;
    return { x: v.x / len, y: v.y / len, z: v.z / len };
}
function cross(a, b) {
    return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}
// 由法线 n 构造环平面正交基：u ⊥ n（单位），v = n × u（与 u、n 均正交）
function ringBasis(n) {
    const ref = Math.abs(n.x) < 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
    const d = ref.x * n.x + ref.y * n.y + ref.z * n.z;
    const u = normalize({ x: ref.x - d * n.x, y: ref.y - d * n.y, z: ref.z - d * n.z });
    const v = cross(n, u);
    return { u, v };
}

export function createFibers(scene) {
    let mesh = null, geo = null;
    let PA = null, CO = null;
    let rings = [];   // 每环：{ u, v（环平面正交基）, phase（粒子起点随机相位） }

    // 重建（density 变时由 UI 调用）：重排环数 + 重随机朝向 + 重建缓冲
    function rebuild() {
        if (mesh) { scene.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); }
        const L = layers[TEST_LAYER];
        const nRings = L.density;            // density = 环数
        rings = [];
        for (let i = 0; i < nRings; i++) {
            const n = randUnit();
            const { u, v } = ringBasis(n);
            rings.push({ u, v, phase: Math.random() * TAU });   // 粒子起点随机
        }
        const NV = rings.length * N_SEG * 2;
        PA = new Float32Array(NV * 3);
        CO = new Float32Array(NV * 3);
        geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(PA, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(CO, 3));
        const mat = new THREE.LineBasicMaterial({
            vertexColors: true, transparent: true, opacity: 1.0,
            blending: THREE.AdditiveBlending, depthWrite: false, linewidth: 1,
        });
        mesh = new THREE.LineSegments(geo, mat);
        mesh.visible = L.visible;
        scene.add(mesh);
    }

    // 每帧：位置（大圆几何）+ 颜色（粒子沿周向 α 流动）重算。radius/pulseSpeed/spark/visible 即时读。
    function update(t) {
        if (!mesh) return;
        const L = layers[TEST_LAYER];
        mesh.visible = L.visible;
        if (!L.visible) return;
        const R = L.radius;
        const pulseSpeed = L.pulseSpeed;
        const ringTurns = L.ringTurns;        // 每环粒子数（Ring 面板 Particles/Ring）
        const sparkMult = L.spark ? 1 : 0;

        const [r, g, b] = getMainColor();   // 主色（颜色版控制，圆环+核心统一，B 方案）
        for (let ri = 0; ri < rings.length; ri++) {
            const { u, v, phase } = rings[ri];
            const sb = ri * N_SEG * 2;
            let pxA = 0, pyA = 0, pzA = 0, prevBullet = 0;

            for (let si = 0; si <= N_SEG; si++) {
                const alpha = (si / N_SEG) * TAU;        // 周向角 [0, 2π)
                const ca = Math.cos(alpha), sa = Math.sin(alpha);
                // 球面大圆点：R·(cosα·u + sinα·v)
                const px = R * (ca * u.x + sa * v.x);
                const py = R * (ca * u.y + sa * v.y);
                const pz = R * (ca * u.z + sa * v.z);

                // 粒子（bullet）沿周向 α 流动：RING_TURNS 个等间距亮点/环，起点 phase 随机（cos^35 包络）。
                // 亮点 α = t·pulseSpeed − phase/RING_TURNS → 绕环速度仍为 pulseSpeed（不随粒子数变慢）。
                let s1 = (ringTurns * (alpha - t * pulseSpeed) + phase) % TAU;
                if (s1 < 0) s1 += TAU;
                const bullet = Math.pow(Math.max(0, Math.cos(s1)), 35.0);

                if (si > 0) {
                    const vi = (sb + (si - 1) * 2) * 3;
                    PA[vi] = pxA; PA[vi + 1] = pyA; PA[vi + 2] = pzA;
                    PA[vi + 3] = px; PA[vi + 4] = py; PA[vi + 5] = pz;

                    const peak0 = prevBullet * sparkMult;
                    const peak1 = bullet * sparkMult;
                    const base = 0.10;   // 环线条暗底色（让静止的环也微亮可见）
                    CO[vi]     = r * base + r * 4.0 * peak0;
                    CO[vi + 1] = g * base + g * 4.0 * peak0;
                    CO[vi + 2] = b * base + b * 4.0 * peak0;
                    CO[vi + 3] = r * base + r * 4.0 * peak1;
                    CO[vi + 4] = g * base + g * 4.0 * peak1;
                    CO[vi + 5] = b * base + b * 4.0 * peak1;
                }
                pxA = px; pyA = py; pzA = pz; prevBullet = bullet;
            }
        }
        geo.attributes.position.needsUpdate = true;
        geo.attributes.color.needsUpdate = true;
    }

    rebuild();
    return { rebuild, update, layerCount: layers.length };
}

/* ===========================================================================
 * [已注释保留 · 勿删] 旧算法：球面螺旋纤维（5 层统一循环）
 * ---------------------------------------------------------------------------
 * 原理：N_LEVELS(=5) 层球壳，每层 layers[li].density 条球面螺旋流线：
 *   θ∈[0,π]（北极→南极），ang = K·θ + φ（绕球螺旋 K 圈，φ 层内错相）
 *   x = R·sinθ·cos(ang),  y = R·sinθ·sin(ang),  z = R·cosθ
 * 共心（原点）、不共面（3D 螺旋）、不链接（贴球面）。
 * 光粒沿 θ 经线方向（北极→南极）流动。脉冲=pulseSpeed，亮点=spark，显隐=visible。
 * 试验期改用上方新算法，此实现暂禁用，待第 4 层新效果确认后再决定整体去留 / 推广。
 * ---------------------------------------------------------------------------
const N_LEVELS = layers.length;          // 5
const K = 5;                             // 每条流线绕球的螺旋圈数（全局，暂不分层）
const ROT_SPEED = 0.3;                   // 整体自转速度（当前未启用）

export function createFibers(scene) {
    let meshes = [];      // 每层 LineSegments
    let layersGeo = [];   // 每层 { fp, PA, CO, geo, nFibers }

    // 重建几何（某层 density 变化时调用）。radius 不存 fp（每帧读 layers[li].radius）。
    function rebuild() {
        meshes.forEach(m => scene.remove(m));
        meshes = [];
        layersGeo = [];

        for (let li = 0; li < N_LEVELS; li++) {
            const nPhi = layers[li].density;
            const fp = [];
            for (let pi = 0; pi < nPhi; pi++) {
                const phi = (pi / nPhi) * TAU;
                fp.push({ phi, hue: pi / nPhi, lv: li / (N_LEVELS - 1) });
            }
            const nFibers = fp.length;
            const NV = nFibers * N_SEG * 2;
            const PA = new Float32Array(NV * 3);
            const CO = new Float32Array(NV * 3);
            const geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.BufferAttribute(PA, 3));
            geo.setAttribute('color', new THREE.BufferAttribute(CO, 3));
            const mat = new THREE.LineBasicMaterial({
                vertexColors: true, transparent: true, opacity: 1.0,
                blending: THREE.AdditiveBlending, depthWrite: false, linewidth: 1,
            });
            const mesh = new THREE.LineSegments(geo, mat);
            mesh.visible = layers[li].visible;
            scene.add(mesh);
            meshes.push(mesh);
            layersGeo.push({ fp, PA, CO, geo, nFibers });
        }
    }

    function update(t) {
        for (let li = 0; li < layersGeo.length; li++) {
            meshes[li].visible = layers[li].visible;   // 每帧同步显隐
            if (!layers[li].visible) continue;          // 隐藏层跳过更新，省 CPU
            const { fp, PA, CO, geo, nFibers } = layersGeo[li];
            const R = layers[li].radius;                // 每帧读最新半径
            const pulseSpeed = layers[li].pulseSpeed;
            const sparkMult = layers[li].spark ? 1 : 0;

            for (let fi = 0; fi < nFibers; fi++) {
                const { phi, hue, lv } = fp[fi];
                const [r, g, b] = getColor(hue, lv);
                const phaseOff = fi * 2.618;
                const macroWave = Math.pow(Math.sin(t * 0.35 + phaseOff * 1.3) * 0.5 + 0.5, 2.5);
                const sb = fi * N_SEG * 2;
                let px0 = 0, py0 = 0, pz0 = 0, bf0 = 0;
                let wave0 = 0;

                for (let si = 0; si <= N_SEG; si++) {
                    const a1 = si / N_SEG;
                    const theta = a1 * Math.PI;
                    const sinTh = Math.sin(theta);
                    const cosTh = Math.cos(theta);
                    const ang = K * theta + phi;

                    const px = R * sinTh * Math.cos(ang);
                    const py = R * sinTh * Math.sin(ang);
                    const pz = R * cosTh;
                    const bf = sinTh;  // 两极收敛处变暗，避免汇聚过曝

                    if (si > 0) {
                        const vi = (sb + (si - 1) * 2) * 3;

                        PA[vi] = px0; PA[vi + 1] = py0; PA[vi + 2] = pz0;
                        PA[vi + 3] = px; PA[vi + 4] = py; PA[vi + 5] = pz;

                        let s1 = (a1 * TAU * 1.8 - t * pulseSpeed + phaseOff) % TAU;
                        if (s1 < 0) s1 += TAU;
                        const bullet = Math.pow(Math.max(0, Math.cos(s1)), 35.0);

                        let s2 = (a1 * TAU * 3.6 - t * pulseSpeed * 1.7 + phaseOff * 0.7) % TAU;
                        if (s2 < 0) s2 += TAU;
                        const micro = Math.pow(Math.max(0, Math.cos(s2)), 50.0) * 0.35;

                        const peak0 = (wave0 + micro) * macroWave * sparkMult;
                        const peak1 = (bullet + micro) * macroWave * sparkMult;

                        const base0 = bf0 * 0.14;
                        const base1 = bf * 0.14;

                        const hot0 = peak0 * peak0 * 2.0;
                        const hot1 = peak1 * peak1 * 2.0;

                        CO[vi] = r * base0 + r * 4.0 * peak0 + hot0;
                        CO[vi + 1] = g * base0 + g * 4.0 * peak0 + hot0;
                        CO[vi + 2] = b * base0 + b * 4.0 * peak0 + hot0;

                        CO[vi + 3] = r * base1 + r * 4.0 * peak1 + hot1;
                        CO[vi + 4] = g * base1 + g * 4.0 * peak1 + hot1;
                        CO[vi + 5] = b * base1 + b * 4.0 * peak1 + hot1;

                        wave0 = bullet;
                    }
                    px0 = px; py0 = py; pz0 = pz; bf0 = bf;
                }
                geo.attributes.position.needsUpdate = true;
                geo.attributes.color.needsUpdate = true;
            }
        }
    }

    rebuild();
    return { rebuild, update, layerCount: N_LEVELS };
}
 * =========================================================================== */
