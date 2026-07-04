// 第 1 层（中心）：中心光源 —— BackSide 菲涅尔发光球。
// update 每帧用 mainColor 覆盖 uColor（B 方案），读 coreConfig 控制 size/bright（Core 面板）。
import * as THREE from 'three';
import { getMainColor } from '../themes.js';
import { coreConfig } from '../params.js';

export function createCoreGlow(scene) {
    const glowGeo = new THREE.SphereGeometry(0.6, 32, 32);
    const glowMat = new THREE.ShaderMaterial({
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide,
        uniforms: {
            uColor: { value: new THREE.Color(0xff6622) },
            uTime: { value: 0 },
            uPulse: { value: coreConfig.bright },   // 亮度乘数（Core 面板 Brightness 控制）
        },
        vertexShader: `
        varying vec3 vNormal; varying vec3 vPos;
        void main(){
          vNormal = normalize(normalMatrix * normal);
          vPos = (modelViewMatrix * vec4(position,1.0)).xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
        fragmentShader: `
        uniform vec3 uColor; uniform float uTime; uniform float uPulse;
        varying vec3 vNormal; varying vec3 vPos;
        void main(){
          float intensity = pow(0.65 - dot(vNormal, vec3(0,0,1.0)), 2.5);
          float pulse = uPulse;   // 亮度乘数（原固定 0.8，现 Core 面板控制；已去呼吸）
          gl_FragColor = vec4(uColor * intensity * pulse * 0.5, intensity * 0.35);
        }
      `
    });
    const glowMesh = new THREE.Mesh(glowGeo, glowMat);
    scene.add(glowMesh);

    function update(t) {
        glowMat.uniforms.uTime.value = t;
        const [r, g, b] = getMainColor();            // 核心色 = 主色（B 方案，与圆环统一）
        glowMat.uniforms.uColor.value.setRGB(r, g, b);
        glowMat.uniforms.uPulse.value = coreConfig.bright;   // 亮度（Core 面板）
        const gs = coreConfig.size;                          // 尺寸（Core 面板）
        glowMesh.scale.setScalar(gs);
    }

    return { mesh: glowMesh, material: glowMat, update };
}
