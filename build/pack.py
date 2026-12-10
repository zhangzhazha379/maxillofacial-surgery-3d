"""Anatomy adjustments + landmarks + compressed binary pack for the web viewer.

Frame (three.js, mm): x = patient's left (+), y = up (+), z = anterior (+).
Writes:
  data/mesh_adj/*.ply          adjusted meshes (for Blender / inspection)
  data/landmarks_adj.json      landmarks after adjustment
  web/src/skulldata.js         gzip+base64 packed meshes and metadata
"""
import numpy as np, trimesh, json, gzip, base64, pathlib, struct
from skimage import measure
from scipy import ndimage

ROOT = pathlib.Path(__file__).resolve().parents[1]
M = ROOT / 'data' / 'mesh'
OUT = ROOT / 'data' / 'mesh_adj'; OUT.mkdir(exist_ok=True)

FDI = {'FJ1254': 36, 'FJ1255': 34, 'FJ1256': 37, 'FJ1257': 35, 'FJ1258': 31, 'FJ1259': 32, 'FJ1260': 33,
       'FJ1261': 26, 'FJ1262': 24, 'FJ1263': 27, 'FJ1264': 25, 'FJ1265': 21, 'FJ1266': 22, 'FJ1267': 23,
       'FJ1268': 46, 'FJ1269': 44, 'FJ1270': 47, 'FJ1271': 45, 'FJ1272': 41, 'FJ1273': 42, 'FJ1274': 43,
       'FJ1275': 17, 'FJ1276': 16, 'FJ1277': 14, 'FJ1278': 15, 'FJ1279': 11, 'FJ1280': 12, 'FJ1281': 13}
# crown height (tip -> CEJ along axis, mm) and target total length (typical adult values)
CROWN = {1: 10.5, 2: 9.0, 3: 10.5, 4: 8.5, 5: 8.0, 6: 7.5, 7: 7.0}
CROWN_L = {1: 9.0, 2: 9.5, 3: 11.0, 4: 8.5, 5: 8.0, 6: 7.5, 7: 7.0}
TARGET_U = {1: 23.5, 2: 22.0, 3: 27.0, 4: 22.5, 5: 22.5}
TARGET_L = {1: 21.5, 2: 23.0, 3: 26.0, 4: 22.5, 5: 22.5}
CHIN_LENGTHEN = 6.0   # mm added to the anterior mandible height
r2 = lambda a: [round(float(x), 2) for x in a]


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def tooth_frame(V, upper):
    c = V.mean(0)
    _, _, Wt = np.linalg.svd(V - c, full_matrices=False)
    ax = Wt[0]
    if (ax[1] < 0) == upper:
        ax = -ax                                    # axis points crown -> root
    pr = (V - c) @ ax
    tip = c + ax * pr.min()                         # point on axis at the occlusal end
    return c, ax, tip, pr.max() - pr.min()


def adjust_tooth(V, fdi):
    upper = fdi // 10 in (1, 2); kind = fdi % 10
    c, ax, tip, L = tooth_frame(V, upper)
    tgt = (TARGET_U if upper else TARGET_L).get(kind)
    crown = (CROWN if upper else CROWN_L)[kind]
    if tgt is None or L <= tgt:
        return V, 1.0
    k = (tgt - crown) / (L - crown)
    t = (V - tip) @ ax
    tn = np.where(t > crown, crown + (t - crown) * k, t)
    return V + np.outer(tn - t, ax), k


def chin_morph(V):
    w = smoothstep(5, 45, V[:, 2]) * smoothstep(-50, -70, V[:, 1])
    V = V.copy(); V[:, 1] -= CHIN_LENGTHEN * w
    return V


def ray_hit(mesh, origin, direction):
    loc, idx_ray, idx_tri = mesh.ray.intersects_location([origin], [direction], multiple_hits=False)
    if len(loc) == 0:
        return None, None
    return loc[0], mesh.face_normals[idx_tri[0]]


def reorder(V, F):
    """Spatially coherent face order + vertex order by first use (better delta compression)."""
    cen = V[F].mean(1)
    q = np.floor((cen - cen.min(0)) / 4.0).astype(np.int64)
    key = (q[:, 0] * 73856093) ^ (q[:, 1] * 19349663) ^ (q[:, 2] * 83492791)
    order = np.lexsort((q[:, 2], q[:, 1], q[:, 0]))
    F = F[order]
    first = {}
    flat = F.ravel(); remap = -np.ones(len(V), np.int64); nxt = 0
    for i in flat:
        if remap[i] < 0:
            remap[i] = nxt; nxt += 1
    used = remap >= 0
    newV = np.zeros((nxt, 3)); newV[remap[used]] = V[used]
    perm = np.zeros(nxt, np.int64); perm[remap[used]] = np.nonzero(used)[0]
    return newV, remap[F], perm


def load_ao(name, V):
    """Per-vertex AO baked in Blender (build/bl_bake_ao.py), matched by position."""
    from scipy.spatial import cKDTree
    co = ROOT / 'data' / 'ao' / f'{name}_co.npy'
    if not co.exists():
        print('  (no AO for', name, ')'); return np.ones(len(V))
    P = np.load(co); A = np.load(ROOT / 'data' / 'ao' / f'{name}_ao.npy')
    d, i = cKDTree(P).query(V)
    if d.max() > 0.05: print(f'  AO match {name}: max dist {d.max():.3f}')
    return A[i]


def mid_thickness_grid(mesh):
    """Mid-surface |x| of the right hemi-mandible on a (z,y) grid (for the sagittal split)."""
    z0, z1, y0, y1, st = -12.0, 52.0, -82.0, -4.0, 2.0
    zs = np.arange(z0, z1 + 0.01, st); ys = np.arange(y0, y1 + 0.01, st)
    G = np.full((len(ys), len(zs)), np.nan)
    org, dirs, ij = [], [], []
    for a, y in enumerate(ys):
        for b, z in enumerate(zs):
            org.append([-75.0, y, z]); dirs.append([1.0, 0, 0]); ij.append((a, b))
    loc, ri, _ = mesh.ray.intersects_location(np.array(org), np.array(dirs), multiple_hits=True)
    for k in range(len(org)):
        xs = loc[ri == k][:, 0]
        xs = xs[xs < -12]
        if len(xs) >= 2:
            a, b = ij[k]; G[a, b] = -(xs.min() + xs.max()) / 2
    # fill holes by nearest valid value, then smooth
    from scipy import ndimage
    mask = np.isnan(G)
    idx = ndimage.distance_transform_edt(mask, return_distances=False, return_indices=True)
    G = G[tuple(idx)]
    G = ndimage.gaussian_filter(G, 1.0)
    return dict(z0=z0, y0=y0, step=st, nz=len(zs), ny=len(ys), data=[round(float(v), 2) for v in G.ravel()])


# ---------------------------------------------------------------- titanium plates
# hole: (seg, mode, a, b, c) ; mode 'F' frontal ray at (x=a, y=b); 'L' lateral ray at (y=a, z=b);
# 'O' oblique ray: aim point (a) and outward dir (b)
def plate_specs():
    P = []
    for s, R in ((-1, 'R'), (1, 'L')):
        S = lambda x: s * abs(x)
        P.append(('lf', 'cranium', [('CR', 'F', S(17.5), -3.0), ('CR', 'F', S(17.0), -8.5), ('LF', 'F', S(21.5), -19.0), ('LF', 'F', S(22.5), -24.5)]))
        P.append(('lf', 'cranium', [('CR', 'L', -5.0, 50.0), ('CR', 'L', -9.5, 49.0), ('LF', 'L', -16.5, 47.0), ('LF', 'L', -19.5, 47.0)], s))
        P.append(('bsso', 'mandible', [('P' + R, 'L', -55.5, 37.0), ('P' + R, 'L', -56.0, 41.5), ('MD', 'L', -57.5, 50.0), ('MD', 'L', -58.5, 54.5)], s))
        P.append(('genio', 'mandible', [('MD', 'F', S(16.0), -71.0), ('GEN', 'F', S(16.5), -80.0)]))
        P.append(('amo', 'cranium', [('CR', 'F', S(16.5), -6.0), ('CR', 'F', S(16.0), -11.0), ('AMO', 'F', S(12.5), -22.0), ('AMO', 'F', S(13.5), -25.5)]))
        P.append(('aso', 'mandible', [('ASO', 'O', (S(14.0), -60.0, 66.0), (s * 0.55, 0, 0.83)), ('MD', 'O', (S(21.5), -61.0, 57.0), (s * 0.75, 0, 0.66))]))
        P.append(('zyg', 'cranium', [('CR', 'O', (S(38.0), -3.0, 58.0), (s * 0.55, 0, 0.83)), ('CR', 'O', (S(38.5), -8.0, 57.0), (s * 0.55, 0, 0.83)),
                                     ('Z' + R, 'O', (S(49.0), -3.0, 52.0), (s * 0.6, 0, 0.8)), ('Z' + R, 'O', (S(49.5), -8.0, 50.5), (s * 0.6, 0, 0.8))]))
        P.append(('zyg', 'cranium', [('CR', 'L', 8.0, 1.0), ('Z' + R, 'L', 6.0, 12.0)], s))
    P.append(('genio', 'mandible', [('MD', 'F', 0.0, -63.5), ('MD', 'F', 0.0, -68.5), ('GEN', 'F', 0.0, -77.5), ('GEN', 'F', 0.0, -81.5)]))
    return P


def compute_plates(meshes_tm):
    out = []
    for spec in plate_specs():
        proc, mname, holes = spec[0], spec[1], spec[2]
        side = spec[3] if len(spec) > 3 else 0
        tm = meshes_tm[mname]
        hl = []
        for h in holes:
            seg, mode = h[0], h[1]
            if mode == 'F':
                o = np.array([h[2], h[3], 160.0]); d = np.array([0, 0, -1.0])
            elif mode == 'L':
                o = np.array([side * 130.0, h[2], h[3]]); d = np.array([-side * 1.0, 0, 0])
            else:
                aim = np.array(h[2], float); dd = np.array(h[3], float); dd /= np.linalg.norm(dd)
                o = aim + dd * 40; d = -dd
            hit, n = ray_hit(tm, o, d)
            if hit is None:
                print('  plate hole miss', proc, h); continue
            n = n / np.linalg.norm(n)
            if np.dot(n, d) > 0: n = -n
            hl.append(dict(p=hit, n=n, seg=seg, hole=1))
        # bridge points so the plate hugs the bone between screw holes
        pts = []
        for i, h in enumerate(hl):
            pts.append(h)
            if i == len(hl) - 1: break
            b = hl[i + 1]
            dist = np.linalg.norm(b['p'] - h['p'])
            k = max(1, int(round(dist / 2.5)))
            for j in range(1, k + 1):
                t = j / (k + 1)
                aim = h['p'] * (1 - t) + b['p'] * t
                nn = h['n'] * (1 - t) + b['n'] * t; nn /= np.linalg.norm(nn)
                hit, fn = ray_hit(tm, aim + nn * 10, -nn)
                if hit is None or np.linalg.norm(hit - aim) > 5: hit = aim
                pts.append(dict(p=hit, n=nn, seg=h['seg'] if t < 0.5 else b['seg'], hole=0))
        out.append(dict(proc=proc, mesh=mname, holes=[dict(p=r2(q['p']), n=r2(q['n']), seg=q['seg'], hole=q['hole']) for q in pts]))
    return out


def main():
    L = {}
    meshes = {}
    # ---------------- teeth
    teeth = {}
    for fj, fdi in FDI.items():
        m = trimesh.load(M / f'{fj}.ply')
        V, k = adjust_tooth(np.asarray(m.vertices, float), fdi)
        m = trimesh.Trimesh(V, m.faces, process=False)
        m.export(OUT / f'tooth_{fdi}.ply')
        upper = fdi // 10 in (1, 2); kind = fdi % 10
        c, ax, tip, length = tooth_frame(V, upper)
        pr = (V - c) @ ax
        apex = c + ax * pr.max()
        crown_h = (CROWN if upper else CROWN_L)[kind]
        cc = V[(V - tip) @ ax < crown_h].mean(0)    # crown centroid
        teeth[fdi] = dict(upper=upper, kind=kind, side=('R' if fdi // 10 in (1, 4) else 'L'),
                          centroid=r2(c), axis=r2(ax), tip=r2(tip), apex=r2(apex), crown=r2(cc),
                          length=round(float(length), 2), crownH=crown_h, rootScale=round(float(k), 3))
        meshes[f't{fdi}'] = (V, np.asarray(m.faces))
    # facial direction + bracket point on crown surface
    for arch in (True, False):
        ts = {f: t for f, t in teeth.items() if t['upper'] == arch}
        zc = np.mean([t['crown'][2] for t in ts.values() if t['kind'] >= 6]) - 6.0
        for f, t in ts.items():
            cc = np.array(t['crown']); ax = np.array(t['axis'])
            d = np.array([cc[0], 0, cc[2] - zc]); d /= np.linalg.norm(d)
            t['facial'] = r2(d)
            V, F = meshes[f't{f}']
            tm = trimesh.Trimesh(V, F, process=False)
            tip = np.array(t['tip'])
            p0 = tip + ax * (t['crownH'] * (0.42 if t['kind'] <= 3 else 0.5))     # bracket height along axis
            p0 = p0 - d * 0 + 0
            hit, n = ray_hit(tm, p0 + d * 15, -d)
            if hit is None:
                hit, n = p0 + d * 4, d
            t['bracket'] = r2(hit); t['bracketN'] = r2(n / np.linalg.norm(n))
    L['teeth'] = teeth
    # ---------------- mandible
    md = trimesh.load(M / 'mandible.ply')
    V = chin_morph(np.asarray(md.vertices, float)); F = np.asarray(md.faces)
    md = trimesh.Trimesh(V, F, process=False); md.export(OUT / 'mandible.ply')
    meshes['mandible'] = (V, F)
    ax_ = np.abs(V[:, 0])
    for s, nm in ((-1, 'R'), (1, 'L')):
        S_ = V[:, 0] * s > 0
        post = S_ & (V[:, 2] < 12)
        L[f'condylion_{nm}'] = r2(V[post][V[post][:, 1].argmax()])
        ant = S_ & (V[:, 2] > 12) & (ax_ > 25)
        L[f'coronoid_{nm}'] = r2(V[ant][V[ant][:, 1].argmax()])
        g = S_ & (ax_ > 30)
        L[f'gonion_{nm}'] = r2(V[g][(-V[g][:, 1] - V[g][:, 2]).argmax()])
    mid = ax_ < 4
    L['menton'] = r2(V[mid][V[mid][:, 1].argmin()])
    hi = (ax_ < 2.5) & (V[:, 2] > 55)
    L['infradentale'] = r2(V[hi][V[hi][:, 1].argmax()])
    low = mid & (V[:, 1] < (L['menton'][1] + L['infradentale'][1]) / 2)
    L['pogonion'] = r2(V[low][V[low][:, 2].argmax()])
    # lateral-projection outer contour of the mandible (z,y), right side -> mirrored use
    res = 0.5; zlo, ylo = -25.0, -100.0
    S_ = V[:, 0] < 0
    zz = ((V[S_][:, 2] - zlo) / res).astype(int); yy = ((V[S_][:, 1] - ylo) / res).astype(int)
    img = np.zeros((260, 260), bool)
    ok = (zz >= 0) & (zz < 260) & (yy >= 0) & (yy < 260)
    img[yy[ok], zz[ok]] = True
    img = ndimage.binary_closing(img, iterations=3); img = ndimage.binary_fill_holes(img)
    cs = measure.find_contours(img.astype(float), 0.5)
    c = max(cs, key=len)
    cy = c[:, 0] * res + ylo; cz = c[:, 1] * res + zlo
    contour = np.stack([cz, cy], 1)
    # keep the posterior border (below y=-5), angle and inferior border up to the midline
    # walk from the posterior-most point at y=-5 down and forward
    keep = []
    i0 = np.argmin(np.abs(contour[:, 1] + 5) + (contour[:, 0] > 10) * 1000)
    n = len(contour)
    # pick direction that goes downward first
    step = 1 if contour[(i0 + 5) % n, 1] < contour[i0, 1] else -1
    i = i0
    for _ in range(n):
        p = contour[i]
        keep.append(p)
        if p[0] > 72: break
        i = (i + step) % n
    keep = np.array(keep)
    # resample by arc length to 48 points
    seg = np.linalg.norm(np.diff(keep, axis=0), axis=1); sl = np.concatenate([[0], np.cumsum(seg)])
    tt = np.linspace(0, sl[-1], 48)
    rc = np.stack([np.interp(tt, sl, keep[:, 0]), np.interp(tt, sl, keep[:, 1])], 1)
    # light smoothing
    for _ in range(3):
        rc[1:-1] = 0.25 * rc[:-2] + 0.5 * rc[1:-1] + 0.25 * rc[2:]
    L['mandible_contour_zy'] = [r2(p) for p in rc]
    L['mandible_contour_len'] = round(float(sl[-1]), 1)
    # body sections after morph (right side) for reference
    L['bsso_mid'] = mid_thickness_grid(md)
    body = {}
    for z in range(-10, 75, 5):
        b = (V[:, 0] < -1) & (np.abs(V[:, 2] - z) < 0.6)
        if b.sum():
            body[z] = dict(xlat=round(float(-V[b][:, 0].min()), 1), xmed=round(float(-V[b][:, 0].max()), 1), ybot=round(float(V[b][:, 1].min()), 1))
    L['body_R_sections'] = body
    # ---------------- cranium
    cr = trimesh.load(M / 'cranium.ply')
    meshes['cranium'] = (np.asarray(cr.vertices, float), np.asarray(cr.faces))
    L['plates'] = compute_plates({'cranium': cr, 'mandible': md})
    json.dump(L, open(ROOT / 'data' / 'landmarks_adj.json', 'w'), indent=1, ensure_ascii=False)

    # ---------------- pack
    order = ['cranium', 'mandible'] + [f't{f}' for f in sorted(FDI.values())]
    header = {'meshes': [], 'teeth': teeth, 'plates': L['plates'], 'landmarks': {k: v for k, v in L.items() if k not in ('teeth', 'plates')},
              'attribution': 'BodyParts3D, (c) The Database Center for Life Science, CC BY-SA 2.1 Japan'}
    blobs = []; off = 0
    for name in order:
        V, F = meshes[name]
        ao = load_ao('tooth_' + name[1:] if name.startswith('t') else name, V)
        V, F, perm = reorder(V, F)
        ao = np.clip(np.round(ao[perm] * 255), 0, 255).astype(np.uint8)
        lo = V.min(0); hi = V.max(0); sc = (hi - lo) / 65535.0
        q = np.round((V - lo) / sc).astype(np.uint16)
        idx = F.ravel().astype(np.int64)
        d = np.diff(np.concatenate([[0], idx])).astype(np.int32)   # delta-coded indices
        pos_b = q.tobytes(); idx_b = d.tobytes()
        ao_b = ao.tobytes(); ao_b += bytes(1) * ((4 - len(ao_b) % 4) % 4)
        header['meshes'].append(dict(name=name, nv=len(V), nf=len(F), lo=r2(lo), sc=[float(x) for x in sc],
                                     pos=[off, len(pos_b)], idx=[off + len(pos_b), len(idx_b)],
                                     ao=[off + len(pos_b) + len(idx_b), len(V)]))
        blobs += [pos_b, idx_b, ao_b]; off += len(pos_b) + len(idx_b) + len(ao_b)
    hb = json.dumps(header, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    hb += b' ' * ((4 - len(hb) % 4) % 4)
    raw = struct.pack('<I', len(hb)) + hb + b''.join(blobs)
    gz = gzip.compress(raw, 9)
    b64 = base64.b64encode(gz).decode('ascii')
    (ROOT / 'web' / 'src' / 'skulldata.js').write_text(
        '// Generated by build/pack.py - BodyParts3D (c) DBCLS, CC BY-SA 2.1 JP. Do not edit.\n'
        f'export const SKULL_DATA = "{b64}";\n', encoding='ascii')
    print(f'raw {len(raw)/1e6:.2f} MB  gzip {len(gz)/1e6:.2f} MB  b64 {len(b64)/1e6:.2f} MB')
    for t in sorted(teeth):
        tt_ = teeth[t]; print(t, 'tip', tt_['tip'], 'apex', tt_['apex'], 'k', tt_['rootScale'], 'bracket', tt_['bracket'])
    for k in ['condylion_R', 'coronoid_R', 'gonion_R', 'menton', 'infradentale', 'pogonion']:
        print(k, L[k])
    print('contour', L['mandible_contour_zy'][::6], 'len', L['mandible_contour_len'])
    print('body', body)
    g = L['bsso_mid']; G = np.array(g['data']).reshape(g['ny'], g['nz'])
    for pl in L['plates']: print('plate', pl['proc'], len(pl['holes']), 'pts')
    print('bsso mid grid rows y=-80..-6 step 8, cols z=-12..52 step 8:')
    print(np.round(G[::4, ::4], 1))


if __name__ == '__main__':
    main()
