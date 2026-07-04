// 后处理：EffectComposer + RenderPass + UnrealBloomPass + 自定义 film ShaderPass + OutputPass。
// film shader（色差/颗粒/暗角提亮）源码与原文件一字不改。
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export function createPostfx(renderer, scene, camera) {
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));

    const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(innerWidth, innerHeight),
        1.4,
        0.55,
        0.18
    );
    composer.addPass(bloomPass);

    const filmShader = {
        uniforms: {
            tDiffuse: { value: null },
            uTime: { value: 0 },
            uCA: { value: 0.0012 },
            uGrain: { value: 0.04 },
        },
        vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
        fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform float uTime, uCA, uGrain;
        varying vec2 vUv;

        float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }

        void main(){
          vec2 uv = vUv;
          vec2 d = uv - .5;
          float r2 = dot(d,d);

          float caStr = uCA * r2;
          vec4 col;
          col.r = texture2D(tDiffuse, uv + d * caStr).r;
          col.g = texture2D(tDiffuse, uv).g;
          col.b = texture2D(tDiffuse, uv - d * caStr).b;
          col.a = 1.0;

          float grain = (hash(uv * 800.0 + uTime * 100.0) - 0.5) * uGrain;
          col.rgb += grain;

          col.rgb += vec3(0.008, 0.004, 0.012) * (1.0 - smoothstep(0.0, 0.15, length(col.rgb)));

          gl_FragColor = col;
        }
      `
    };
    const filmPass = new ShaderPass(filmShader);
    composer.addPass(filmPass);
    composer.addPass(new OutputPass());

    function setBloom(v) { bloomPass.strength = v; }
    function setBloomRadius(v) { bloomPass.radius = v; }
    function setBloomThreshold(v) { bloomPass.threshold = v; }

    return { composer, bloomPass, filmPass, setBloom, setBloomRadius, setBloomThreshold };
}
