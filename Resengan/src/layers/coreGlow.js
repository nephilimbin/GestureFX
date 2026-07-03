// 第 1 层（中心）：中心光源 —— BackSide 菲涅尔发光球。
// shader 与原文件一字不改；update 合并了原 animate 里的 uTime/scale 更新。
import * as THREE from 'three';

export function createCoreGlow(scene) {
    const glowGeo = new THREE.SphereGeometry(0.6, 32, 32);
    const glowMat = new THREE.ShaderMaterial({
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide,
        uniforms: {
            uColor: { value: new THREE.Color(0xff6622) },
            uTime: { value: 0 },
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
        uniform vec3 uColor; uniform float uTime;
        varying vec3 vNormal; varying vec3 vPos;
        void main(){
          float intensity = pow(0.65 - dot(vNormal, vec3(0,0,1.0)), 2.5);
          float pulse = 0.8 + 0.2 * sin(uTime * 1.5);
          gl_FragColor = vec4(uColor * intensity * pulse * 0.5, intensity * 0.35);
        }
      `
    });
    const glowMesh = new THREE.Mesh(glowGeo, glowMat);
    scene.add(glowMesh);

    function update(t) {
        glowMat.uniforms.uTime.value = t;
        const gs = 0.5 + 0.15 * Math.sin(t * 1.2);
        glowMesh.scale.setScalar(gs);
    }

    return { mesh: glowMesh, material: glowMat, update };
}
