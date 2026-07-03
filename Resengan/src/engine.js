// 渲染引擎：renderer / scene / fog / camera / OrbitControls。
// 数值与原 hopf-fibration.html 一致，仅结构抽出。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export function createEngine() {
    const renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: "high-performance",
        alpha: false
    });
    renderer.setSize(innerWidth, innerHeight);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    document.body.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x010208, 0.004);

    const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 400);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.04;
    controls.autoRotate = false;
    controls.autoRotateSpeed = 0.25;
    controls.minDistance = 0.5;
    controls.maxDistance = 15;
    controls.enablePan = true;

    return { renderer, scene, camera, controls };
}
