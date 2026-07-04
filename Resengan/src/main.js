// 装配入口：创建引擎/后处理 → 4 个可视层（中心→外）→ 主题 → UI → 主循环。
// 仅做组装与每帧驱动，所有视觉逻辑在各模块内。
import * as THREE from 'three';
import { createEngine } from './engine.js';
import { createPostfx } from './postfx.js';
import { createThemeApplier } from './themes.js';
import { createCoreGlow } from './layers/coreGlow.js';
import { createFibers } from './layers/fibers.js';
import { createCages } from './layers/cages.js';
import { createParticles } from './layers/particles.js';
import { createBlades } from './layers/blades.js';
import { setupUI, createFpsTracker } from './ui.js';

// 引擎与后处理
const { renderer, scene, camera, controls } = createEngine();
const { composer, filmPass, setBloom, setBloomRadius, setBloomThreshold } = createPostfx(renderer, scene, camera);

// 可视层（从中心光源向外）
const coreGlow = createCoreGlow(scene);
const fibers = createFibers(scene);
// const cages = createCages(scene); // [临时隐藏] 双层笼子，确认后恢复
const particles = createParticles(scene);
const blades = createBlades(scene);

// 主题（注入 scene + 粒子材质 + 中心光源材质）
const { setTheme } = createThemeApplier({
    scene,
    particleMat: particles.material,
    glowMat: coreGlow.material,
});

// UI 控件
setupUI({
    setTheme,
    setBloom,
    setBloomRadius,
    setBloomThreshold,
    setParticlesVisible: (on) => { particles.points.visible = on; },
    rebuildFibers: fibers.rebuild,
});

// 相机初始位姿（原值）
camera.position.set(4.5, 1.0, 3.0);
controls.update();

const fps = createFpsTracker();
const clock = new THREE.Clock();

function animate() {
    requestAnimationFrame(animate);
    const t = clock.getElapsedTime();
    const dt = clock.getDelta();

    fibers.update(t);
    // particles.update(t); // [临时隐藏] 浮游粒子
    coreGlow.update(t);
    blades.update(t);
    // cages.update(t); // [临时隐藏] 双层笼子

    filmPass.uniforms.uTime.value = t;

    controls.update();
    composer.render();

    fps.tick();
}

window.addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    composer.setSize(innerWidth, innerHeight);
});

animate();
