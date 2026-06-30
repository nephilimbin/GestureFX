// 可撕裂网格渲染模块（Tearable Cloth Mesh - PIXI 版）
//
// 提供布料贴图的「可撕裂渲染」：把物理网格渲染成一张可裂开的图片，
// 撕裂约束后，断裂处的格子从渲染里移除，露出透明裂缝。
//
// 依赖：PIXI v4 全局（PIXI.mesh.Mesh）。加载顺序：pixi.js → tearable.js → main.js
// 暴露：window.Tearable
//
// ── 现状：Ctrl+左键切割撕裂 ──
// 撕裂触发在 main.js Point.update：按住 Ctrl + 左键且 dist < opts.cutDist 时清空该点约束（切割式）。
// 物理拉断（Constraint.resolve 的 tearDist）仍保持移除，仅保留鼠标切割。
// 本模块 rebuild 每帧用 edgeIntact 检查约束，断裂格子自动露透明裂缝，无需改本文件。
//
// ── 彻底移除本渲染模块（换回 PIXI.mesh.Plane）的步骤 ──
// 1. 删本文件 + index.html 里的 <script src="tearable.js">
// 2. main.js loadTexture：mesh = Tearable.createMesh(...) 换回 new PIXI.mesh.Plane(texture, pointsX, pointsY)
// 3. main.js Cloth.update：删 Tearable.rebuild(this, mesh) 调用
// （物理撕裂触发原在 main.js 的 Constraint，现已移除——见《可撕裂网格实现说明.md》）

(function () {
  window.Tearable = {
    // 创建可撕裂 Mesh（替代 PIXI.mesh.Plane）。
    // 每个格子（4 邻点）= 2 个三角形；indices 每帧由 rebuild() 重建。
    // :param texture: PIXI.Texture（已加载）
    // :param cols: 横向点数 pointsX
    // :param rows: 纵向点数 pointsY
    // :param mirror: 是否水平镜像贴图（摄像头自拍镜像用）
    // :param uvRect: {u0,u1,v0,v1} 只取贴图该 uv 区域（布料显示全屏背景对应部分）
    // :return: PIXI.mesh.Mesh（drawMode=TRIANGLES）；vertices 由主循环每帧写入物理点坐标
    createMesh(texture, cols, rows, mirror, uvRect) {
      const nVerts = cols * rows;
      const vertices = new Float32Array(nVerts * 2);
      const uvs = new Float32Array(nVerts * 2);
      const u0 = uvRect ? uvRect.u0 : 0;
      const u1 = uvRect ? uvRect.u1 : 1;
      const v0 = uvRect ? uvRect.v0 : 0;
      const v1 = uvRect ? uvRect.v1 : 1;
      for (let yy = 0; yy < rows; yy++) {
        for (let xx = 0; xx < cols; xx++) {
          const idx = (xx + yy * cols) * 2;
          let u = u0 + (u1 - u0) * (xx / (cols - 1)); // uvRect：只取贴图对应区域
          if (mirror) u = 1 - u; // mirror 时水平翻转
          uvs[idx] = u;
          uvs[idx + 1] = v0 + (v1 - v0) * (yy / (rows - 1));
        }
      }
      const indices = new Uint16Array(nVerts * 6); // 预留，每帧重建实际内容
      const mesh = new PIXI.mesh.Mesh(texture, vertices, uvs, indices, PIXI.mesh.Mesh.DRAW_MODES.TRIANGLES);
      mesh.multiplyUvs(); // uploadUvTransform=false，uvs 需预乘 texture matrix
      mesh.dirty++;
      // 预留 indices 重建缓冲（每格子 6 index）
      mesh._tearBuf = new Uint16Array((cols - 1) * (rows - 1) * 6);
      return mesh;
    },

    // 每帧重建 indices：只画 4 边约束完好的格子，断裂的格子露透明裂缝。
    // :param cloth: Cloth 实例（需有 points[], clothX, clothY）
    // :param mesh: 由 createMesh 创建的 Mesh
    rebuild(cloth, mesh) {
      if (!mesh) return;
      const points = cloth.points;
      const cols = cloth.clothX + 1;
      const buf = mesh._tearBuf;
      let n = 0;
      for (let gy = 0; gy < cloth.clothY; gy++) {
        for (let gx = 0; gx < cloth.clothX; gx++) {
          const TL = gx + gy * cols;
          const TR = TL + 1;
          const BL = TL + cols;
          const BR = BL + 1;
          // 4 边约束都在才画该格子的 2 个三角形
          if (this.edgeIntact(points, TR, TL) && this.edgeIntact(points, BL, TL) &&
              this.edgeIntact(points, BR, TR) && this.edgeIntact(points, BR, BL)) {
            buf[n++] = TL; buf[n++] = TR; buf[n++] = BL;
            buf[n++] = TR; buf[n++] = BR; buf[n++] = BL;
          }
        }
      }
      mesh.indices = buf.subarray(0, n); // draw count = n（必须用实际长度的 subarray）
      mesh.indexDirty++; // 触发 indices 重传（见 PIXI v4 MeshRenderer）
    },

    // 点 host 到 neighbor 的约束是否还存在。
    // 约束存于后创建点 host 的 constraints（p2 = neighbor）。
    edgeIntact(points, hostIdx, neighborIdx) {
      const neighbor = points[neighborIdx];
      return points[hostIdx].constraints.some((c) => c.p2 === neighbor);
    },
  };
})();
