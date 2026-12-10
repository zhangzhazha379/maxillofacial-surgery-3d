// Surgical procedures: parameters, staging, rigid segment transforms, deformity presets (morphs).
import * as THREE from 'three';
import { SEG, PROC_INDEX } from './shaders.js';

const D2R = Math.PI / 180;
// Trial build switches (esbuild define in build.mjs). In the full build every value is false.
export const DEMO = __DEMO__;
export const LOCKED = { lf: __LOCK_LF__, bsso: __LOCK_BSSO__, genio: __LOCK_GENIO__, amo: __LOCK_AMO__, aso: __LOCK_ASO__,
  zyg: __LOCK_ZYG__, angle: __LOCK_ANGLE__, cortex: __LOCK_CORTEX__, ortho: __LOCK_ORTHO__ };
export const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
export const stage = (x, a, b) => ease((x - a) / (b - a));
export const lin = (x, a, b) => Math.min(1, Math.max(0, (x - a) / (b - a)));
const bump = (x, a, b) => (x <= a || x >= b ? 0 : Math.sin((Math.PI * (x - a)) / (b - a)));
const f1 = (v) => (Math.abs(v) < 0.05 ? '0' : (Math.round(v * 10) / 10).toString());

// ---------------------------------------------------------------- anatomy (rest space, mm)
export const ANAT = {
  U1: [0, -47.0, 82.5], L1: [0, -46.4, 77.5], hinge: [0, 4.5, -5],
  PTM: [0, -13, 28], G0: [0, -73, 71.5], AMOp: [0, -22, 70], ASOp: [0, -66, 66],
  zygPivot: [60, 4, 6], molarU: [0, -40, 49],
};
export const CUT = {
  lf: { yAt70: -14.0, slope: -0.036, zPTM: 27 },
  amo: { phi1: 36 * D2R, phi2: 48 * D2R, yTopLat: -16.5, yTopMid: -18.8, zPal: 64, wPal: 5, cz: 40 },
  zyg: { yTop: 1, zRoot: 6, P0: [42, 0, 56], n: [0.94, 0, -0.34], yLow: -11 },
  bsso: { yMed: -24, zVert: 44, zBackTop: 6 },
  genio: { yMid: -73, slope: 0.268, zMid: 71.5 },
  aso: { phi1: 28 * D2R, phi2: 41 * D2R, yMid: -67, yCanine: -72.5, cz: 40 },
  angle: { tPeak: 51 },
};

// ---------------------------------------------------------------- procedure definitions
const P = (k, l, u, min, max, step, demo, def = 0) => ({ k, l, u, min, max, step, demo, def });
export const PROC_DEFS = {
  lf: {
    title: '上颌 Le Fort I 型截骨', tag: 'Le Fort I', view: 'obliqueLow',
    desc: '沿梨状孔外侧缘、根尖上方约 5 mm 水平截开上颌骨，离断翼上颌连接，降下折断后按设计三维移动带全部上牙的上颌骨块。',
    toggles: __LOCK_LF__ ? [] : [{ k: 'autorot', l: '单做上颌时，下颌随咬合自动旋转', def: 1 }],
    params: __LOCK_LF__ ? [] : [P('adv', '前移 (+) / 后退 (−)', 'mm', -6, 10, 0.5, 3), P('vert', '上抬 (+) / 下降 (−)', 'mm', -6, 8, 0.5, 2),
      P('shift', '左右平移（+ 患者左侧）', 'mm', -4, 4, 0.5, 0), P('pitch', '殆平面旋转（+ 顺时针）', '°', -6, 6, 0.5, 0),
      P('roll', '偏斜矫正 Cant', '°', -5, 5, 0.5, 0), P('yaw', '中线旋转', '°', -5, 5, 0.5, 0)],
    steps: __LOCK_LF__ ? [] : [
      [0, 1, 2.2, () => '标记截骨线：梨状孔外侧缘 → 颧牙槽嵴 → 上颌结节后方，位于尖牙根尖上方约 5 mm'],
      [1, 2, 1.8, () => '往复锯水平截骨，骨凿离断翼上颌连接、鼻中隔与鼻腔外侧壁'],
      [2, 2.45, 1.4, () => '降下折断（Down-fracture），充分游离上颌骨'],
      [2.45, 3, 1.9, (p) => '上颌骨按设计就位：' + moveText(p, { adv: ['前移', '后退'], vert: ['上抬', '下降'], shift: ['左移', '右移'], pitch: ['顺时针旋转', '逆时针旋转'], roll: ['矫正偏斜', '矫正偏斜'], yaw: ['中线旋转', '中线旋转'] })],
      [3, 4, 1.3, () => '4 块 L 型钛板坚固内固定（梨状孔旁 + 颧牙槽嵴）'],
    ],
  },
  bsso: {
    title: '下颌升支矢状劈开 BSSO', tag: 'BSSO', view: 'rightLow',
    desc: '在升支内侧（下颌小舌上方）、外斜线及第一磨牙远中颊侧截骨，矢状劈开为近心骨段（含髁突）与远心骨段（含全部下牙），远心骨段可前移、后退或旋转。',
    params: __LOCK_BSSO__ ? [] : [P('adv', '前移 (+) / 后退 (−)', 'mm', -10, 10, 0.5, 5), P('vert', '前牙区上 (+) / 下 (−)', 'mm', -5, 5, 0.5, 0),
      P('rot', '旋转（+ 顺时针）', '°', -8, 8, 0.5, 0), P('shift', '中线平移（+ 患者左侧）', 'mm', -5, 5, 0.5, 0), P('yaw', '水平旋转', '°', -5, 5, 0.5, 0)],
    steps: __LOCK_BSSO__ ? [] : [
      [0, 1, 2.4, () => '标记截骨线：升支内侧水平截骨（下颌小舌上方）→ 沿外斜线矢状截骨 → 第一磨牙远中颊侧垂直截骨'],
      [1, 2, 2.0, () => '骨凿矢状劈开：近心骨段（含髁突、喙突）与远心骨段（含牙列及下牙槽神经）分离'],
      [2, 3, 1.9, (p) => '远心骨段按咬合导板就位：' + moveText(p, { adv: ['前移', '后退'], vert: ['前牙区上移', '前牙区下移'], rot: ['顺时针旋转', '逆时针旋转'], shift: ['左移', '右移'], yaw: ['水平旋转', '水平旋转'] })],
      [3, 4, 1.3, () => '双侧钛板固定，髁突保持在关节窝内'],
    ],
  },
  genio: {
    title: '颏成型（截骨颏成形）', tag: '颏成型', view: 'chin',
    desc: '在颏孔和下前牙根尖下方截开颏部骨块，可前移、后退、升降或左右调整，改善下巴后缩、过长过短或偏斜。',
    params: __LOCK_GENIO__ ? [] : [P('adv', '前移 (+) / 后退 (−)', 'mm', -6, 10, 0.5, 5), P('vert', '延长 (−) / 缩短 (+)', 'mm', -6, 6, 0.5, 0),
      P('shift', '左右平移（+ 患者左侧）', 'mm', -5, 5, 0.5, 0), P('rot', '旋转（+ 颏前点上翘）', '°', -12, 12, 1, 0)],
    steps: __LOCK_GENIO__ ? [] : [
      [0, 1, 1.9, () => '标记截骨线：颏孔下方、下前牙根尖下方约 5 mm，两侧延伸至下颌下缘'],
      [1, 2, 1.6, () => '摆动锯水平截骨，保留舌侧肌肉蒂（血供）'],
      [2, 3, 1.7, (p) => '颏部骨块就位：' + moveText(p, { adv: ['前移', '后退'], vert: ['缩短', '延长'], shift: ['左移', '右移'], rot: ['上翘', '下旋'] })],
      [3, 4, 1.1, () => '钛板固定'],
    ],
  },
  amo: {
    title: '上颌前部根尖下截骨', tag: '上颌前部截骨', view: 'oblique',
    desc: '拔除双侧上颌第一前磨牙，经拔牙窝垂直截骨、前牙根尖上方水平截骨并横断腭骨，前牙-骨段整体后退、上抬、内收。',
    params: __LOCK_AMO__ ? [] : [P('setback', '后退量', 'mm', 0, 8, 0.5, 6), P('up', '上抬 (+) / 下降 (−)', 'mm', -2, 5, 0.5, 1.5), P('tilt', '内收倾斜', '°', -5, 15, 1, 6)],
    steps: __LOCK_AMO__ ? [] : [
      [0, 0.45, 1.5, () => '拔除双侧上颌第一前磨牙（14、24）'],
      [0.45, 1, 1.9, () => '标记截骨线：拔牙窝垂直截骨 + 前牙根尖上方水平截骨 + 腭侧横断'],
      [1, 2, 1.9, () => '截骨并去除拔牙间隙处骨块（约 6 mm）'],
      [2, 3, 1.9, (p) => '前牙-骨段就位：' + moveText(p, { setback: ['后退', '前移'], up: ['上抬', '下降'], tilt: ['内收', '外倾'] })],
      [3, 4, 1.1, () => '钛板固定'],
    ],
  },
  aso: {
    title: '下颌前部根尖下截骨', tag: '下颌前部截骨', view: 'obliqueLow2',
    desc: '拔除双侧下颌第一前磨牙，经拔牙窝垂直截骨及下前牙根尖下方水平截骨，下前牙-骨段整体后退、内收。',
    params: __LOCK_ASO__ ? [] : [P('setback', '后退量', 'mm', 0, 8, 0.5, 6), P('vert', '上移 (+) / 下移 (−)', 'mm', -3, 3, 0.5, 0), P('tilt', '内收倾斜', '°', -5, 15, 1, 6)],
    steps: __LOCK_ASO__ ? [] : [
      [0, 0.45, 1.5, () => '拔除双侧下颌第一前磨牙（34、44）'],
      [0.45, 1, 1.9, () => '标记截骨线：拔牙窝垂直截骨 + 下前牙根尖下方水平截骨'],
      [1, 2, 1.9, () => '截骨并去除拔牙间隙处骨块'],
      [2, 3, 1.9, (p) => '下前牙-骨段就位：' + moveText(p, { setback: ['后退', '前移'], vert: ['上移', '下移'], tilt: ['内收', '外倾'] })],
      [3, 4, 1.1, () => '钛板固定'],
    ],
  },
  zyg: {
    title: '颧骨颧弓缩小', tag: '颧骨颧弓', view: 'zyg',
    desc: '颧骨体 L 型截骨并去除骨条、颧弓根部截骨，将颧骨复合体向内、向上推移固定，降低颧突、缩小面中部宽度。',
    params: __LOCK_ZYG__ ? [] : [P('body', '颧骨体内收', 'mm', 0, 7, 0.5, 4), P('arch', '颧弓根内推', 'mm', 0, 5, 0.5, 3), P('up', '上提', 'mm', 0, 4, 0.5, 1), P('strip', '去除骨条宽度', 'mm', 2, 6, 0.5, 4, 4)],
    steps: __LOCK_ZYG__ ? [] : [
      [0, 1, 2.2, () => '标记截骨线：颧骨体 L 型截骨（口内切口）+ 颧弓根部截骨（耳前小切口）'],
      [1, 2, 1.9, (p) => `截骨并去除约 ${f1(p.strip)} mm 骨条，游离颧骨复合体`],
      [2, 3, 1.9, (p) => `颧骨复合体内推 ${f1(p.body)} mm、颧弓根内收 ${f1(p.arch)} mm、上提 ${f1(p.up)} mm`],
      [3, 4, 1.1, () => '钛板 / 螺钉固定，颧突降低、面中部变窄'],
    ],
  },
  angle: {
    title: '下颌角长曲线截骨', tag: '下颌角截骨', view: 'angle',
    desc: '从升支后缘经下颌角至下颌下缘一次性弧形截骨（可延伸至颏部，即“下颌角环切”），去除肥大的下颌角，使下颌线条流畅。',
    params: __LOCK_ANGLE__ ? [] : [P('depth', '下颌角截骨量', 'mm', 0, 15, 0.5, 9), P('start', '起点：下颌角上方', 'mm', 15, 42, 1, 29, 29), P('tail', '下颌下缘截骨量', 'mm', 0, 6, 0.5, 3, 3)],
    toggles: __LOCK_ANGLE__ ? [] : [{ k: 'chin', l: '长曲线延伸至颏部（下颌角环切）' }],
    steps: __LOCK_ANGLE__ ? [] : [
      [0, 1, 2.1, (p) => '设计长曲线截骨线：升支后缘 → 下颌角 → 下颌下缘' + (p.chin ? '，延伸至颏部' : '至第一磨牙下方')],
      [1, 2, 2.0, () => '长柄摆动锯沿设计线一次性截骨'],
      [2, 3, 1.7, (p) => `取出下颌角骨块（最大截骨量约 ${f1(p.depth)} mm）`],
      [3, 4, 1.1, () => '修整骨缘，下颌线条更柔和流畅（无需内固定）'],
    ],
  },
  cortex: {
    title: '下颌外板磨削（劈外板）', tag: '磨外板', view: 'front',
    desc: '磨除或劈除下颌体及下颌角外侧皮质骨板，减小正面观的下面部宽度，常与下颌角截骨联合进行。',
    params: __LOCK_CORTEX__ ? [] : [P('thick', '外板去除厚度', 'mm', 0, 5, 0.5, 3)],
    steps: __LOCK_CORTEX__ ? [] : [
      [0, 1, 1.8, () => '标记外板磨削范围：下颌角至颏孔前方（避开颏神经）'],
      [1, 3, 2.8, (p) => `劈除 / 磨除外侧皮质骨约 ${f1(p.thick)} mm`],
      [3, 4, 1.2, () => '正面观下面部宽度减小，与下颌角截骨衔接平滑'],
    ],
  },
  ortho: {
    title: '正畸（托槽矫治）', tag: '正畸', view: 'teeth',
    desc: '粘接托槽、置入弓丝，逐步排齐整平牙列；拔牙矫正利用拔牙间隙内收前牙，可改善轻中度嘴凸。正颌手术前后也需要正畸配合。',
    params: __LOCK_ORTHO__ ? [] : [P('align', '排齐进度', '%', 0, 100, 1, 100), P('retract', '拔牙内收量', 'mm', 0, 7, 0.5, 5)],
    toggles: __LOCK_ORTHO__ ? [] : [{ k: 'brackets', l: '显示托槽与弓丝', def: 1 }],
    steps: __LOCK_ORTHO__ ? [] : [
      [0, 1, 1.8, () => '粘接托槽、放置初始镍钛弓丝'],
      [1, 3, 3.0, () => '弓丝逐步排齐、整平牙列，改善拥挤与扭转'],
      [3, 4, 2.6, (p) => (p.retract > 0 ? `拔除 4 颗第一前磨牙，关闭间隙、内收前牙约 ${f1(p.retract)} mm` : '精细调整咬合，拆除托槽后佩戴保持器')],
    ],
  },
};

function moveText(p, names) {
  const out = [];
  for (const [k, [pos, neg]] of Object.entries(names)) {
    const v = p[k]; if (!v || Math.abs(v) < 0.05) continue;
    const unit = /pitch|roll|yaw|rot|tilt/.test(k) ? '°' : ' mm';
    out.push(`${v > 0 ? pos : neg} ${f1(Math.abs(v))}${unit}`);
  }
  return out.length ? out.join(' · ') : '（当前设计量为 0，可拖动滑块调整）';
}

export const PROC_COLORS = { lf: '#5f8fff', bsso: '#62c97a', genio: '#ff9a52', amo: '#38c2b0', aso: '#b5d548', zyg: '#9d7dff', angle: '#ff6a55', cortex: '#f0b94a', ortho: '#8fb4ff' };
export const STAGE_LABELS = {
  lf: ['设计', '截骨', '就位', '固定'], bsso: ['设计', '劈开', '就位', '固定'], genio: ['设计', '截骨', '就位', '固定'],
  amo: ['设计', '截骨', '后退', '固定'], aso: ['设计', '截骨', '后退', '固定'], zyg: ['设计', '截骨', '内推', '固定'],
  angle: ['设计', '截骨', '取骨', '完成'], cortex: ['范围', '磨削中', '磨削', '完成'], ortho: ['托槽', '排齐中', '排齐', '内收'],
};

export const GROUPS = [
  { id: 'big', name: '大正颌', sub: '双颌手术', procs: ['lf', 'bsso', 'genio'],
    desc: '上颌 Le Fort I + 下颌矢状劈开（BSSO）± 颏成型，整体移动上下颌骨，矫正地包天、下颌后缩、偏颌、露龈笑等骨性畸形；需术前、术后正畸配合。' },
  { id: 'small', name: '小正颌', sub: '前部根尖下截骨', procs: ['amo', 'aso', 'genio'],
    desc: '拔除 4 颗第一前磨牙，截开上下颌前部牙-骨段整体后退，改善双颌前突（嘴凸）；常联合颏成型改善下巴后缩。' },
  { id: 'contour', name: '磨骨', sub: '面部轮廓', procs: ['zyg', 'angle', 'cortex'],
    desc: '颧骨颧弓缩小、下颌角长曲线截骨与外板磨削，改善面中部宽大、下颌角肥大和下面部宽度。' },
  { id: 'ortho', name: '正畸', sub: '托槽矫治', procs: ['ortho'],
    desc: '托槽 + 弓丝排齐牙列；拔牙矫正可内收前牙。正颌手术通常需要术前去代偿、术后精细调整的正畸配合。' },
];

export function createState() {
  const procs = {};
  for (const [k, d] of Object.entries(PROC_DEFS)) {
    const p = {};
    for (const q of d.params) p[q.k] = q.def;
    for (const t of d.toggles || []) p[t.k] = t.def || 0;
    procs[k] = { on: false, prog: 0, p };
  }
  return { procs, preset: 'normal', preop: zeroPreop(), view: { lines: true, ghost: true, plates: true, tint: true, xray: false, roots: false, smooth: true } };
}

// ---------------------------------------------------------------- deformity presets (vertex morph bumps)
// bump: mesh 0 cranium / 1 mandible / 2 all; box lo/hi with soft edge; rigid move (rot deg about pivot, then trans), weight-blended.
// mirror: the box/pivot/move are given for the patient's LEFT side (x>0) and mirrored to the right.
const BIG = 1e4;
const B = (o) => ({ mesh: 0, lo: [-BIG, -BIG, -BIG], hi: [BIG, BIG, BIG], soft: 4, pivot: [0, 0, 0], mirror: 0, trans: [0, 0, 0], rot: [0, 0, 0], amount: 1, ...o });
const mandBody = (o) => B({ mesh: 1, lo: [-BIG, -BIG, 30], soft: 9, pivot: ANAT.L1, ...o });
const maxLow = (o) => B({ mesh: 0, lo: [-BIG, -BIG, 24], hi: [BIG, -13, BIG], soft: 5, pivot: ANAT.U1, ...o });

// Pre-op bone position controls (mm / degrees). Each named preset is just a set of these values.
export const PREOP_PARAMS = [
  { group: '上颌骨', color: '#5f8fff', items: [
    ['maxAdv', '前突 (+) / 后缩 (−)', 'mm', -6, 6, 0.5],
    ['maxVert', '下垂 (+) / 上缩 (−)', 'mm', -4, 6, 0.5],
    ['maxCant', '殆平面偏斜（+ 右侧低）', '°', -5, 5, 0.5]] },
  { group: '下颌骨', color: '#62c97a', items: [
    ['mandAdv', '前突 (+) / 后缩 (−)', 'mm', -8, 10, 0.5],
    ['mandShift', '颏部偏斜（+ 偏患者左侧）', 'mm', -6, 6, 0.5],
    ['mandYaw', '水平旋转', '°', -5, 5, 0.5],
    ['mandRot', '开合旋转（+ 顺时针 / 长面）', '°', -4, 7, 0.5]] },
  { group: '颏部', color: '#ff9a52', items: [
    ['chinAdv', '前突 (+) / 后缩 (−)', 'mm', -6, 6, 0.5],
    ['chinVert', '过长 (+) / 过短 (−)', 'mm', -4, 5, 0.5]] },
  { group: '牙槽骨', color: '#38c2b0', items: [
    ['protru', '上下前牙及牙槽骨前突', 'mm', 0, 7, 0.5]] },
  { group: '面部轮廓', color: '#9d7dff', items: [
    ['zygW', '颧骨颧弓外扩', 'mm', 0, 5, 0.5],
    ['angleW', '下颌角外扩', 'mm', 0, 5, 0.5]] },
];
export const PREOP_KEYS = PREOP_PARAMS.flatMap((g) => g.items.map((it) => it[0]));
export const zeroPreop = () => Object.fromEntries(PREOP_KEYS.map((k) => [k, 0]));

export function preopBumps(c) {
  const b = [];
  if (c.maxAdv || c.maxVert || c.maxCant) b.push(maxLow({ trans: [0, -c.maxVert, c.maxAdv], rot: [0, 0, c.maxCant] }));
  if (c.mandAdv || c.mandShift || c.mandYaw) b.push(mandBody({ trans: [c.mandShift, 0, c.mandAdv], rot: [0, c.mandYaw, 0] }));
  if (c.chinAdv || c.chinVert) b.push(B({ mesh: 1, lo: [-BIG, -BIG, 55], hi: [BIG, -70, BIG], soft: 6, pivot: ANAT.G0, trans: [0, -c.chinVert, c.chinAdv] }));
  if (c.protru) {
    const r = (c.protru * 7) / 4.5;
    b.push(B({ mesh: 0, lo: [-BIG, -BIG, 64], hi: [BIG, -16, BIG], soft: 4, pivot: ANAT.AMOp, trans: [0, 0, c.protru], rot: [-r, 0, 0] }));
    b.push(B({ mesh: 1, lo: [-BIG, -70, 62], soft: 4, pivot: ANAT.ASOp, trans: [0, 0, c.protru], rot: [r, 0, 0] }));
  }
  if (c.angleW) b.push(B({ mesh: 1, mirror: 1, lo: [20, -BIG, -BIG], hi: [BIG, -30, 22], soft: 10, trans: [c.angleW, -c.angleW / 2, 0] }));
  if (c.zygW) b.push(B({ mesh: 0, mirror: 1, lo: [45, -12, 6], hi: [BIG, 14, 62], soft: 5, trans: [c.zygW, 0, c.zygW / 3] }));
  if (c.mandRot) b.push(B({ mesh: 1, pivot: ANAT.hinge, rot: [c.mandRot, 0, 0] }));
  return b;
}

export const PRESETS = {
  normal: { name: '正常咬合（标准颅骨）', vals: {} },
  c3: { name: '骨性 III 类 · 地包天', group: 'big', vals: { mandAdv: 7, maxAdv: -2.5 },
    plan: { lf: { adv: 2.5 }, bsso: { adv: -7 } }, note: '下颌前突 7 mm + 上颌后缩 2.5 mm，前牙反殆约 6 mm' },
  c2: { name: '骨性 II 类 · 下颌后缩', group: 'big', vals: { mandAdv: -5, chinAdv: -3.5, chinVert: -1.5 },
    plan: { bsso: { adv: 5 }, genio: { adv: 3.5, vert: -1.5 } }, note: '下颌后缩 5 mm、颏部后缩，前牙深覆盖约 8 mm' },
  bimax: { name: '双颌前突 · 嘴凸', group: 'small', vals: { protru: 4.5 },
    plan: { amo: { setback: 4.5, tilt: 7, up: 0 }, aso: { setback: 4.5, tilt: 7, vert: 0 }, genio: { adv: 3 } }, note: '上下前牙及牙槽骨前突约 4.5 mm、唇倾 7°' },
  vme: { name: '上颌垂直过长 · 露龈笑', group: 'big', vals: { maxVert: 4, mandRot: 4.5 },
    plan: { lf: { vert: 4 } }, autorot: true, note: '上颌下垂 4 mm，下颌顺时针旋转（长面）' },
  asym: { name: '偏颌 · 面部不对称', group: 'big', vals: { mandShift: -3.5, mandYaw: 3, maxCant: 2.5 },
    plan: { lf: { roll: -2.5 }, bsso: { shift: 3.5, yaw: -3 }, genio: { shift: 1 } }, note: '颏部右偏 3.5 mm + 上颌殆平面偏斜 2.5°' },
  wide: { name: '宽面方颌 · 颧骨 / 下颌角肥大', group: 'contour', vals: { zygW: 3, angleW: 3 },
    plan: { zyg: { body: 4, arch: 3, up: 1 }, angle: { depth: 9 }, cortex: { thick: 3 } }, note: '颧弓及下颌角各向外扩约 3 mm' },
  custom: { name: '自定义（手动调整）', vals: null },
};

// Correction plan derived from the current pre-op values (used for 自定义).
function autoPlan(c) {
  const plan = {}; let autorot = false;
  const put = (k, key, v) => {
    if (!v || Math.abs(v) < 0.05) return;
    const d = PROC_DEFS[k].params.find((q) => q.k === key);
    plan[k] = plan[k] || {};
    plan[k][key] = d ? Math.min(d.max, Math.max(d.min, Math.round(v * 2) / 2)) : v;
  };
  put('lf', 'adv', -c.maxAdv); put('lf', 'vert', c.maxVert); put('lf', 'roll', -c.maxCant);
  const mandMoves = c.mandAdv || c.mandShift || c.mandYaw;
  put('bsso', 'adv', -c.mandAdv); put('bsso', 'shift', -c.mandShift); put('bsso', 'yaw', -c.mandYaw);
  if (c.mandRot) {
    if (plan.lf && !mandMoves) autorot = true;
    else { put('bsso', 'rot', -c.mandRot); put('bsso', 'vert', c.mandRot * D2R * 82); }
  }
  put('genio', 'adv', -c.chinAdv); put('genio', 'vert', c.chinVert);
  if (c.protru) {
    const r = (c.protru * 7) / 4.5;
    put('amo', 'setback', c.protru); put('amo', 'tilt', r);
    put('aso', 'setback', c.protru); put('aso', 'tilt', r);
  }
  if (c.zygW) { put('zyg', 'body', c.zygW * 1.3); put('zyg', 'arch', c.zygW); put('zyg', 'up', 1); }
  if (c.angleW) { put('angle', 'depth', c.angleW * 3); put('cortex', 'thick', c.angleW); }
  return Object.keys(plan).length ? { plan, autorot } : null;
}

// { plan, autorot } for the current state, or { plan: null, locked } when the trial lacks a needed procedure.
export function getPlan(state) {
  const p = PRESETS[state.preset] || PRESETS.normal;
  const r = state.preset === 'custom' ? autoPlan(state.preop) : p.plan ? { plan: p.plan, autorot: !!p.autorot } : null;
  if (!r) return { plan: null };
  if (DEMO && Object.keys(r.plan).some((k) => LOCKED[k])) return { plan: null, locked: true };
  return r;
}

// ortho alveolar retraction (follows tooth retraction)
function orthoBumps(r) {
  if (r <= 0.01) return [];
  return [B({ mesh: 0, lo: [-BIG, -BIG, 62], hi: [BIG, -18, BIG], soft: 5, pivot: ANAT.AMOp, trans: [0, 0, -r], rot: [r * 1.0, 0, 0] }),
    B({ mesh: 1, lo: [-BIG, -68, 62], soft: 5, pivot: ANAT.ASOp, trans: [0, 0, -r], rot: [-r * 1.0, 0, 0] })];
}

function boxW(q, lo, hi, s) {
  let w = 1;
  for (let i = 0; i < 3; i++) w *= ease((q[i] - (lo[i] - s)) / (2 * s)) * (1 - ease((q[i] - (hi[i] - s)) / (2 * s)));
  return w;
}
function rotXYZ(v, a) {
  let [x, y, z] = v;
  const cx = Math.cos(a[0]), sx = Math.sin(a[0]), cy = Math.cos(a[1]), sy = Math.sin(a[1]), cz = Math.cos(a[2]), sz = Math.sin(a[2]);
  [y, z] = [cx * y - sx * z, sx * y + cx * z];
  [x, z] = [cy * x + sy * z, -sy * x + cy * z];
  [x, y] = [cz * x - sz * y, sz * x + cz * y];
  return [x, y, z];
}
export function morphDisp(p, meshId, bumps) {
  const d = [0, 0, 0];
  for (const b of bumps) {
    if (b.mesh !== 2 && b.mesh !== meshId) continue;
    const sx = b.mirror && p[0] < 0 ? -1 : 1;
    const q = [b.mirror ? Math.abs(p[0]) : p[0], p[1], p[2]];
    const w = boxW(q, b.lo, b.hi, b.soft) * b.amount;
    if (w <= 0) continue;
    const r = rotXYZ([q[0] - b.pivot[0], q[1] - b.pivot[1], q[2] - b.pivot[2]], b.rot.map((a) => a * D2R));
    d[0] += (r[0] + b.pivot[0] + b.trans[0] - q[0]) * w * sx;
    d[1] += (r[1] + b.pivot[1] + b.trans[1] - q[1]) * w;
    d[2] += (r[2] + b.pivot[2] + b.trans[2] - q[2]) * w;
  }
  return d;
}
// rigid approximation of the morph at a point (for teeth)
const _S = new THREE.Matrix4().makeScale(-1, 1, 1);
export function morphRigid(p, meshId, bumps) {
  const M = new THREE.Matrix4();
  for (const b of bumps) {
    if (b.mesh !== 2 && b.mesh !== meshId) continue;
    const left = !b.mirror || p[0] >= 0;
    const q = [b.mirror ? Math.abs(p[0]) : p[0], p[1], p[2]];
    const w = boxW(q, b.lo, b.hi, b.soft) * b.amount;
    if (w <= 0) continue;
    let K = rigid(b.pivot, b.rot.map((a) => a * w), b.trans.map((t) => t * w), 'ZYX');
    if (!left) K = _S.clone().multiply(K).multiply(_S);
    M.premultiply(K);
  }
  return M;
}
export function packBumps(bumps) {
  const arr = new Float32Array(40 * 4);
  bumps.slice(0, 8).forEach((b, k) => {
    const o = k * 20;
    arr.set([...b.lo, b.mesh], o); arr.set([...b.hi, b.soft], o + 4); arr.set([...b.pivot, b.mirror], o + 8);
    arr.set([...b.trans, b.amount], o + 12); arr.set([...b.rot.map((a) => a * D2R), 0], o + 16);
  });
  return arr;
}

// ---------------------------------------------------------------- rigid helpers
const _e = new THREE.Euler();
export function rigid(pivot, rotDeg, trans, order = 'XYZ') {
  _e.set(rotDeg[0] * D2R, rotDeg[1] * D2R, rotDeg[2] * D2R, order);
  const R = new THREE.Matrix4().makeRotationFromEuler(_e);
  const T1 = new THREE.Matrix4().makeTranslation(-pivot[0], -pivot[1], -pivot[2]);
  const T2 = new THREE.Matrix4().makeTranslation(pivot[0] + trans[0], pivot[1] + trans[1], pivot[2] + trans[2]);
  return T2.multiply(R).multiply(T1);
}
const I = () => new THREE.Matrix4();
const tr = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

// ---------------------------------------------------------------- orthodontics tooth offsets
const CROWD = {
  11: { rot: 14, fac: 0.8 }, 21: { rot: -9, fac: -0.6 }, 12: { rot: 18, fac: -2.2 }, 22: { rot: -22, fac: 1.0, ext: 0.5 },
  13: { fac: 2.6, ext: -2.2, rot: 8 }, 23: { fac: 2.2, ext: -1.6, rot: -6 }, 14: { rot: 6 }, 24: { rot: -5 },
  31: { rot: 12, fac: -1.0 }, 41: { rot: -14, fac: 1.2 }, 32: { rot: -16, fac: 1.6 }, 42: { rot: 20, fac: -1.6 },
  33: { fac: 1.2, rot: 6, ext: -0.6 }, 43: { fac: 1.0, rot: -8 }, 34: { fac: -0.6 }, 44: { fac: 0.5 },
};
function toothLocal(t, c, crowdK, retract) {
  // c: CROWD entry; t: tooth landmark data
  const M = new THREE.Matrix4();
  if (c && crowdK > 0) {
    const ax = new THREE.Vector3(...t.axis);
    const cc = new THREE.Vector3(...t.crown);
    const R = new THREE.Matrix4().makeRotationAxis(ax, (c.rot || 0) * crowdK * D2R);
    const T1 = tr(-cc.x, -cc.y, -cc.z), T2 = tr(cc.x, cc.y, cc.z);
    M.multiply(T2).multiply(R).multiply(T1);
    const f = (c.fac || 0) * crowdK, e = (c.ext || 0) * crowdK;
    M.premultiply(tr(t.facial[0] * f - t.axis[0] * e, -t.axis[1] * e, t.facial[2] * f - t.axis[2] * e));
  }
  if (retract > 0 && t.kind <= 3) {
    const k = t.kind === 3 ? 0.42 : t.kind === 2 ? 0.18 : 0.04;
    const sx = t.crown[0] < 0 ? -1 : 1;
    const tip = (t.upper ? 1 : -1) * retract * 1.1;
    M.premultiply(rigid(t.apex, [tip, 0, 0], [sx * retract * k, 0, -retract]));
  }
  return M;
}

// ---------------------------------------------------------------- scene state from procedure state
export function computeScene(state, data) {
  const pr = state.procs;
  const ortho = pr.ortho;
  const orthoOn = ortho.on;
  const retractNow = orthoOn ? ortho.p.retract * stage(ortho.prog, 3.25, 4) : 0;
  const bumps = [...preopBumps(state.preop), ...orthoBumps(retractNow)];
  const def = (p, mesh) => add3(p, morphDisp(p, mesh, bumps));
  const on = (k) => pr[k].on && !LOCKED[k];

  const out = { seg: {}, teeth: {}, bumps, lines: new Float32Array(7 * 4), plates: {}, ortho: {} };
  const setSeg = (id, m, vis = true, op = 1, moved = false, removed = false) => { out.seg[id] = { m, vis, op, moved, removed }; };

  // ---- maxilla
  const lf = pr.lf, lfp = lf.p;
  let LF = I();
  if (on('lf')) {
    const a = stage(lf.prog, 2.45, 3.0);
    LF = rigid(def(ANAT.U1, 0), [lfp.pitch * a, lfp.yaw * a, lfp.roll * a], [lfp.shift * a, lfp.vert * a, lfp.adv * a]);
    const df = bump(lf.prog, 2.0, 2.45);
    if (df > 0) LF.multiply(rigid(def(ANAT.PTM, 0), [13 * df, 0, 0], [0, -1.2 * df, 0]));
    const sep = stage(lf.prog, 1.55, 2.0) * (1 - stage(lf.prog, 2.45, 3.0)) * 0.9;
    if (sep > 0) LF.premultiply(tr(0, -sep, 0));
  }
  const amo = pr.amo, amp = amo.p;
  let AMOm = LF.clone();
  if (on('amo')) {
    const a = stage(amo.prog, 2, 3);
    const sep = bump(amo.prog, 1.55, 2.3) * 0.6;
    AMOm = LF.clone().multiply(rigid(def(ANAT.AMOp, 0), [amp.tilt * a, 0, 0], [0, amp.up * a - sep, -amp.setback * a + sep]));
  }
  const stripOut = (prog, a, b, dir) => {
    const e = stage(prog, a, b);
    return { m: tr(dir[0] * e, dir[1] * e, dir[2] * e), op: 1 - lin(prog, a + (b - a) * 0.45, b), vis: prog < b };
  };
  setSeg(SEG.CR, I());
  setSeg(SEG.LF, LF, on('lf'), 1, on('lf') && lf.prog > 1.5);
  setSeg(SEG.AMO, AMOm, on('amo'), 1, on('amo') && amo.prog > 1.5);
  if (on('amo')) { const s = stripOut(amo.prog, 1.55, 2.0, [0, -14, 10]); setSeg(SEG.AMOS, LF.clone().multiply(s.m), s.vis, s.op, false, amo.prog > 1.55); }
  else setSeg(SEG.AMOS, I(), false);
  // zygoma
  const zy = pr.zyg, zp = zy.p;
  for (const side of [-1, 1]) {
    const id = side < 0 ? SEG.ZR : SEG.ZL, sid = side < 0 ? SEG.ZSR : SEG.ZSL;
    if (__LOCK_ZYG__ || !on('zyg')) { setSeg(id, I(), false); setSeg(sid, I(), false); continue; }
    const a = stage(zy.prog, 2, 3);
    const piv = def([side * ANAT.zygPivot[0], ANAT.zygPivot[1], ANAT.zygPivot[2]], 0);
    const phi = -side * Math.asin(Math.min(0.5, (zp.body * a) / 44)) / D2R;
    const sep = bump(zy.prog, 1.5, 2.3) * 0.8;
    const M = tr(-side * (zp.arch * a - sep), zp.up * a, 0).multiply(rigid(piv, [0, phi, 0], [0, 0, 0]));
    setSeg(id, M, true, 1, zy.prog > 1.5);
    const s = stripOut(zy.prog, 1.5, 2.0, [side * 16, -6, 10]);
    setSeg(sid, s.m, s.vis, s.op, false, zy.prog > 1.5);
  }

  // ---- mandible
  let root = I();
  if (on('lf') && !on('bsso') && pr.lf.p.autorot) {
    // mandibular autorotation around the condylar hinge so the molars follow the maxillary vertical change
    const mu = new THREE.Vector3(...def(ANAT.molarU, 0)), mu2 = mu.clone().applyMatrix4(LF);
    const dz = mu.z - ANAT.hinge[2];
    const th = -(mu2.y - mu.y) / dz / D2R;
    root = rigid(def(ANAT.hinge, 1), [th, 0, 0], [0, 0, 0]);
  }
  const bs = pr.bsso, bp = bs.p;
  let MD = root.clone(), PRm = root.clone(), PLm = root.clone();
  if (!__LOCK_BSSO__ && on('bsso')) {
    const a = stage(bs.prog, 2, 3);
    const sep = bump(bs.prog, 1.2, 2.6);
    MD = root.clone().multiply(rigid(def(ANAT.L1, 1), [bp.rot * a, bp.yaw * a, 0], [bp.shift * a, bp.vert * a - 0.6 * sep, bp.adv * a + 0.7 * sep]));
    PRm = root.clone().multiply(tr(-1.0 * sep, 0, 0));
    PLm = root.clone().multiply(tr(1.0 * sep, 0, 0));
  }
  setSeg(SEG.MD, MD, true, 1, on('bsso') && bs.prog > 1.2 || !root.equals(I()));
  setSeg(SEG.PR, PRm, on('bsso'), 1, false);
  setSeg(SEG.PL, PLm, on('bsso'), 1, false);
  const ge = pr.genio, gp = ge.p;
  if (!__LOCK_GENIO__ && on('genio')) {
    const a = stage(ge.prog, 2, 3), sep = bump(ge.prog, 1.5, 2.4) * 0.8;
    setSeg(SEG.GEN, MD.clone().multiply(rigid(def(ANAT.G0, 1), [-gp.rot * a, 0, 0], [gp.shift * a, gp.vert * a - sep, gp.adv * a + sep * 0.6])), true, 1, ge.prog > 1.5);
  } else setSeg(SEG.GEN, I(), false);
  const as = pr.aso, ap = as.p;
  let ASOm = MD.clone();
  if (!__LOCK_ASO__ && on('aso')) {
    const a = stage(as.prog, 2, 3), sep = bump(as.prog, 1.55, 2.3) * 0.6;
    ASOm = MD.clone().multiply(rigid(def(ANAT.ASOp, 1), [-ap.tilt * a, 0, 0], [0, ap.vert * a + sep, -ap.setback * a + sep]));
    setSeg(SEG.ASO, ASOm, true, 1, as.prog > 1.5);
    const s = stripOut(as.prog, 1.55, 2.0, [0, 12, 12]);
    setSeg(SEG.ASOS, MD.clone().multiply(s.m), s.vis, s.op, false, as.prog > 1.55);
  } else { setSeg(SEG.ASO, I(), false); setSeg(SEG.ASOS, I(), false); }
  const an = pr.angle;
  for (const side of [-1, 1]) {
    const id = side < 0 ? SEG.AR : SEG.AL;
    if (!on('angle')) { setSeg(id, I(), false); continue; }
    const parent = on('bsso') ? (side < 0 ? PRm : PLm) : root;
    const s = stripOut(an.prog, 2.0, 3.0, [side * 20, -24, -8]);
    setSeg(id, parent.clone().multiply(s.m), s.vis, s.op, false, an.prog > 2.0);
  }

  // ---- teeth
  const crowdK = orthoOn ? 1 - (ortho.p.align / 100) * stage(ortho.prog, 1, 3) : 0;
  for (const [fdiS, t] of Object.entries(data.teeth)) {
    const fdi = +fdiS; const kind = fdi % 10;
    const mesh = t.upper ? 0 : 1;
    let seg = t.upper ? SEG.CR : SEG.MD;
    let ext = null;
    if (t.upper) {
      if (on('lf')) seg = SEG.LF;
      if (on('amo') && kind <= 3) seg = SEG.AMO;
      if (on('amo') && kind === 4) ext = amo.prog;
    } else {
      if (on('aso') && kind <= 3) seg = SEG.ASO;
      if (on('aso') && kind === 4) ext = as.prog;
    }
    let extOrtho = null;
    if (orthoOn && ortho.p.retract > 0 && kind === 4) extOrtho = (ortho.prog - 3) / 0.25;   // extraction at 3..3.25
    const segM = out.seg[seg].m;
    const local = toothLocal(t, CROWD[fdi], crowdK, retractNow);
    const morph = morphRigid(t.crown, mesh, bumps);
    const m = segM.clone().multiply(morph).multiply(local);
    let vis = true, op = 1, root = false;
    const extract = (u) => {   // u: 0..1 extraction progress
      const e = ease(u);
      const ax = t.axis; const d = 24 * e;
      m.premultiply(tr(-ax[0] * d, -ax[1] * d, -ax[2] * d));
      op = 1 - lin(u, 0.55, 1); vis = u < 1; root = u > 0.02;
    };
    if (ext !== null) extract(lin(ext, 0, 0.45));
    else if (extOrtho !== null) extract(Math.min(1, Math.max(0, extOrtho)));
    const moved = seg !== SEG.CR && out.seg[seg].moved;
    out.teeth[fdi] = { m, vis, op, root, seg, moved };
  }

  // ---- line uniforms [draw, cut, kerf, on]
  const L = (k, d0, d1, c0, c1, kerf) => {
    const st = pr[k]; const i = PROC_INDEX[k];
    if (!st.on) return;
    if (state.view.smooth && st.prog >= 3.4) return;
    const show = state.view.lines ? 1 : 0;
    const kerfOn = st.prog >= kerf ? 1 : 0;
    out.lines.set([show || kerfOn ? stage(st.prog, d0, d1) : 0, lin(st.prog, c0, c1), kerfOn, show || kerfOn], i * 4);
  };
  L('lf', 0.02, 0.95, 1.0, 1.6, 1.7); L('bsso', 0.02, 0.95, 1.0, 1.6, 1.7); L('genio', 0.02, 0.95, 1.0, 1.55, 1.65);
  L('amo', 0.45, 0.97, 1.0, 1.5, 1.55); L('aso', 0.45, 0.97, 1.0, 1.5, 1.55); L('zyg', 0.02, 0.95, 1.0, 1.45, 1.5);
  L('angle', 0.02, 0.95, 1.0, 1.85, 1.95);

  // ---- plates visibility (scale 0..1)
  for (const k of ['lf', 'bsso', 'genio', 'amo', 'aso', 'zyg']) out.plates[k] = on(k) && state.view.plates ? stage(pr[k].prog, 3.0, 3.6) : 0;
  // ---- ortho
  out.ortho = { on: orthoOn && ortho.p.brackets, bracket: stage(ortho.prog, 0, 0.6), wire: stage(ortho.prog, 0.55, 1.0) };
  out.cortex = !__LOCK_CORTEX__ && on('cortex') ? { on: 1, t: pr.cortex.p.thick * stage(pr.cortex.prog, 1, 3), hi: pr.cortex.prog < 1.05 ? stage(pr.cortex.prog, 0, 0.6) : 0 } : { on: 0, t: 0, hi: 0 };
  // post-op edge smoothing amount per segment (fixation stage)
  const sm = (k) => (state.view.smooth && on(k) ? stage(pr[k].prog, 3.0, 3.8) : 0);
  const SM = new Float32Array(18), GONE = new Float32Array(18);
  const owner = { [SEG.LF]: 'lf', [SEG.AMO]: 'amo', [SEG.AMOS]: 'amo', [SEG.ZR]: 'zyg', [SEG.ZL]: 'zyg', [SEG.ZSR]: 'zyg', [SEG.ZSL]: 'zyg',
    [SEG.MD]: 'bsso', [SEG.PR]: 'bsso', [SEG.PL]: 'bsso', [SEG.GEN]: 'genio', [SEG.ASO]: 'aso', [SEG.ASOS]: 'aso', [SEG.AR]: 'angle', [SEG.AL]: 'angle' };
  for (const [id, k] of Object.entries(owner)) SM[+id] = sm(k);
  for (const [id, sg] of Object.entries(out.seg)) GONE[+id] = sg.removed || !sg.vis ? 1 : 0;
  GONE[SEG.CR] = 0; GONE[SEG.MD] = 0;
  out.smooth = { SM, GONE, on: SM.some((v) => v > 0) ? 1 : 0, R: 7 };
  out.def = def;
  return out;
}

// ---------------------------------------------------------------- uniforms for cut geometry
export function cutUniforms(U, state) {
  const pr = state.procs;
  U.uLF.value.set(pr.lf.on ? 1 : 0, CUT.lf.yAt70, CUT.lf.slope, CUT.lf.zPTM);
  U.uAMO.value.set(pr.amo.on ? 1 : 0, CUT.amo.phi1, CUT.amo.phi2, CUT.amo.yTopLat);
  U.uAMO2.value.set(CUT.amo.yTopMid, CUT.amo.zPal, CUT.amo.wPal, CUT.amo.cz);
  U.uZY.value.set(pr.zyg.on ? 1 : 0, pr.zyg.p.strip, CUT.zyg.yTop, CUT.zyg.zRoot);
  U.uZY2.value.set(...CUT.zyg.P0, CUT.zyg.yLow);
  U.uZYn.value.set(...CUT.zyg.n).normalize();
  U.uBS.value.set(pr.bsso.on ? 1 : 0, CUT.bsso.yMed, CUT.bsso.zVert, CUT.bsso.zBackTop);
  U.uGEN.value.set(pr.genio.on ? 1 : 0, CUT.genio.yMid, CUT.genio.slope, CUT.genio.zMid);
  U.uASO.value.set(pr.aso.on ? 1 : 0, CUT.aso.phi1, CUT.aso.phi2, CUT.aso.yMid);
  U.uASO2.value.set(CUT.aso.yCanine, CUT.aso.cz, 0, 0);
  const a = pr.angle.p;
  const tStart = CUT.angle.tPeak - a.start;
  const tEnd = a.chin ? 140 : 104;
  U.uANG.value.set(pr.angle.on ? 1 : 0, a.depth, tStart, tEnd);
  U.uANG2.value.set(CUT.angle.tPeak, a.chin ? Math.max(a.tail, 0.8) : a.tail, a.chin ? 1 : 0, 0);
}

// ---------------------------------------------------------------- map texture (angle contour SDF + sagittal-split mid-surface)
export function buildMapTexture(L) {
  const C = L.mandible_contour_zy;
  const n = C.length;
  const cum = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(C[i][0] - C[i - 1][0], C[i][1] - C[i - 1][1]));
  const z0 = -25, y0 = -100, res = 0.4, nz = 276, ny = 251;
  const g = L.bsso_mid;
  const gridAt = (z, y) => {
    const fz = Math.min(g.nz - 1.001, Math.max(0, (z - g.z0) / g.step));
    const fy = Math.min(g.ny - 1.001, Math.max(0, (y - g.y0) / g.step));
    const iz = Math.floor(fz), iy = Math.floor(fy), tz = fz - iz, ty = fy - iy;
    const v = (a, b) => g.data[b * g.nz + a];
    return (v(iz, iy) * (1 - tz) + v(iz + 1, iy) * tz) * (1 - ty) + (v(iz, iy + 1) * (1 - tz) + v(iz + 1, iy + 1) * tz) * ty;
  };
  const data = new Uint16Array(nz * ny * 4);
  const H = THREE.DataUtils.toHalfFloat;
  for (let iy = 0; iy < ny; iy++) {
    const y = y0 + (iy + 0.5) * res;
    for (let iz = 0; iz < nz; iz++) {
      const z = z0 + (iz + 0.5) * res;
      let best = 1e9, bsd = 0, bt = 0;
      for (let i = 0; i < n - 1; i++) {
        const ax = C[i][0], ay = C[i][1], dx = C[i + 1][0] - ax, dy = C[i + 1][1] - ay;
        const ll = dx * dx + dy * dy;
        let u = ((z - ax) * dx + (y - ay) * dy) / ll; u = Math.max(0, Math.min(1, u));
        const px = ax + dx * u, py = ay + dy * u;
        const d2 = (z - px) ** 2 + (y - py) ** 2;
        if (d2 < best) {
          best = d2;
          const len = Math.sqrt(ll);
          bsd = ((z - px) * (-dy / len) + (y - py) * (dx / len));
          bt = cum[i] + u * len;
        }
      }
      const sd = Math.sign(bsd) * Math.sqrt(best);
      const o = (iy * nz + iz) * 4;
      data[o] = H(sd); data[o + 1] = H(bt); data[o + 2] = H(gridAt(z, y)); data[o + 3] = H(1);
    }
  }
  const tex = new THREE.DataTexture(data, nz, ny, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return { tex, box: new THREE.Vector4(z0, y0, nz * res, ny * res), contourLen: cum[n - 1] };
}
