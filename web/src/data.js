// Decode the packed skull (gzip + base64) into three.js geometries.
import * as THREE from 'three';
import { gunzipSync } from 'fflate';
import { SKULL_DATA } from './skulldata.js';

function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function loadSkull() {
  const raw = gunzipSync(b64ToBytes(SKULL_DATA));
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const hlen = dv.getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + hlen)));
  const base = 4 + hlen;
  const geoms = {};
  for (const m of header.meshes) {
    const q = new Uint16Array(raw.buffer.slice(raw.byteOffset + base + m.pos[0], raw.byteOffset + base + m.pos[0] + m.pos[1]));
    const pos = new Float32Array(m.nv * 3);
    for (let i = 0; i < m.nv; i++) {
      pos[i * 3] = m.lo[0] + q[i * 3] * m.sc[0];
      pos[i * 3 + 1] = m.lo[1] + q[i * 3 + 1] * m.sc[1];
      pos[i * 3 + 2] = m.lo[2] + q[i * 3 + 2] * m.sc[2];
    }
    const d = new Int32Array(raw.buffer.slice(raw.byteOffset + base + m.idx[0], raw.byteOffset + base + m.idx[0] + m.idx[1]));
    const idx = m.nv > 65535 ? new Uint32Array(d.length) : new Uint16Array(d.length);
    let acc = 0;
    for (let i = 0; i < d.length; i++) { acc += d[i]; idx[i] = acc; }
    const ao = raw.slice(base + m.ao[0], base + m.ao[0] + m.ao[1]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('ao', new THREE.BufferAttribute(ao, 1, true));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    geoms[m.name] = g;
  }
  return { header, geoms };
}

// Build an index subset of `geom` containing faces with any vertex inside the AABB (shares attributes).
export function subsetGeometry(geom, box) {
  const pos = geom.attributes.position.array;
  const idx = geom.index.array;
  const keep = [];
  const inside = (i) => {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    return x >= box[0] && x <= box[3] && y >= box[1] && y <= box[4] && z >= box[2] && z <= box[5];
  };
  for (let f = 0; f < idx.length; f += 3) {
    if (inside(idx[f]) || inside(idx[f + 1]) || inside(idx[f + 2])) keep.push(idx[f], idx[f + 1], idx[f + 2]);
  }
  const g = new THREE.BufferGeometry();
  for (const k of Object.keys(geom.attributes)) g.setAttribute(k, geom.attributes[k]);
  const Arr = idx instanceof Uint32Array ? Uint32Array : Uint16Array;
  g.setIndex(new THREE.BufferAttribute(new Arr(keep), 1));
  g.boundingSphere = geom.boundingSphere;
  return g;
}
