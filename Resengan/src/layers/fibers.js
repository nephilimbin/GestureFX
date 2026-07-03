// 第 2 层（主体）：球面螺旋流线（螺旋丸形态），分 5 层独立 mesh，每层参数独立（layers[li]）。
// 5 层球壳（半径 = layers[li].radius，每帧读最新），每层 layers[li].density 条球面螺旋流线：
//   θ∈[0,π]（北极→南极），ang = K·θ + φ（绕球螺旋 K 圈，φ 层内错相）
//   x = R·sinθ·cos(ang),  y = R·sinθ·sin(ang),  z = R·cosθ
// 共心（原点）、不共面（3D 螺旋）、不链接（贴球面）。
// 脉冲速度 = layers[li].pulseSpeed，亮点开关 = layers[li].spark，显隐 = layers[li].visible。
// layers 为 UI/fibers 共享引用：density 改需 rebuild，radius/pulseSpeed/spark/visible 每帧读。
import * as THREE from 'three';
import { getColor } from '../themes.js';
import { layers } from '../params.js';

const N_LEVELS = layers.length;          // 5
const N_SEG = 140;
const TAU = Math.PI * 2;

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
            }
            geo.attributes.position.needsUpdate = true;
            geo.attributes.color.needsUpdate = true;
        }
    }

    rebuild();
    return { rebuild, update, layerCount: N_LEVELS };
}
