import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadSkull, subsetGeometry } from './data.js';
import { boneShaders, toothShaders, SEG } from './shaders.js';
import {
  PROC_DEFS, GROUPS, PRESETS, PROC_COLORS, createState, computeScene, cutUniforms, buildMapTexture, packBumps, ease, DEMO, LOCKED, getPlan, zeroPreop,
} from './procs.js';
import { createWatermark, trialInfo } from './demo.js';
import { createRecorder, recordingSupported } from './recorder.js';
import { Plates, Ortho } from './hardware.js';
import { buildUI } from './ui.js';

const $ = (id) => document.getElementById(id);

const VIEWS = {
  front: { dir: [0, 0.06, 1], dist: 600, target: [0, 18, 30] },
  right: { dir: [-1, 0.05, 0.03], dist: 620, target: [0, 18, 8] },
  left: { dir: [1, 0.05, 0.03], dist: 620, target: [0, 18, 8] },
  oblique: { dir: [-0.68, 0.16, 0.72], dist: 610, target: [0, 16, 22] },
  below: { dir: [-0.12, -0.78, 0.62], dist: 460, target: [0, -32, 38] },
  bottom: { dir: [0, -1, 0.1], dist: 470, target: [0, -30, 25] },
  obliqueLow: { dir: [-0.66, -0.3, 0.69], dist: 380, target: [0, -26, 45] },
  obliqueLow2: { dir: [-0.6, -0.36, 0.72], dist: 330, target: [0, -50, 52] },
  rightLow: { dir: [-0.93, -0.24, 0.28], dist: 380, target: [0, -36, 24] },
  chin: { dir: [-0.5, -0.32, 0.8], dist: 300, target: [0, -62, 56] },
  zyg: { dir: [-0.36, 0.2, 0.91], dist: 400, target: [0, -6, 36] },
  angle: { dir: [-0.9, -0.36, 0.26], dist: 360, target: [0, -50, 22] },
  teeth: { dir: [-0.3, -0.02, 0.95], dist: 250, target: [0, -44, 62] },
};

// segment id, mesh, rest-space AABB of faces it may own, owning procedure
const SEGDEF = [
  [SEG.CR, 'cranium', null, null], [SEG.LF, 'cranium', [-58, -75, 15, 58, 2, 105], 'lf'],
  [SEG.AMO, 'cranium', [-40, -75, 50, 40, -6, 105], 'amo'], [SEG.AMOS, 'cranium', [-40, -75, 50, 40, -6, 105], 'amo'],
  [SEG.ZR, 'cranium', [-95, -25, -5, -28, 25, 72], 'zyg'], [SEG.ZL, 'cranium', [28, -25, -5, 95, 25, 72], 'zyg'],
  [SEG.ZSR, 'cranium', [-95, -25, -5, -28, 25, 72], 'zyg'], [SEG.ZSL, 'cranium', [28, -25, -5, 95, 25, 72], 'zyg'],
  [SEG.MD, 'mandible', null, 'bsso'], [SEG.PR, 'mandible', [-75, -105, -30, -8, 25, 62], 'bsso'],
  [SEG.PL, 'mandible', [8, -105, -30, 75, 25, 62], 'bsso'], [SEG.GEN, 'mandible', [-55, -105, 22, 55, -55, 95], 'genio'],
  [SEG.ASO, 'mandible', [-42, -90, 38, 42, -30, 95], 'aso'], [SEG.ASOS, 'mandible', [-42, -90, 38, 42, -30, 95], 'aso'],
  [SEG.AR, 'mandible', [-75, -105, -30, 8, 5, 95], 'angle'], [SEG.AL, 'mandible', [-8, -105, -30, 75, 5, 95], 'angle'],
];
const STRIPS = new Set([SEG.AMOS, SEG.ASOS, SEG.ZSR, SEG.ZSL, SEG.AR, SEG.AL]);

function boot() {
  const canvas = $('c'), vp = $('viewport');
  const fontLink = document.querySelector('link[data-font]'); if (fontLink) fontLink.media = 'all';
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (e) {
    $('loadingText').innerHTML = '<span class="err">此浏览器无法启用 WebGL 2，请使用新版 Chrome / Edge / Safari 打开。</span>';
    vp.querySelector('.spinner').remove();
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.setClearColor(0x000000, 0);
  // ---- trial version: watermark in the 3D frame, badge, light copy deterrents
  const trial = trialInfo();
  const wm = trial ? createWatermark(renderer, trial.lines) : null;
  if (trial) {
    document.body.classList.add('trial');
    const badge = $('trialBadge');
    if (badge) { badge.textContent = trial.lines.join(' · '); badge.hidden = false; }
    const foot = $('trialFoot');
    if (foot) { foot.textContent = trial.contact ? `试用版仅开放部分术式。完整版请联系 ${trial.contact}` : '试用版仅开放部分术式。'; foot.hidden = false; }
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('dragstart', (e) => e.preventDefault());
  }
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 5, 5000);
  scene.add(camera);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.085; controls.minDistance = 110; controls.maxDistance = 1400;
  controls.rotateSpeed = 0.75; controls.zoomSpeed = 0.9;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.add(new THREE.HemisphereLight(0xdfe6ff, 0x26201c, 0.8));
  const camLight = new THREE.DirectionalLight(0xffffff, 1.7); camLight.position.set(-0.5, 0.7, 1); camera.add(camLight);

  // ---------------------------------------------------------------- data
  const { header, geoms } = loadSkull();
  const map = buildMapTexture(header.landmarks);
  const C = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k);
  const lin = (r, g, b) => new THREE.Color().setRGB(r, g, b);
  const U = {
    uLF: { value: new THREE.Vector4() }, uAMO: { value: new THREE.Vector4() }, uAMO2: { value: new THREE.Vector4() },
    uZY: { value: new THREE.Vector4() }, uZY2: { value: new THREE.Vector4() }, uZYn: { value: new THREE.Vector3() },
    uBS: { value: new THREE.Vector4() }, uGEN: { value: new THREE.Vector4() }, uASO: { value: new THREE.Vector4() },
    uASO2: { value: new THREE.Vector4() }, uANG: { value: new THREE.Vector4() }, uANG2: { value: new THREE.Vector4() },
    uMapTex: { value: map.tex }, uMapBox: { value: map.box },
    uMorph: { value: new Float32Array(160) }, uMorphN: { value: 0 }, uCTX: { value: new THREE.Vector4(0, 0, 5, 0) },
    uL0: { value: new THREE.Vector3() }, uL1: { value: new THREE.Vector3() }, uL2: { value: new THREE.Vector3() },
    uC0: { value: lin(1.32, 1.24, 1.12) }, uC1: { value: lin(0.30, 0.36, 0.48) }, uC2: { value: lin(0.42, 0.42, 0.45) },
    uAmbTop: { value: lin(0.24, 0.26, 0.31) }, uAmbBot: { value: lin(0.07, 0.065, 0.06) }, uRim: { value: lin(0.10, 0.14, 0.22) },
    uBone: { value: C('#eadfca') }, uCap: { value: C('#e3b39a') }, uPore: { value: C('#9b4636') },
    uLineCol: { value: C('#ff4d2e', 1.25) }, uKerfCol: { value: C('#2a120d') }, uGrindCol: { value: C('#eab39c') },
    uGhostCol: { value: C('#4fc3ff') }, uXrayCol: { value: C('#8fc4ff') },
    uLine: { value: new Float32Array(28) }, uLinesOn: { value: 1 }, uLineW: { value: 0.6 }, uTime: { value: 0 },
    uXray: { value: 0 }, uCtxHi: { value: 0 },
    uSegM: { value: Array.from({ length: 18 }, () => new THREE.Matrix4()) }, uSegSm: { value: new Float32Array(18) },
    uSegGone: { value: new Float32Array(18) }, uSmoothOn: { value: 0 }, uSmoothR: { value: 7 },
  };

  // ---------------------------------------------------------------- bone segments
  const segs = [];
  for (const [id, meshName, box, proc] of SEGDEF) {
    const base = geoms[meshName];
    const geom = box ? subsetGeometry(base, box) : base;
    const mk = (pass) => {
      const sh = boneShaders(meshName, pass);
      const u = { ...U, uSeg: { value: id }, uSegInv: { value: new THREE.Matrix4() }, uTint: { value: new THREE.Vector4(0, 0, 0, 0) }, uOpacity: { value: 1 } };
      if (pass === 'ghost' && STRIPS.has(id)) u.uGhostCol = { value: C('#ff6a4d') };
      const m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: sh.vertexShader, fragmentShader: sh.fragmentShader, side: pass === 'cap' ? THREE.BackSide : THREE.FrontSide });
      if (pass === 'ghost') { m.transparent = true; m.depthWrite = false; m.blending = THREE.AdditiveBlending; }
      const mesh = new THREE.Mesh(geom, m);
      mesh.matrixAutoUpdate = false; mesh.renderOrder = pass === 'cap' ? 1 : pass === 'ghost' ? 6 : 0;
      mesh.frustumCulled = false;
      scene.add(mesh);
      return mesh;
    };
    segs.push({ id, proc, mesh: meshName, front: mk('front'), cap: mk('cap'), ghost: mk('ghost') });
  }

  // ---------------------------------------------------------------- teeth
  const teeth = [];
  for (const [fdiS, t] of Object.entries(header.teeth)) {
    const fdi = +fdiS, geom = geoms['t' + fdi];
    const clip = t.crownH + 0.5 * (t.length - t.crownH);
    const mk = (pass) => {
      const sh = toothShaders(pass);
      const u = {
        uL0: U.uL0, uL1: U.uL1, uL2: U.uL2, uC0: U.uC0, uC1: U.uC1, uC2: U.uC2, uAmbTop: U.uAmbTop, uAmbBot: U.uAmbBot, uRim: U.uRim,
        uGhostCol: U.uGhostCol, uXrayCol: U.uXrayCol, uXray: U.uXray,
        uEnamel: { value: C('#f3eee2') }, uRootCol: { value: C('#e6d2a6') },
        uRoot: { value: new THREE.Vector4(t.tip[0], t.tip[1], t.tip[2], clip) }, uAxis: { value: new THREE.Vector3(...t.axis) },
        uShowRoot: { value: 0 }, uCrownH: { value: t.crownH }, uTint: { value: new THREE.Vector4() }, uOpacity: { value: 1 },
      };
      const m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: sh.vertexShader, fragmentShader: sh.fragmentShader });
      if (pass === 'ghost') { m.transparent = true; m.depthWrite = false; m.blending = THREE.AdditiveBlending; }
      const mesh = new THREE.Mesh(geom, m);
      mesh.matrixAutoUpdate = false; mesh.renderOrder = pass === 'ghost' ? 6 : 0; mesh.frustumCulled = false;
      scene.add(mesh);
      return mesh;
    };
    teeth.push({ fdi, t, front: mk('front'), ghost: mk('ghost') });
  }
  const plates = new Plates(scene, header.plates, env);
  const ortho = new Ortho(scene, header.teeth, env);

  // ---------------------------------------------------------------- state
  const state = createState();
  state.view.spin = false;
  const view = state.view;
  let dirty = true;
  const invalidate = () => { dirty = true; };

  const TINT_A = 0.3;
  function applyScene() {
    cutUniforms(U, state);
    const S = computeScene(state, header);
    U.uMorph.value.set(packBumps(S.bumps)); U.uMorphN.value = Math.min(S.bumps.length, 8);
    U.uCTX.value.set(S.cortex.on, S.cortex.t, Math.max(state.procs.cortex.p.thick, 0.5), 0);
    U.uCtxHi.value = S.cortex.hi;
    U.uLine.value.set(S.lines);
    U.uXray.value = view.xray ? 1 : 0;
    for (const [id, sg] of Object.entries(S.seg)) U.uSegM.value[+id].copy(sg.m);
    U.uSegSm.value.set(S.smooth.SM); U.uSegGone.value.set(S.smooth.GONE);
    U.uSmoothOn.value = S.smooth.on && !view.xray ? 1 : 0; U.uSmoothR.value = S.smooth.R;
    const xray = view.xray;
    for (const sg of segs) {
      const s = S.seg[sg.id];
      const st = sg.proc ? state.procs[sg.proc] : null;
      const vis = s.vis && s.op > 0.002;
      for (const m of [sg.front, sg.cap]) {
        m.visible = vis && !(m === sg.cap && xray);
        m.matrix.copy(s.m); m.matrixWorldNeedsUpdate = true;
        const mat = m.material;
        mat.uniforms.uOpacity.value = s.op;
        const fade = s.op < 0.999;
        if (m === sg.front) {
          const tr = xray || fade;
          if (mat.transparent !== tr) { mat.transparent = tr; mat.needsUpdate = true; }
          mat.blending = xray ? THREE.AdditiveBlending : THREE.NormalBlending;
          mat.depthWrite = !xray;
        } else if (mat.transparent !== fade) { mat.transparent = fade; mat.needsUpdate = true; }
      }
      sg.cap.material.uniforms.uSegInv.value.copy(s.m).invert();
      // tint
      let tint = [0, 0, 0, 0];
      if (st && st.on) {
        if (STRIPS.has(sg.id) && st.prog >= 0.45) tint = [...new THREE.Color('#ff4a32').toArray(), 0.5];
        else if (view.tint && st.prog >= 1 && sg.id !== SEG.PR && sg.id !== SEG.PL && !(sg.id === SEG.MD && !state.procs.bsso.on)) tint = [...new THREE.Color(PROC_COLORS[sg.proc]).toArray(), TINT_A];
      }
      if (S.smooth.SM[sg.id] > 0 && !STRIPS.has(sg.id)) tint[3] *= 1 - 0.75 * S.smooth.SM[sg.id];
      sg.front.material.uniforms.uTint.value.set(...tint);
      sg.cap.material.uniforms.uTint.value.set(...tint);
      const showGhost = view.ghost && !xray && st && st.on && ((s.moved && !isIdentity(s.m)) || s.removed);
      sg.ghost.visible = !!showGhost;
      sg.ghost.material.uniforms.uOpacity.value = s.removed ? 1.2 : 1;
    }
    for (const th of teeth) {
      const s = S.teeth[th.fdi];
      th.front.visible = s.vis;
      th.front.matrix.copy(s.m); th.front.matrixWorldNeedsUpdate = true;
      const u = th.front.material.uniforms;
      u.uShowRoot.value = s.root || xray ? 1 : 0;
      u.uOpacity.value = s.op;
      const fade = s.op < 0.999;
      if (th.front.material.transparent !== fade) { th.front.material.transparent = fade; th.front.material.needsUpdate = true; }
      let tint = [0, 0, 0, 0];
      const segProc = { [SEG.LF]: 'lf', [SEG.AMO]: 'amo', [SEG.ASO]: 'aso', [SEG.MD]: state.procs.bsso.on ? 'bsso' : null }[s.seg];
      if (view.tint && segProc && state.procs[segProc].on && state.procs[segProc].prog >= 1) tint = [...new THREE.Color(PROC_COLORS[segProc]).toArray(), 0.16];
      u.uTint.value.set(...tint);
      th.ghost.visible = view.ghost && !xray && s.moved && !isIdentity(s.m) && s.vis;
      th.ghost.material.uniforms.uShowRoot.value = 0;
    }
    plates.setVisible(!xray);
    plates.update(S);
    ortho.update(S);
    dirty = true;
  }
  const _I = new THREE.Matrix4();
  function isIdentity(m) { const a = m.elements, b = _I.elements; for (let i = 0; i < 16; i++) if (Math.abs(a[i] - b[i]) > 1e-3) return false; return true; }

  // ---------------------------------------------------------------- camera views
  let camTween = null;
  const sph = new THREE.Spherical();
  function viewPose(name) {
    const v = VIEWS[name]; const target = new THREE.Vector3(...v.target);
    const dist = v.dist * fitScale();
    return { target, pos: target.clone().add(new THREE.Vector3(...v.dir).normalize().multiplyScalar(dist)) };
  }
  function fitScale() { const a = camera.aspect; return a < 0.8 ? 1.35 : a < 1.1 ? 1.12 : 1; }
  function goView(name, dur = 1.0) {
    const p = viewPose(name);
    const s0 = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    const s1 = new THREE.Spherical().setFromVector3(p.pos.clone().sub(p.target));
    let dth = s1.theta - s0.theta; while (dth > Math.PI) dth -= 2 * Math.PI; while (dth < -Math.PI) dth += 2 * Math.PI;
    camTween = { t: 0, dur, s0, s1, dth, t0: controls.target.clone(), t1: p.target };
    ui.setActiveView(VIEWS[name] && ['front', 'right', 'left', 'oblique', 'below', 'bottom'].includes(name) ? name : '');
  }
  function stepCam(dt) {
    if (!camTween) return;
    camTween.t = Math.min(1, camTween.t + dt / camTween.dur);
    const e = ease(camTween.t);
    const { s0, s1, dth } = camTween;
    sph.set(s0.radius + (s1.radius - s0.radius) * e, s0.phi + (s1.phi - s0.phi) * e, s0.theta + dth * e);
    controls.target.lerpVectors(camTween.t0, camTween.t1, e);
    camera.position.setFromSpherical(sph).add(controls.target);
    camera.lookAt(controls.target);
    if (camTween.t >= 1) camTween = null;
    dirty = true;
  }

  // ---------------------------------------------------------------- demo player
  const player = { queue: [], cur: null, paused: false, wait: 0 };
  const cap = { box: $('caption'), tag: $('capTag'), step: $('capStep'), text: $('capText'), fill: $('capFill'), pause: $('capPause') };
  function startItem(it) {
    const st = state.procs[it.proc];
    st.on = true; st.prog = it.from ?? 0;
    player.cur = { ...it, i: PROC_DEFS[it.proc].steps.findIndex((s) => s[1] > st.prog + 1e-6), el: 0 };
    if (player.cur.i < 0) player.cur.i = 0;
    if (it.view !== false) goView(PROC_DEFS[it.proc].view, 1.1);
    cap.box.hidden = false;
  }
  function play(items) {
    player.queue = items.slice(); player.paused = false; cap.pause.textContent = '暂停';
    if (!player.queue.length) return;
    startItem(player.queue.shift());
    applyScene(); ui.sync();
  }
  function stopPlayer(finish = true) {
    if (player.cur && finish) state.procs[player.cur.proc].prog = Math.max(state.procs[player.cur.proc].prog, player.cur.to ?? 4);
    if (finish) for (const it of player.queue) { const st = state.procs[it.proc]; st.on = true; st.prog = it.to ?? 4; }
    player.queue = []; player.cur = null; cap.box.hidden = true;
    applyScene(); ui.sync();
  }
  function stepPlayer(dt) {
    const c = player.cur; if (!c || player.paused) return;
    if (player.wait > 0) { player.wait -= dt; return; }
    const d = PROC_DEFS[c.proc], st = state.procs[c.proc];
    const steps = d.steps;
    const [a, b, dur, txt] = steps[c.i];
    const end = Math.min(b, c.to ?? 4);
    c.el += dt;
    const u = Math.min(1, c.el / (dur * ((end - a) / (b - a))));
    st.prog = a + (end - a) * u;
    cap.tag.textContent = d.title;
    cap.step.textContent = `${c.i + 1} / ${steps.length}`;
    cap.text.textContent = txt(st.p);
    const total = steps.reduce((s, x) => s + x[2], 0), done = steps.slice(0, c.i).reduce((s, x) => s + x[2], 0) + u * dur;
    cap.fill.style.width = `${Math.min(100, (done / total) * 100)}%`;
    if (u >= 1) {
      c.i++; c.el = 0;
      if (c.i >= steps.length || st.prog >= (c.to ?? 4) - 1e-6) {
        if (player.queue.length) { startItem(player.queue.shift()); player.wait = 0.5; }
        else { player.cur = null; setTimeout(() => { if (!player.cur) cap.box.hidden = true; }, 2600); }
      }
    }
    applyScene();
    uiTick();
  }
  let uiT = 0;
  function uiTick() { const now = performance.now(); if (now - uiT > 120) { uiT = now; ui.sync(); } }

  // ---------------------------------------------------------------- app API for the UI
  const ensureDemoValues = (k) => {
    const st = state.procs[k], d = PROC_DEFS[k];
    if (d.params.every((q) => Math.abs(st.p[q.k] - q.def) < 1e-6 || q.k === 'strip' || q.k === 'start' || q.k === 'tail')) {
      for (const q of d.params) st.p[q.k] = q.demo;
    }
  };
  const app = {
    state,
    viewFlag: (k) => !!view[k],
    onParam(k, key, v) {
      if (LOCKED[k]) return;
      const st = state.procs[k];
      if (player.cur && player.cur.proc === k) stopPlayer(true);
      st.p[key] = v;
      const isToggle = (PROC_DEFS[k].toggles || []).some((t) => t.k === key);
      if (!isToggle || k === 'angle') { if (!st.on) st.on = true; if (st.prog < 3) st.prog = 4; }
      applyScene(); ui.sync();
    },
    onToggle(k, on) {
      if (LOCKED[k]) return;
      if (player.cur && player.cur.proc === k) stopPlayer(false);
      const st = state.procs[k]; st.on = on; st.prog = on ? 1 : 0;
      applyScene(); ui.sync();
    },
    onPlay(k) { if (LOCKED[k]) return; stopPlayer(false); ensureDemoValues(k); state.procs[k].prog = 0; play([{ proc: k }]); },
    onStage(k, n) {
      if (LOCKED[k]) return;
      if (player.cur) stopPlayer(false);
      const st = state.procs[k];
      if (n >= 3) ensureDemoValues(k);
      const from = st.on ? Math.min(st.prog, n) : 0;
      if (n <= st.prog && st.on) { st.prog = n; applyScene(); ui.sync(); return; }
      st.on = true; st.prog = from;
      play([{ proc: k, from, to: n }]);
    },
    onResetProc(k) {
      if (player.cur && player.cur.proc === k) stopPlayer(false);
      const st = state.procs[k], d = PROC_DEFS[k];
      for (const q of d.params) st.p[q.k] = q.def;
      st.on = false; st.prog = 0;
      applyScene(); ui.sync();
    },
    onGroupPlay(gid) {
      stopPlayer(false);
      const g0 = GROUPS.find((x) => x.id === gid);
      const g = { ...g0, procs: g0.procs.filter((k) => !LOCKED[k]) };
      for (const [k, st] of Object.entries(state.procs)) if (!g.procs.includes(k)) { st.on = false; st.prog = 0; }
      for (const k of g.procs) { ensureDemoValues(k); state.procs[k].on = false; state.procs[k].prog = 0; }
      if (gid === 'big') { state.procs.lf.p.adv = 3; state.procs.lf.p.vert = 2; if (!LOCKED.bsso) state.procs.bsso.p.adv = 5; }
      play(g.procs.map((k) => ({ proc: k })));
    },
    onGroupReset(gid) {
      stopPlayer(false);
      for (const k of GROUPS.find((x) => x.id === gid).procs) app.onResetProc(k);
    },
    onPreset(id) {
      stopPlayer(false);
      state.preset = id;
      const p = PRESETS[id];
      if (p.vals) state.preop = { ...zeroPreop(), ...p.vals };
      if (id === 'custom') { $('presetNote').hidden = true; applyScene(); ui.sync(); return; }
      for (const k of Object.keys(state.procs)) app.onResetProc(k);
      const note = $('presetNote');
      if (p.note) { note.innerHTML = `<b>${p.name}</b>：${p.note}。` + (getPlan(state).locked ? '该方案的手术演示仅在完整版提供。' : '点击「一键矫正演示」查看手术方案。'); note.hidden = false; }
      else note.hidden = true;
      if (p.group && ui.tab !== 'preop') ui.setTab(p.group);
      goView(id === 'wide' ? 'front' : 'right', 1.0);
      applyScene(); ui.sync();
    },
    onPreop(key, v) {
      state.preop[key] = v;
      state.preset = 'custom';
      $('presetNote').hidden = true;
      applyScene(); ui.sync();
    },
    onPlan() {
      const r = getPlan(state); if (!r.plan) return;
      stopPlayer(false);
      for (const [k, st] of Object.entries(state.procs)) { st.on = false; st.prog = 0; for (const q of PROC_DEFS[k].params) st.p[q.k] = q.def; }
      for (const [k, vals] of Object.entries(r.plan)) Object.assign(state.procs[k].p, vals);
      if (r.autorot) state.procs.lf.p.autorot = 1;
      $('presetNote').hidden = true;
      play(Object.keys(r.plan).map((k) => ({ proc: k })));
    },
    onView(name) { goView(name, 0.9); },
    onViewToggle(k, v) {
      view[k] = v;
      if (k === 'spin') controls.autoRotate = v;
      applyScene(); ui.sync();
    },
    onCaption(cmd) {
      if (cmd === 'pause') { player.paused = !player.paused; cap.pause.textContent = player.paused ? '继续' : '暂停'; }
      else if (cmd === 'skip' && player.cur) { const c = player.cur; const s = PROC_DEFS[c.proc].steps[c.i]; c.el = s[2] * 10; }
      else if (cmd === 'stop') stopPlayer(true);
    },
  };
  const ui = buildUI(app);
  controls.autoRotateSpeed = 1.2;

  // ---------------------------------------------------------------- resize, scale bar, loop
  let recorder = null;
  function resize() {
    if (recorder && recorder.active) return;
    const r = vp.getBoundingClientRect();
    renderer.setSize(r.width, r.height, false);
    camera.aspect = r.width / Math.max(1, r.height); camera.updateProjectionMatrix();
    dirty = true;
  }
  new ResizeObserver(resize).observe(vp);
  resize();
  const scaleLine = $('scaleLine'), scaleText = $('scalebar').querySelector('span');
  function updateScale() {
    const d = camera.position.distanceTo(controls.target);
    const h = vp.clientHeight;
    const pxPerMm = h / (2 * d * Math.tan((camera.fov * Math.PI) / 360));
    let mm = 10; if (pxPerMm * mm < 28) mm = 20; if (pxPerMm * mm < 28) mm = 50; if (pxPerMm * mm > 140) mm = 5;
    scaleLine.style.width = `${(pxPerMm * mm).toFixed(1)}px`; scaleText.textContent = `${mm} mm`;
  }
  const _v = new THREE.Vector3();
  function updateLights() {
    const q = camera.quaternion;
    U.uL0.value.copy(_v.set(-0.45, 0.6, 0.66).normalize().applyQuaternion(q));
    U.uL1.value.copy(_v.set(0.7, 0.0, 0.5).normalize().applyQuaternion(q));
    U.uL2.value.copy(_v.set(0.15, 0.85, -0.5).normalize().applyQuaternion(q));
  }
  // ---------------------------------------------------------------- recording
  const recUI = { bar: $('recBar'), fmt: $('recFmt'), auto: $('recAuto'), manual: $('recManual'), ind: $('recInd'), time: $('recTime'), stop: $('recStop'), toast: $('toast') };
  let recAuto = null;   // { seenPlay, tail }
  const toast = (msg, ms = 4200) => { recUI.toast.textContent = msg; recUI.toast.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { recUI.toast.hidden = true; }, ms); };
  if (!recordingSupported()) { recUI.bar.hidden = true; }
  else {
    recorder = createRecorder({
      glCanvas: canvas, brand: trial ? '颌面手术 3D 演示 · 试用版' : '颌面手术 3D 演示',
      getCaption: () => (cap.box.hidden ? null : { tag: cap.tag.textContent, step: cap.step.textContent, text: cap.text.textContent }),
    });
    const startRec = (auto) => {
      const ok = recorder.start(recUI.fmt.value, (w, h) => {
        renderer.setPixelRatio(1); renderer.setSize(w, h, false);
        camera.aspect = w / h; camera.updateProjectionMatrix();
        canvas.style.objectFit = 'contain'; dirty = true;
      });
      if (!ok) return;
      recUI.bar.hidden = true; recUI.ind.hidden = false;
      if (auto) { recAuto = { seenPlay: false, tail: 0 }; setTimeout(() => app.onGroupPlay(ui.tab), 600); }
      else { const v = ui.activeView || 'oblique'; goView(v, 0.6); }
    };
    const stopRec = async () => {
      if (!recorder.active) return;
      recAuto = null;
      recUI.ind.hidden = true; recUI.bar.hidden = false;
      const res = await recorder.stop();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      canvas.style.objectFit = '';
      resize();
      if (res) toast(res.how === 'saved' ? `已保存视频：${res.name}（${(res.size / 1048576).toFixed(1)} MB）` : res.how === 'declined' ? '已取消保存视频' : '这里无法保存视频，请用本地 HTML 文件录制', 7000);
    };
    recUI.auto.addEventListener('click', () => startRec(true));
    recUI.manual.addEventListener('click', () => startRec(false));
    recUI.stop.addEventListener('click', stopRec);
    recorder.stopRec = stopRec;
  }
  controls.addEventListener('change', () => { dirty = true; });
  canvas.addEventListener('pointerdown', () => { camTween = null; });

  // initial state: bimax osteotomy lines visible
  for (const k of ['lf', 'bsso', 'genio'].filter((x) => !LOCKED[x])) { state.procs[k].on = true; state.procs[k].prog = 1; }
  const p0 = viewPose('oblique'); controls.target.copy(p0.target); camera.position.copy(p0.pos); camera.lookAt(p0.target);
  ui.setActiveView('oblique');
  applyScene(); ui.sync();

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    stepCam(dt);
    stepPlayer(dt);
    if (controls.update()) dirty = true;
    const animLines = Object.entries(state.procs).some(([k, s]) => s.on && s.prog < 1.05 && view.lines) || U.uCtxHi.value > 0;
    if (animLines) { U.uTime.value = now / 1000; dirty = true; }
    const recording = recorder && recorder.active;
    if (recording) {
      dirty = true;
      const t = Math.floor(recorder.elapsed);
      recUI.time.textContent = `REC ${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
      if (recAuto) {
        if (player.cur) recAuto.seenPlay = true;
        else if (recAuto.seenPlay && !player.queue.length) { recAuto.tail += dt; if (recAuto.tail > 1.8) recorder.stopRec(); }
      }
    }
    if (dirty) {
      updateLights(); updateScale();
      renderer.render(scene, camera);
      if (wm) wm.render();
      if (recording) recorder.drawFrame();
      dirty = false;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  $('loading').hidden = true;
  if (!DEMO) window.__skull = { state, applyScene, U, segs, camera, controls, renderer, goView, app, recorder, scene, wmRender: () => wm && wm.render() };
}

const start = () => setTimeout(() => {
  try { boot(); } catch (e) {
    console.error(e);
    const t = document.getElementById('loadingText');
    if (t) t.innerHTML = `<span class="err">加载失败：${String(e.message || e)}</span>`;
  }
}, 30);
if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', start); else start();
