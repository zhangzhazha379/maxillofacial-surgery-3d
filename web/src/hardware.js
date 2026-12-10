// Titanium plates & screws, orthodontic brackets & archwires.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { SEG } from './shaders.js';
import { morphDisp, LOCKED } from './procs.js';

const SEG_BY_NAME = { CR: SEG.CR, LF: SEG.LF, AMO: SEG.AMO, ZR: SEG.ZR, ZL: SEG.ZL, MD: SEG.MD, PR: SEG.PR, PL: SEG.PL, GEN: SEG.GEN, ASO: SEG.ASO };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

function basisMatrix(pos, xAxis, yAxis, scale) {
  _y.copy(yAxis).normalize();
  _x.copy(xAxis).addScaledVector(_y, -xAxis.dot(_y)).normalize();
  _z.crossVectors(_x, _y);
  _m.makeBasis(_x, _y, _z);
  _m.scale(_s.set(scale[0], scale[1], scale[2]));
  _m.setPosition(pos);
  return _m;
}

export class Plates {
  constructor(scene, plates, envMap) {
    this.items = plates.filter((pl) => !LOCKED[pl.proc]).map((pl) => ({
      proc: pl.proc, mesh: pl.mesh === 'mandible' ? 1 : 0,
      holes: pl.holes.map((h) => ({ p: h.p, n: new THREE.Vector3(...h.n), seg: SEG_BY_NAME[h.seg], hole: h.hole !== 0 })),
    }));
    const nb = this.items.reduce((a, it) => a + Math.max(0, it.holes.length - 1), 0);
    const nh = this.items.reduce((a, it) => a + it.holes.filter((h) => h.hole).length, 0);
    const ti = new THREE.MeshStandardMaterial({ color: 0xaab4c0, metalness: 0.9, roughness: 0.3, envMap, envMapIntensity: 1.1 });
    const tiDark = new THREE.MeshStandardMaterial({ color: 0x8a95a3, metalness: 0.95, roughness: 0.38, envMap, envMapIntensity: 1.0 });
    this.bars = new THREE.InstancedMesh(new RoundedBoxGeometry(1, 1, 1, 2, 0.2), ti, Math.max(nb, 1));
    this.rings = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 22), ti, Math.max(nh, 1));
    const head = new THREE.CylinderGeometry(1, 0.85, 1, 18);
    this.screws = new THREE.InstancedMesh(head, tiDark, Math.max(nh, 1));
    for (const im of [this.bars, this.rings, this.screws]) { im.frustumCulled = false; scene.add(im); }
  }
  update(sceneOut) {
    let ib = 0, ih = 0;
    for (const it of this.items) {
      const s = sceneOut.plates[it.proc] || 0;
      const sm = sceneOut.smooth;
      const W = it.holes.map((h, i) => {
        const d = morphDisp(h.p, it.mesh, sceneOut.bumps);
        const seg = sceneOut.seg[h.seg];
        const rest = new THREE.Vector3(h.p[0] + d[0], h.p[1] + d[1], h.p[2] + d[2]);
        const p = rest.clone().applyMatrix4(seg.m);
        const n = h.n.clone().transformDirection(seg.m);
        if (sm && sm.on) {
          // nearest point of the plate lying on the other segment ~ where the cut is
          let best = 1e9, other = -1;
          it.holes.forEach((g) => { if (g.seg !== h.seg) { const dd = Math.hypot(g.p[0] - h.p[0], g.p[1] - h.p[1], g.p[2] - h.p[2]); if (dd < best) { best = dd; other = g.seg; } } });
          if (other >= 0) {
            const a = Math.max(sm.SM[h.seg] || 0, sm.SM[other] || 0);
            const t = Math.min(1, Math.max(0, (best / 2 - 0.6) / (sm.R - 0.6)));
            const f = 0.5 * (1 - t * t * (3 - 2 * t)) * a;
            if (f > 0) { p.lerp(rest.clone().applyMatrix4(sceneOut.seg[other].m), f); n.lerp(h.n.clone().transformDirection(sceneOut.seg[other].m), f).normalize(); }
          }
        }
        return { p, n };
      });
      for (let i = 0; i < W.length; i++) {
        if (!it.holes[i].hole) continue;
        if (s <= 0.001) { this.rings.setMatrixAt(ih, ZERO); this.screws.setMatrixAt(ih, ZERO); ih++; continue; }
        const { p, n } = W[i];
        const along = i < W.length - 1 ? W[i + 1].p.clone().sub(p) : p.clone().sub(W[i - 1].p);
        this.rings.setMatrixAt(ih, basisMatrix(_p.copy(p).addScaledVector(n, 0.62), along, n, [2.25 * s, 0.7, 2.25 * s]));
        this.screws.setMatrixAt(ih, basisMatrix(_p.copy(p).addScaledVector(n, 1.12), along, n, [1.3 * s, 0.7 * s, 1.3 * s]));
        ih++;
      }
      for (let i = 0; i < W.length - 1; i++) {
        if (s <= 0.001) { this.bars.setMatrixAt(ib++, ZERO); continue; }
        const a = W[i], b = W[i + 1];
        const dir = b.p.clone().sub(a.p); const len = dir.length();
        const n = a.n.clone().add(b.n).normalize();
        const mid = a.p.clone().add(b.p).multiplyScalar(0.5).addScaledVector(n, 0.62);
        const L = (len + 0.9) * s;
        _q.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir.clone().normalize());
        this.bars.setMatrixAt(ib++, basisMatrix(mid, dir, n, [L, 0.7, 2.5 * s]));
      }
    }
    this.bars.instanceMatrix.needsUpdate = this.rings.instanceMatrix.needsUpdate = this.screws.instanceMatrix.needsUpdate = true;
  }
  setVisible(v) { this.bars.visible = this.rings.visible = this.screws.visible = v; }
}

const UPPER_ORDER = [17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27];
const LOWER_ORDER = [47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37];

export class Ortho {
  constructor(scene, teethData, envMap) {
    this.teeth = teethData;
    const steel = new THREE.MeshStandardMaterial({ color: 0xc9d1da, metalness: 0.92, roughness: 0.22, envMap, envMapIntensity: 1.2 });
    this.brackets = new THREE.InstancedMesh(new RoundedBoxGeometry(1, 1, 1, 2, 0.25), steel, 28);
    this.slots = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x55606c, metalness: 0.8, roughness: 0.4, envMap }), 28);
    this.brackets.frustumCulled = this.slots.frustumCulled = false;
    scene.add(this.brackets, this.slots);
    this.wireMat = steel;
    this.wires = [null, null];
    this.scene = scene;
    this.fdis = Object.keys(teethData).map(Number);
  }
  update(sceneOut) {
    const o = sceneOut.ortho;
    const pts = { up: [], lo: [] };
    this.fdis.forEach((fdi, i) => {
      const t = this.teeth[fdi], tm = sceneOut.teeth[fdi];
      const s = o.on && tm.vis ? o.bracket * (tm.op > 0.5 ? 1 : 0) : 0;
      if (s <= 0.001) { this.brackets.setMatrixAt(i, ZERO); this.slots.setMatrixAt(i, ZERO); return; }
      const p = new THREE.Vector3(...t.bracket).applyMatrix4(tm.m);
      const n = new THREE.Vector3(...t.bracketN).transformDirection(tm.m);
      const ax = new THREE.Vector3(...t.axis).transformDirection(tm.m);
      const md = new THREE.Vector3().crossVectors(ax, n);
      const w = t.kind >= 6 ? 3.6 : t.kind >= 4 ? 3.0 : t.kind === 3 ? 3.0 : 2.7;
      // bracket: x = mesiodistal, y = facial (thickness), z = occluso-gingival
      const c = p.clone().addScaledVector(n, 0.7 * s);
      _m.makeBasis(md.clone().normalize(), n.clone().normalize(), ax.clone().normalize()).scale(_s.set(w * s, 1.4 * s, 2.8 * s)).setPosition(c);
      this.brackets.setMatrixAt(i, _m);
      const c2 = p.clone().addScaledVector(n, 1.3 * s);
      _m.makeBasis(md.clone().normalize(), n.clone().normalize(), ax.clone().normalize()).scale(_s.set((w + 0.2) * s, 0.5 * s, 0.75 * s)).setPosition(c2);
      this.slots.setMatrixAt(i, _m);
      (t.upper ? pts.up : pts.lo).push([fdi, p.clone().addScaledVector(n, 1.45)]);
    });
    this.brackets.instanceMatrix.needsUpdate = this.slots.instanceMatrix.needsUpdate = true;
    ['up', 'lo'].forEach((k, wi) => {
      if (this.wires[wi]) { this.scene.remove(this.wires[wi]); this.wires[wi].geometry.dispose(); this.wires[wi] = null; }
      if (!o.on || o.wire <= 0.01 || o.bracket < 0.99) return;
      const order = k === 'up' ? UPPER_ORDER : LOWER_ORDER;
      const map = new Map(pts[k]);
      const P = order.filter((f) => map.has(f)).map((f) => map.get(f));
      if (P.length < 4) return;
      const curve = new THREE.CatmullRomCurve3(P, false, 'centripetal');
      // draw wire progressively from the middle outwards
      const g = new THREE.TubeGeometry(curve, 180, 0.36, 6, false);
      const total = g.index.count;
      const keep = Math.floor(total * o.wire / 6) * 6;
      g.setDrawRange(Math.floor((total - keep) / 12) * 6, keep);
      const mesh = new THREE.Mesh(g, this.wireMat);
      this.scene.add(mesh); this.wires[wi] = mesh;
    });
  }
}
