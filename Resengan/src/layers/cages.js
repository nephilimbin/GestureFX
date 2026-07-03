// 第 3 层（包裹）：双层二十面体线框笼子（外 13 + 内 6.5）。
// 旋转速率与原文件一字不改。
import * as THREE from 'three';

export function createCages(scene) {
    const cageGeo = new THREE.IcosahedronGeometry(13, 1);
    const cageMat = new THREE.LineBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0.015,
        blending: THREE.AdditiveBlending, depthWrite: false
    });
    const cageLines = new THREE.LineSegments(new THREE.EdgesGeometry(cageGeo), cageMat);
    scene.add(cageLines);

    const cage2Geo = new THREE.IcosahedronGeometry(6.5, 0);
    const cage2Mat = new THREE.LineBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0.012,
        blending: THREE.AdditiveBlending, depthWrite: false
    });
    const cage2 = new THREE.LineSegments(new THREE.EdgesGeometry(cage2Geo), cage2Mat);
    scene.add(cage2);

    function update(t) {
        cageLines.rotation.y = t * 0.015;
        cageLines.rotation.x = t * 0.009;
        cage2.rotation.y = -t * 0.02;
        cage2.rotation.z = t * 0.012;
    }

    return { update };
}
