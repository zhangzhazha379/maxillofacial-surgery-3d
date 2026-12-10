"""Compute anatomical landmarks from the remeshed skull (three.js frame, mm): x=patient left, y=up, z=anterior."""
import numpy as np, trimesh, json, pathlib
ROOT = pathlib.Path(__file__).resolve().parents[1]
M = ROOT / 'data' / 'mesh'
FDI = {'FJ1254':36,'FJ1255':34,'FJ1256':37,'FJ1257':35,'FJ1258':31,'FJ1259':32,'FJ1260':33,
       'FJ1261':26,'FJ1262':24,'FJ1263':27,'FJ1264':25,'FJ1265':21,'FJ1266':22,'FJ1267':23,
       'FJ1268':46,'FJ1269':44,'FJ1270':47,'FJ1271':45,'FJ1272':41,'FJ1273':42,'FJ1274':43,
       'FJ1275':17,'FJ1276':16,'FJ1277':14,'FJ1278':15,'FJ1279':11,'FJ1280':12,'FJ1281':13}
r = lambda a: [round(float(x), 2) for x in a]
L = {}
# ---------- teeth
teeth = {}
for fj, fdi in FDI.items():
    m = trimesh.load(M / f'{fj}.ply'); V = np.asarray(m.vertices)
    upper = fdi // 10 in (1, 2)
    c = V.mean(0); U, S, Wt = np.linalg.svd(V - c, full_matrices=False); ax = Wt[0]
    if (ax[1] < 0) == upper: ax = -ax          # axis points toward the root
    pr = (V - c) @ ax
    apex = V[pr.argmax()]; tip = V[pr.argmin()]
    crown = V[pr < pr.min() + 0.35 * (pr.max() - pr.min())].mean(0)
    teeth[fdi] = dict(fj=fj, upper=upper, centroid=r(c), axis=r(ax), apex=r(apex), tip=r(tip), crown=r(crown), length=round(float(pr.max() - pr.min()), 2))
L['teeth'] = teeth
# arch centre for facial directions
for fdi, t in teeth.items():
    same = [teeth[k] for k in teeth if teeth[k]['upper'] == t['upper']]
    zc = np.mean([s['crown'][2] for s in same if s and int([k for k in teeth if teeth[k] is s][0]) % 10 >= 6]) - 5
    d = np.array([t['crown'][0], 0, t['crown'][2] - zc]); d /= np.linalg.norm(d)
    t['facial'] = r(d)
# ---------- mandible
md = trimesh.load(M / 'mandible.ply'); V = np.asarray(md.vertices)
ax_ = np.abs(V[:, 0])
def side(s): return V[:, 0] * s > 0
for s, nm in ((-1, 'R'), (1, 'L')):
    S_ = side(s)
    post = S_ & (V[:, 2] < 12)
    L[f'condylion_{nm}'] = r(V[post][V[post][:, 1].argmax()])
    ant = S_ & (V[:, 2] > 12) & (ax_ > 25)
    L[f'coronoid_{nm}'] = r(V[ant][V[ant][:, 1].argmax()])
    g = S_ & (ax_ > 30)
    sc = (-V[g][:, 1] - V[g][:, 2])
    L[f'gonion_{nm}'] = r(V[g][sc.argmax()])
    # sigmoid notch: superior border minimum between condyle and coronoid
    zc0, zc1 = L[f'condylion_{nm}'][2], L[f'coronoid_{nm}'][2]
    best = None
    for z in np.arange(zc0 + 3, zc1 - 3, 0.5):
        b = S_ & (np.abs(V[:, 2] - z) < 0.5) & (ax_ > 30)
        if b.sum() == 0: continue
        top = V[b][V[b][:, 1].argmax()]
        if best is None or top[1] < best[1]: best = top
    L[f'sigmoid_{nm}'] = r(best)
mid = ax_ < 4
L['menton'] = r(V[mid][V[mid][:, 1].argmin()])
hi = (ax_ < 2.5) & (V[:, 2] > 55)
L['infradentale'] = r(V[hi][V[hi][:, 1].argmax()])
low = mid & (V[:, 1] < (L['menton'][1] + L['infradentale'][1]) / 2)
L['pogonion'] = r(V[low][V[low][:, 2].argmax()])
# anterior midline contour -> B point
prof = []
for y in np.arange(L['pogonion'][1] + 2, L['infradentale'][1] - 2, 0.5):
    b = (ax_ < 2) & (np.abs(V[:, 1] - y) < 0.5)
    if b.sum(): prof.append(V[b][V[b][:, 2].argmax()])
prof = np.array(prof); L['B_point'] = r(prof[prof[:, 2].argmin()])
# ramus borders at a few heights (right side mirrored)
ram = {}
for y in [-40, -30, -20, -10, 0]:
    b = (V[:, 0] < -25) & (np.abs(V[:, 1] - y) < 0.6) & (V[:, 2] < 30)
    if b.sum(): ram[y] = dict(zmin=round(float(V[b][:, 2].min()), 1), zmax=round(float(V[b][:, 2].max()), 1), xmin=round(float(V[b][:, 0].min()), 1), xmax=round(float(V[b][:, 0].max()), 1))
L['ramus_R_sections'] = ram
# body sections (lateral/medial |x|, top/bottom) along z, right side
body = {}
for z in range(-10, 75, 5):
    b = (V[:, 0] < -1) & (np.abs(V[:, 2] - z) < 0.6) & (V[:, 1] < -20)
    if b.sum(): body[z] = dict(xlat=round(float(-V[b][:, 0].min()), 1), xmed=round(float(-V[b][:, 0].max()), 1), ytop=round(float(V[b][:, 1].max()), 1), ybot=round(float(V[b][:, 1].min()), 1))
L['body_R_sections'] = body
# ---------- cranium
cr = trimesh.load(M / 'cranium.ply'); C = np.asarray(cr.vertices); cx = np.abs(C[:, 0])
prof = []
for y in np.arange(-40, 60, 0.5):
    b = (cx < 1.2) & (np.abs(C[:, 1] - y) < 0.25) & (C[:, 2] > 30)
    if b.sum(): prof.append([y, float(C[b][:, 2].max())])
L['midline_profile_y_zmax'] = [[round(a, 1), round(b, 1)] for a, b in prof]
for s, nm in ((-1, 'R'), (1, 'L')):
    S_ = C[:, 0] * s > 0
    arch = S_ & (C[:, 1] > -5) & (C[:, 1] < 30) & (C[:, 2] > -30) & (C[:, 2] < 40)
    L[f'zygion_{nm}'] = r(C[arch][cx[arch].argmax()])
    malar = S_ & (C[:, 1] > 0) & (C[:, 1] < 45) & (C[:, 2] > 20)
    sc = cx[malar] * 0.55 + C[malar][:, 2] * 0.83
    L[f'malar_{nm}'] = r(C[malar][sc.argmax()])
# axial sections of maxilla at a few heights: x extents & z extents (right side)
mx = {}
for y in [-30, -25, -20, -15, -10, -5, 0, 5, 10]:
    b = (np.abs(C[:, 1] - y) < 0.4) & (C[:, 2] > 20) & (C[:, 0] < 0) & (cx < 50)
    if b.sum(): mx[y] = dict(zmin=round(float(C[b][:, 2].min()), 1), zmax=round(float(C[b][:, 2].max()), 1), xlat=round(float(cx[b].max()), 1))
L['maxilla_R_axial'] = mx
json.dump(L, open(ROOT / 'data' / 'landmarks.json', 'w'), indent=1, ensure_ascii=False)
for k, v in L.items():
    if k == 'teeth':
        for f in sorted(v): t = v[f]; print(f, 'tip', t['tip'], 'apex', t['apex'], 'crown', t['crown'], 'len', t['length'], 'facial', t['facial'])
    elif k == 'midline_profile_y_zmax':
        print(k, ' '.join(f'{a}:{b}' for a, b in v[::2]))
    else: print(k, v)
