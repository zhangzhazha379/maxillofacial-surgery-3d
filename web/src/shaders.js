// GLSL for bone segments (front / cut-cap / ghost passes) and teeth.
// All cutting is evaluated per fragment in REST space (mm): x = patient left, y = up, z = anterior.

export const SEG = {
  CR: 0, LF: 1, AMO: 2, AMOS: 3, ZR: 4, ZL: 5, ZSR: 6, ZSL: 7,
  MD: 10, PR: 11, PL: 12, GEN: 13, ASO: 14, ASOS: 15, AR: 16, AL: 17,
};
export const PROC_INDEX = { lf: 0, amo: 1, zyg: 2, bsso: 3, genio: 4, aso: 5, angle: 6 };

const SEG_DEFINES = Object.entries(SEG).map(([k, v]) => `#define SEG_${k} ${v}`).join('\n');

const NOISE = /* glsl */`
float hash13(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 p){
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = hash13(i), b = hash13(i + vec3(1,0,0)), c = hash13(i + vec3(0,1,0)), d = hash13(i + vec3(1,1,0));
  float e = hash13(i + vec3(0,0,1)), g = hash13(i + vec3(1,0,1)), h = hash13(i + vec3(0,1,1)), k = hash13(i + vec3(1,1,1));
  return mix(mix(mix(a, b, f.x), mix(c, d, f.x), f.y), mix(mix(e, g, f.x), mix(h, k, f.x), f.y), f.z);
}`;

// Per-procedure cutting code. In the trial build (node build.mjs --demo) locked procedures are
// replaced by '' at compile time, so their geometry never ships in the trial file.
const G_ZYG = `
  // zygoma complex (bilateral)
  if (uZY.x > 0.5 && ax > 34.0 && p.z > uZY.w) {
    vec3 q = vec3(ax, p.y, p.z);
    float xMed = mix(57.0, 44.0, smoothstep(30.0, 40.0, q.z));
    float yTop = mix(14.0, uZY.z, smoothstep(34.0, 40.0, q.z));
    if (q.x > xMed && q.y < yTop && q.y > uZY2.w) {
      float d = dot(q - uZY2.xyz, uZYn);
      if (d > 0.0) {
        if (d < uZY.y) return p.x < 0.0 ? SEG_ZSR : SEG_ZSL;
        return p.x < 0.0 ? SEG_ZR : SEG_ZL;
      }
    }
  }
`;
const G_GEN = `
  if (uGEN.x > 0.5 && p.z > 30.0 && p.y < uGEN.y + (p.z - uGEN.w) * uGEN.z) return SEG_GEN;
`;
const G_ASO = `
  if (uASO.x > 0.5 && ax < 32.0 && p.z > 44.0) {
    float yc = mix(uASO.w, uASO2.x, smoothstep(5.0, 13.0, ax));
    if (p.y > yc) {
      float phi = atan(ax, max(p.z - uASO2.y, 0.001));
      if (phi < uASO.y) return SEG_ASO;
      if (phi < uASO.z) return SEG_ASOS;
    }
  }
`;
const G_BSSO = `
  if (uBS.x > 0.5 && ax > 14.0) {
    vec3 q = vec3(ax, p.y, p.z);
    float dv = dot(q - vec3(38.0, 0.0, uBS.z), vec3(-0.300, 0.0, 0.954));
    if (dv < 0.0) {
      int prox = p.x < 0.0 ? SEG_PR : SEG_PL;
      if (q.x > m.b) return prox;                                   // buccal cortex
      if (q.y > uBS.y) return prox;                                 // above medial horizontal cut
      if (q.z < uBS.w + (uBS.y - q.y) * 0.35) return prox;          // posterior border / angle
    }
  }
`;
const G_CTX = `
#ifdef MESH_MANDIBLE
  if (uCTX.x < 0.5) return 0.0;
  float s = p.x < 0.0 ? -1.0 : 1.0;
  float lat = clamp((n.x * s - 0.2) / 0.5, 0.0, 1.0);
  float yTop = mix(-24.0, -50.0, smoothstep(10.0, 30.0, p.z));
  return smoothstep(-8.0, 3.0, p.z) * (1.0 - smoothstep(40.0, 54.0, p.z)) * (1.0 - smoothstep(yTop - 5.0, yTop, p.y)) * lat;
#else
  return 0.0;
#endif
`;

// ---------------------------------------------------------------- segmentation
const SEGMENT = /* glsl */`
${SEG_DEFINES}
uniform vec4 uLF;    // on, y at z=70, slope dy/dz, zPTM
uniform vec4 uAMO;   // on, phi1, phi2, yTop lateral
uniform vec4 uAMO2;  // yTop midline, zPal, wPal, arch centre z
uniform vec4 uZY;    // on, strip width, yTop (body), zRoot
uniform vec4 uZY2;   // anterior plane point (mirrored frame) xyz, yLow
uniform vec3 uZYn;   // anterior plane normal (mirrored frame)
uniform vec4 uBS;    // on, yMed, zVert, zBackTop
uniform vec4 uGEN;   // on, y at midline, slope, z at midline
uniform vec4 uASO;   // on, phi1, phi2, y at midline
uniform vec4 uASO2;  // y at canine, arch centre z
uniform vec4 uANG;   // on, depth, tStart, tEnd
uniform vec4 uANG2;  // tPeak, tail depth, chin mode, 0
uniform sampler2D uMapTex;  // R angle signed distance (+ inside), G contour t, B sagittal-split mid |x|
uniform vec4 uMapBox;       // z0, y0, zSize, ySize

vec3 mapSample(vec3 p){
  vec2 uv = (p.zy - uMapBox.xy) / uMapBox.zw;
  return textureLod(uMapTex, clamp(uv, 0.0, 1.0), 0.0).rgb;
}
float angDepth(float t){
  float d;
  if (t < uANG2.x) d = uANG.y * smoothstep(uANG.z, uANG2.x - 3.0, t);
  else d = mix(uANG.y, uANG2.y, smoothstep(uANG2.x, uANG2.x + 30.0, t));
  if (uANG2.z < 0.5) d *= 1.0 - smoothstep(uANG.w - 16.0, uANG.w, t);
  return d;
}

int segCranium(vec3 p){
  float ax = abs(p.x);
${__LOCK_ZYG__ ? '' : G_ZYG}  // anterior maxillary segment
  if (uAMO.x > 0.5 && ax < 34.0) {
    float yTop = mix(uAMO2.x, uAMO.w, smoothstep(9.0, 15.0, ax));
    if (p.y < yTop && p.z > uAMO2.y - uAMO2.z - 1.0) {
      float phi = atan(ax, max(p.z - uAMO2.w, 0.001));
      if (phi < uAMO.y && p.z > uAMO2.y) return SEG_AMO;
      if (phi < uAMO.z) return SEG_AMOS;
    }
  }
  // Le Fort I
  if (uLF.x > 0.5 && p.z > uLF.w && ax < 52.0 && p.y < uLF.y + (p.z - 70.0) * uLF.z) return SEG_LF;
  return SEG_CR;
}

int segMandible(vec3 p){
  vec3 m = mapSample(p);
  float ax = abs(p.x);
  if (uANG.x > 0.5 && uANG.y > 0.05) {
    float t = m.g;
    if (t > uANG.z && (t < uANG.w || uANG2.z > 0.5) && m.r < angDepth(t)) return p.x < 0.0 ? SEG_AR : SEG_AL;
  }
${__LOCK_GENIO__ ? '' : G_GEN}${__LOCK_ASO__ ? '' : G_ASO}${__LOCK_BSSO__ ? '' : G_BSSO}  return SEG_MD;
}

int segOf(vec3 p){
#ifdef MESH_MANDIBLE
  return segMandible(p);
#else
  return segCranium(p);
#endif
}

int procOfSeg(int s){
  if (s == SEG_LF) return 0;
  if (s == SEG_AMO || s == SEG_AMOS) return 1;
  if (s >= SEG_ZR && s <= SEG_ZSL) return 2;
  if (s == SEG_PR || s == SEG_PL) return 3;
  if (s == SEG_GEN) return 4;
  if (s == SEG_ASO || s == SEG_ASOS) return 5;
  if (s == SEG_AR || s == SEG_AL) return 6;
  return -1;
}
`;

// ---------------------------------------------------------------- vertex (bone)
const MORPH = /* glsl */`
uniform vec4 uMorph[40];
uniform int uMorphN;
uniform vec4 uCTX;   // on, thickness, max thickness, 0

vec3 rotXYZ(vec3 v, vec3 a){
  float cx = cos(a.x), sx = sin(a.x), cy = cos(a.y), sy = sin(a.y), cz = cos(a.z), sz = sin(a.z);
  v = vec3(v.x, cx * v.y - sx * v.z, sx * v.y + cx * v.z);
  v = vec3(cy * v.x + sy * v.z, v.y, -sy * v.x + cy * v.z);
  v = vec3(cz * v.x - sz * v.y, sz * v.x + cz * v.y, v.z);
  return v;
}
float boxW(vec3 q, vec3 lo, vec3 hi, float s){
  vec3 a = smoothstep(lo - s, lo + s, q) * (1.0 - smoothstep(hi - s, hi + s, q));
  return a.x * a.y * a.z;
}
vec3 morphDisp(vec3 p){
  vec3 d = vec3(0.0);
  for (int k = 0; k < 8; k++) {
    if (k >= uMorphN) break;
    vec4 A = uMorph[k * 5], B = uMorph[k * 5 + 1], C = uMorph[k * 5 + 2], T = uMorph[k * 5 + 3], R = uMorph[k * 5 + 4];
    if (abs(A.w - MESH_ID) > 0.1 && A.w < 1.5) continue;
    vec3 q = p; float sx = 1.0;
    if (C.w > 0.5) { sx = p.x < 0.0 ? -1.0 : 1.0; q.x = abs(p.x); }
    float w = boxW(q, A.xyz, B.xyz, B.w) * T.w;
    if (w <= 0.0) continue;
    vec3 dd = (rotXYZ(q - C.xyz, R.xyz) + C.xyz + T.xyz - q) * w;
    dd.x *= sx;
    d += dd;
  }
  return d;
}
float cortexMask(vec3 p, vec3 n){
${__LOCK_CORTEX__ ? '  return 0.0;' : G_CTX}
}
vec3 cortexDisp(vec3 p, vec3 n){
#ifdef MESH_MANDIBLE
  if (uCTX.x < 0.5 || uCTX.y <= 0.0) return vec3(0.0);
  float s = p.x < 0.0 ? -1.0 : 1.0;
  return vec3(-s * uCTX.y * cortexMask(p, n), 0.0, 0.0);
#else
  return vec3(0.0);
#endif
}
`;

const BONE_VERT = /* glsl */`
attribute float ao;
${MORPH}
varying vec3 vRest;
varying vec3 vWorld;
varying vec3 vN;
varying float vAO;
varying float vGrind;
varying vec3 vMorphD;
varying float vCtx;
// Post-op edge smoothing: near a cut, a vertex blends its own segment transform with the neighbouring
// segment's, so both sides meet in one continuous, contoured surface (no step, gap or visible cut face).
uniform mat4 uSegM[18];
uniform float uSegSm[18];
uniform float uSegGone[18];
uniform float uSmoothOn;
uniform float uSmoothR;
uniform int uSeg;
const vec3 SDIR[6] = vec3[6](vec3(1.0, 0.0, 0.0), vec3(-1.0, 0.0, 0.0), vec3(0.0, 1.0, 0.0), vec3(0.0, -1.0, 0.0), vec3(0.0, 0.0, 1.0), vec3(0.0, 0.0, -1.0));
void main(){
  vec3 p = position;
  vCtx = cortexMask(position, normal);
  vec3 n = normal;
  vec3 d = vec3(0.0);
  vGrind = 0.0;
  if (uMorphN > 0 || uCTX.y > 0.0) {
    vec3 c0 = cortexDisp(p, normal);
    d = morphDisp(p) + c0;
    float e = 0.6;
    vec3 dx = morphDisp(p + vec3(e, 0.0, 0.0)) + cortexDisp(p + vec3(e, 0.0, 0.0), normal) - d;
    vec3 dy = morphDisp(p + vec3(0.0, e, 0.0)) + cortexDisp(p + vec3(0.0, e, 0.0), normal) - d;
    vec3 dz = morphDisp(p + vec3(0.0, 0.0, e)) + cortexDisp(p + vec3(0.0, 0.0, e), normal) - d;
    mat3 J = mat3(vec3(1.0, 0.0, 0.0) + dx / e, vec3(0.0, 1.0, 0.0) + dy / e, vec3(0.0, 0.0, 1.0) + dz / e);
    n = normalize(transpose(inverse(J)) * normal);
    vGrind = length(c0) / max(uCTX.z, 0.5);
  }
  vRest = p;
  vMorphD = d;
  vec4 w = modelMatrix * vec4(p + d, 1.0);
  vec3 nw = mat3(modelMatrix) * n;
#ifndef PASS_GHOST
  // Only pairs of segments that are BOTH present and whose procedure is in the fixation stage are blended;
  // removed pieces (strips, resected angle) and segments still moving keep the plain per-draw transform.
  if (uSmoothOn > 0.5 && uSegGone[uSeg] < 0.5) {
    int s0 = segOf(p);
    if (uSegGone[s0] < 0.5) {
      float best = 1e9; int nb = -1;
      for (int i = 0; i < 6; i++) {
        for (int k = 1; k <= 4; k++) {
          float r = float(k) * 1.8;
          if (r >= best) break;
          int s1 = segOf(p + SDIR[i] * r);
          if (s1 != s0) { if (uSegGone[s1] < 0.5) { best = r; nb = s1; } break; }
        }
      }
      if (nb >= 0) {
        float a = min(max(uSegSm[s0], uSegSm[nb]), uSegGone[nb] < 0.5 ? 1.0 : 0.0);
        if (a > 0.001) {
          float f = 0.5 * (1.0 - smoothstep(0.6, uSmoothR, best)) * a;
          mat4 M0 = uSegM[s0], M1 = uSegM[nb];
          vec4 v = vec4(p + d, 1.0);
          w = mix(M0 * v, M1 * v, f);
          nw = mix(mat3(M0) * n, mat3(M1) * n, f);
        }
      }
    }
  }
#endif
  vWorld = w.xyz;
  vN = normalize(nw);
  vAO = ao;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

// ---------------------------------------------------------------- lighting
const LIGHT = /* glsl */`
uniform vec3 uL0; uniform vec3 uL1; uniform vec3 uL2;
uniform vec3 uC0; uniform vec3 uC1; uniform vec3 uC2;
uniform vec3 uAmbTop; uniform vec3 uAmbBot; uniform vec3 uRim;
vec3 lightOne(vec3 alb, vec3 N, vec3 V, vec3 L, vec3 C, float spec, float shin){
  float ndl = dot(N, L);
  float wrap = max((ndl + 0.3) / 1.3, 0.0);
  vec3 H = normalize(L + V);
  return alb * C * wrap + C * spec * pow(max(dot(N, H), 0.0), shin) * step(0.0, ndl);
}
vec3 shade(vec3 alb, vec3 N, vec3 V, float ao, float spec, float shin){
  float a = mix(0.28, 1.0, pow(clamp(ao, 0.0, 1.0), 1.6));
  vec3 c = alb * mix(uAmbBot, uAmbTop, N.y * 0.5 + 0.5) * a;
  c += lightOne(alb, N, V, uL0, uC0, spec, shin) * mix(0.55, 1.0, a);
  c += lightOne(alb, N, V, uL1, uC1, spec * 0.5, shin) * a;
  c += lightOne(alb, N, V, uL2, uC2, spec * 0.5, shin) * a;
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  c += uRim * rim * a;
  return c;
}
`;

const BONE_FRAG = /* glsl */`
${SEGMENT}
${NOISE}
${LIGHT}
uniform int uSeg;
uniform mat4 uSegInv;
uniform vec4 uTint;
uniform float uOpacity;
uniform vec3 uBone; uniform vec3 uCap; uniform vec3 uPore; uniform vec3 uLineCol; uniform vec3 uKerfCol;
uniform vec3 uGrindCol; uniform vec3 uGhostCol; uniform vec3 uXrayCol;
uniform vec4 uLine[7];
uniform float uLinesOn;
uniform float uLineW;
uniform float uTime;
uniform float uXray;
uniform float uCtxHi;
varying vec3 vRest;
varying vec3 vWorld;
varying vec3 vN;
varying float vAO;
varying float vGrind;
varying vec3 vMorphD;
varying float vCtx;

vec3 boneAlbedo(vec3 p){
  float n = vnoise(p * 0.11) * 0.55 + vnoise(p * 0.47) * 0.3 + vnoise(p * 2.3) * 0.15;
  return uBone * (0.9 + 0.17 * n);
}
vec3 cutAlbedo(vec3 p){
  float n = vnoise(p * 1.25) * 0.6 + vnoise(p * 3.3 + 7.0) * 0.4;
  float pores = smoothstep(0.56, 0.8, n);
  return mix(uCap, uPore, pores * 0.85);
}
float sweepU(int pr, vec3 p){
  if (pr == 0) return clamp((76.0 - p.z) / 50.0, 0.0, 1.0);
  if (pr == 1) return clamp((p.y + 38.0) / 22.0, 0.0, 1.0);
  if (pr == 2) return clamp((62.0 - p.z) / 58.0, 0.0, 1.0);
  if (pr == 3) return clamp(0.5 * (-p.y - 18.0) / 50.0 + 0.5 * p.z / 50.0, 0.0, 1.0);
  if (pr == 4) return clamp(abs(p.x) / 32.0, 0.0, 1.0);
  if (pr == 5) return clamp((-50.0 - p.y) / 24.0, 0.0, 1.0);
  float t = mapSample(p).g;
  return clamp((t - uANG.z) / max(uANG.w - uANG.z, 1.0), 0.0, 1.0);
}
// x: on, y: mode (1 planned, 2 cutting, 3 kerf), w: sweep coordinate
vec4 lineInfo(vec3 p, int s0){
  float w = uLineW;
  int pr = -1;
  for (int i = 0; i < 6; i++) {
    vec3 o = vec3(0.0);
    if (i == 0) o.x = w; else if (i == 1) o.x = -w; else if (i == 2) o.y = w;
    else if (i == 3) o.y = -w; else if (i == 4) o.z = w; else o.z = -w;
    int s1 = segOf(p + o);
    if (s1 != s0) { int q = procOfSeg(max(s0, s1)); if (q >= 0) { pr = q; break; } }
  }
  if (pr < 0) return vec4(0.0);
  vec4 L = uLine[pr];
  if (L.w < 0.5) return vec4(0.0);
  float u = sweepU(pr, p);
  if (u > L.x) return vec4(0.0);
  float mode = L.z > 0.5 ? 3.0 : (u < L.y ? 2.0 : 1.0);
  return vec4(1.0, mode, 0.0, u);
}

void main(){
  int s = segOf(vRest);
  if (s != uSeg) discard;
#if defined(PASS_GHOST)
  vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vWorld);
  float f = 1.0 - abs(dot(N, V));
  float rim = smoothstep(0.5, 0.93, f);
  gl_FragColor = vec4(uGhostCol * (0.022 + 0.75 * rim) * uOpacity, 1.0);
#elif defined(PASS_CAP)
  if (uXray > 0.5) discard;
  vec3 dirW = normalize(cameraPosition - vWorld);
  vec3 dirR = normalize(mat3(uSegInv) * dirW);
  vec3 qa = vRest; vec3 qb = vRest; bool found = false;
  for (int i = 1; i <= 44; i++) {
    vec3 q = vRest + dirR * (float(i) * 0.9);
    if (segOf(q) != uSeg) { qb = q; qa = vRest + dirR * (float(i - 1) * 0.9); found = true; break; }
  }
  vec3 col;
  if (found) {
    for (int j = 0; j < 6; j++) { vec3 m = 0.5 * (qa + qb); if (segOf(m) == uSeg) qa = m; else qb = m; }
    vec3 qc = 0.5 * (qa + qb);
    vec3 qw = vWorld + transpose(mat3(uSegInv)) * (qc - vRest);
    vec3 N = normalize(cross(dFdx(qw), dFdy(qw)));
    if (dot(N, dirW) < 0.0) N = -N;
    vec3 alb = cutAlbedo(qc);
    alb = mix(alb, uTint.rgb, uTint.a * 0.35);
    col = shade(alb, N, dirW, 0.9, 0.05, 20.0) + alb * (0.16 + 0.34 * max(dot(N, dirW), 0.0));
  } else {
    col = uCap * 0.18;
  }
  gl_FragColor = vec4(col, uOpacity);
#else
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vWorld);
  vec3 col;
  if (uXray > 0.5) {
    float f = pow(1.0 - abs(dot(N, V)), 2.4);
    col = uXrayCol * (0.025 + 0.75 * f) + uTint.rgb * uTint.a * 0.08;
  } else {
    vec3 base = boneAlbedo(vRest);
    base = mix(base, uTint.rgb, uTint.a);
    base = mix(base, uGrindCol, clamp(vGrind, 0.0, 1.0) * 0.8);
    if (uCtxHi > 0.0) {
      float hatch = step(0.5, fract((vRest.y + vRest.z) * 0.35 - uTime * 0.4));
      base = mix(base, uLineCol, vCtx * uCtxHi * mix(0.25, 0.6, hatch));
    }
    col = shade(base, N, V, vAO, 0.16, 36.0);
  }
  if (uLinesOn > 0.5) {
    vec4 li = lineInfo(vRest, s);
    if (li.x > 0.5) {
      if (li.y < 1.5) {
        float dash = step(0.42, fract(li.w * 16.0 - uTime * 0.5));
        col = mix(col, uLineCol, mix(0.35, 1.0, dash));
      } else if (li.y < 2.5) {
        col = uLineCol * 1.15;
      } else {
        col = mix(col, uKerfCol, 0.9);
      }
    }
  }
  gl_FragColor = vec4(col, uOpacity);
#endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// ---------------------------------------------------------------- teeth
const TOOTH_VERT = /* glsl */`
attribute float ao;
varying vec3 vRest; varying vec3 vWorld; varying vec3 vN; varying float vAO;
void main(){
  vRest = position;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vAO = ao;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
const TOOTH_FRAG = /* glsl */`
${NOISE}
${LIGHT}
uniform vec4 uRoot;      // tip xyz, clip length along axis
uniform vec3 uAxis;
uniform float uShowRoot;
uniform vec3 uEnamel; uniform vec3 uRootCol; uniform vec3 uGhostCol; uniform vec3 uXrayCol;
uniform vec4 uTint;
uniform float uOpacity;
uniform float uXray;
uniform float uCrownH;
varying vec3 vRest; varying vec3 vWorld; varying vec3 vN; varying float vAO;
void main(){
  float t = dot(vRest - uRoot.xyz, uAxis);
  if (uShowRoot < 0.5 && t > uRoot.w) discard;
  vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vWorld);
#ifdef PASS_GHOST
  float f = 1.0 - abs(dot(N, V));
  float rim = smoothstep(0.5, 0.93, f);
  gl_FragColor = vec4(uGhostCol * (0.02 + 0.55 * rim) * uOpacity, 1.0);
#else
  vec3 alb = mix(uEnamel, uRootCol, smoothstep(uCrownH - 0.5, uCrownH + 1.5, t));
  alb *= 0.95 + 0.08 * vnoise(vRest * 1.7);
  alb = mix(alb, uTint.rgb, uTint.a);
  float ao = uShowRoot > 0.5 ? max(vAO, 0.75) : vAO;
  vec3 col = shade(alb, N, V, mix(ao, 1.0, 0.25), 0.35, 60.0);
  if (uXray > 0.5) col = mix(col, uXrayCol * 1.4, 0.25);
  gl_FragColor = vec4(col, uOpacity);
#endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function boneShaders(mesh, pass) {
  const defs = `#define MESH_ID ${mesh === 'mandible' ? '1.0' : '0.0'}\n` +
    (mesh === 'mandible' ? '#define MESH_MANDIBLE\n' : '') +
    (pass === 'cap' ? '#define PASS_CAP\n' : pass === 'ghost' ? '#define PASS_GHOST\n' : '#define PASS_FRONT\n');
  return {
    vertexShader: defs + SEGMENT + BONE_VERT,
    fragmentShader: defs + BONE_FRAG,
  };
}
const SEGMENT_VERT_STUB = '';

export function toothShaders(pass) {
  const defs = pass === 'ghost' ? '#define PASS_GHOST\n' : '';
  return { vertexShader: TOOTH_VERT, fragmentShader: defs + TOOTH_FRAG };
}
