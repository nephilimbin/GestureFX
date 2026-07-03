// 第 4 层（最外）：浮游粒子（PNUM=400），缓慢漂移 + 边界回收。
// shader 与运动逻辑与原文件一字不改；update 合并了原 animate 里的 pMat.uTime 更新。
import * as THREE from 'three';

const TAU = Math.PI * 2;

export function createParticles(scene) {
    const PNUM = 400;
    const pPos = new Float32Array(PNUM * 3);
    const pVel = new Float32Array(PNUM * 3);
    const pSizes = new Float32Array(PNUM);
    for (let i = 0; i < PNUM; i++) {
        const th = Math.random() * TAU, ph = Math.acos(2 * Math.random() - 1);
        const r = 1.5 + Math.random() * 10.0;
        pPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
        pPos[i * 3 + 1] = r * Math.sin(ph) * Math.sin(th);
        pPos[i * 3 + 2] = r * Math.cos(ph);
        pVel[i * 3] = (Math.random() - 0.5) * 0.002;
        pVel[i * 3 + 1] = (Math.random() - 0.5) * 0.002;
        pVel[i * 3 + 2] = (Math.random() - 0.5) * 0.002;
        pSizes[i] = 0.02 + Math.random() * 0.06;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos.slice(), 3));
    pGeo.setAttribute('size', new THREE.BufferAttribute(pSizes, 1));

    const pMat = new THREE.ShaderMaterial({
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
        uniforms: {
            uColor: { value: new THREE.Color(0xffaa44) },
            uTime: { value: 0 },
        },
        vertexShader: `
        attribute float size;
        varying float vAlpha;
        uniform float uTime;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position,1.0);
          float d = length(mv.xyz);
          vAlpha = smoothstep(15.0, 2.0, d) * (0.55 + 0.25 * sin(uTime * 0.5 + position.x * 3.0));
          gl_PointSize = size * 600.0 / d; // [临时放大] 便于看见 Particles 开关效果
          gl_Position = projectionMatrix * mv;
        }
      `,
        fragmentShader: `
        uniform vec3 uColor;
        varying float vAlpha;
        void main(){
          float d = length(gl_PointCoord - 0.5);
          if(d > 0.5) discard;
          float a = smoothstep(0.5, 0.0, d);
          gl_FragColor = vec4(uColor, a * vAlpha);
        }
      `
    });
    const particleMesh = new THREE.Points(pGeo, pMat);
    scene.add(particleMesh);

    function update(t) {
        pMat.uniforms.uTime.value = t;
        const buf = pGeo.attributes.position.array;
        for (let i = 0; i < PNUM; i++) {
            const b = i * 3;
            buf[b] += pVel[b];
            buf[b + 1] += pVel[b + 1];
            buf[b + 2] += pVel[b + 2];
            const r2 = buf[b] * buf[b] + buf[b + 1] * buf[b + 1] + buf[b + 2] * buf[b + 2];
            if (r2 > 120) { buf[b] *= 0.92; buf[b + 1] *= 0.92; buf[b + 2] *= 0.92; }
            if (r2 < 0.5) { buf[b] *= 1.15; buf[b + 1] *= 1.15; buf[b + 2] *= 1.15; }
        }
        pGeo.attributes.position.needsUpdate = true;
    }

    return { points: particleMesh, material: pMat, update };
}
