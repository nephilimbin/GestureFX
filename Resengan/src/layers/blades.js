// 第 3 层（外）：四叶螺旋手里剑 —— 4 片弯曲叶片（风扇叶/螺旋叶形），十字排列，绕 Z 轴风扇式旋转。
// 叶片内端 R_INNER 跟随圆环半径（layers[0].radius，圆环内不显示）；外端 = 内端 + BLADE_LEN·length。
// 颜色 = 主色；speed/width/length = bladesConfig（Blades 面板，width/length 改触发 rebuild）。
import * as THREE from 'three';
import { getMainColor } from '../themes.js';
import { bladesConfig, layers } from '../params.js';

const N_BLADES = 4;

// 叶片基础参数（width/length 倍数在 bladesConfig，Blades 面板调）
const BLADE_LEN_BASE = 1.1;            // 叶片径向长度基数（× length）
const W_ROOT_BASE = Math.PI / 18;      // 根部角宽基数（10° × width）
const W_TIP_BASE = Math.PI / 90;       // 尖部角宽基数（2° × width，收尖）
const SWEEP = -Math.PI / 4;            // 叶片弯曲量（负=与旋转反向，被气流推弯、拖后）

// 弯曲叶形（极坐标多边形近似弧线）：前缘角 0→SWEEP，后缘角 −W_ROOT→SWEEP−W_TIP。
function makeBladeGeo(innerR, widthMul, lengthMul) {
    const outerR = innerR + BLADE_LEN_BASE * lengthMul;
    const wRoot = W_ROOT_BASE * widthMul;   // 根部角宽（随 width 放大）
    const wTip = W_TIP_BASE;                // 尖部角宽（固定收尖，不随 width → 叶尖始终尖，不会变平）
    const N = 16;
    const pts = [];
    // 关于中线 aMid=SWEEP·t 对称：前缘 +w/2，后缘 −w/2
    // → width 放大时前后缘同时外扩，叶片弯曲地整体变胖（非平移），叶尖收尖
    for (let i = 0; i <= N; i++) {           // 前缘：内端→外端
        const t = i / N;
        const r = innerR + (outerR - innerR) * t;
        const aMid = SWEEP * t;
        const w = wRoot + (wTip - wRoot) * t;
        pts.push(r * Math.cos(aMid + w / 2), r * Math.sin(aMid + w / 2));
    }
    for (let i = N; i >= 0; i--) {           // 后缘：外端→内端
        const t = i / N;
        const r = innerR + (outerR - innerR) * t;
        const aMid = SWEEP * t;
        const w = wRoot + (wTip - wRoot) * t;
        pts.push(r * Math.cos(aMid - w / 2), r * Math.sin(aMid - w / 2));
    }
    const shape = new THREE.Shape();
    shape.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) shape.lineTo(pts[i], pts[i + 1]);
    shape.closePath();
    return new THREE.ShapeGeometry(shape);
}

export function createBlades(scene) {
    const group = new THREE.Group();
    let bladeGeo = makeBladeGeo(layers[0].radius, bladesConfig.width, bladesConfig.length);
    const mat = new THREE.MeshBasicMaterial({
        color: 0xff6622, transparent: true, opacity: 0.5,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    for (let i = 0; i < N_BLADES; i++) {
        const blade = new THREE.Mesh(bladeGeo, mat);
        blade.rotation.z = (i / N_BLADES) * Math.PI * 2;   // 十字排列（每 90°）
        group.add(blade);
    }
    scene.add(group);

    let lastInner = layers[0].radius;
    let lastWidth = bladesConfig.width;
    let lastLength = bladesConfig.length;

    function update(t) {
        group.rotation.z = t * bladesConfig.speed;          // 风扇旋转（speed 即时）
        const [r, g, b] = getMainColor();
        mat.color.setRGB(r, g, b);                           // 主色
        mat.opacity = bladesConfig.opacity;                  // 亮度/透明度（Blades 面板 Opacity）

        // R_INNER 跟随圆环 radius + width/length 变化时 rebuild 几何（内端始终贴圆环）
        const innerR = layers[0].radius;
        if (innerR !== lastInner || bladesConfig.width !== lastWidth || bladesConfig.length !== lastLength) {
            bladeGeo.dispose();
            bladeGeo = makeBladeGeo(innerR, bladesConfig.width, bladesConfig.length);
            for (const blade of group.children) blade.geometry = bladeGeo;
            lastInner = innerR; lastWidth = bladesConfig.width; lastLength = bladesConfig.length;
        }
    }

    return { group, update };
}
