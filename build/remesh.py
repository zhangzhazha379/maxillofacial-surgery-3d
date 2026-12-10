"""Voxel-remesh BodyParts3D skull parts into watertight meshes (three.js frame, mm).
three frame: x = patient left(+), y = up(+), z = anterior(+).  BP3D: x left(+), y posterior(+), z up(+)."""
import numpy as np, trimesh, igl, glob, os, sys, time, json
from scipy import ndimage
from skimage import measure
import fast_simplification as fs

import pathlib
ROOT = pathlib.Path(__file__).resolve().parents[1]
SRC = str(ROOT/'data'/'src_obj'); OUT = str(ROOT/'data'/'mesh')
Y0, Z0 = -100.0, 1500.0
TEETH = {f'FJ{i}' for i in range(1254, 1282)}
MAND = 'FJ3289'
SKIP = {'FJ3201', 'FJ2772'}

def load(fid):
    m = trimesh.load(f'{SRC}/{fid}.obj', process=False, force='mesh')
    v = np.asarray(m.vertices, float)
    V = np.stack([v[:, 0], v[:, 2] - Z0, -(v[:, 1] - Y0)], 1)
    return V, np.asarray(m.faces, np.int64)

def sample_surface(V, F, density):
    tri = V[F]; a = np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1) / 2
    n = np.maximum(1, np.ceil(a * density)).astype(int)
    idx = np.repeat(np.arange(len(F)), n)
    r1 = np.sqrt(np.random.rand(len(idx))); r2 = np.random.rand(len(idx))
    t = tri[idx]
    p = (1 - r1)[:, None] * t[:, 0] + (r1 * (1 - r2))[:, None] * t[:, 1] + (r1 * r2)[:, None] * t[:, 2]
    return np.concatenate([p, V])

def remesh(V, F, vox, sigma=0.8, pad=3.0, band=3, min_comp_frac=0.002, label=''):
    t0 = time.time()
    lo = V.min(0) - pad; hi = V.max(0) + pad
    dims = np.ceil((hi - lo) / vox).astype(int) + 1
    print(f'[{label}] grid {dims} = {np.prod(dims)/1e6:.1f}M vox', flush=True)
    # shell from dense surface samples
    pts = sample_surface(V, F, density=8.0 / (vox * vox))
    ijk = np.clip(np.round((pts - lo) / vox).astype(int), 0, dims - 1)
    shell = np.zeros(dims, bool); shell[ijk[:, 0], ijk[:, 1], ijk[:, 2]] = True
    # narrow band for exact winding numbers
    bandm = ndimage.binary_dilation(shell, iterations=band)
    # coarse winding numbers elsewhere
    cs = 4
    cdims = (dims + cs - 1) // cs
    cg = np.stack(np.meshgrid(*[lo[i] + (np.arange(cdims[i]) * cs + cs / 2 - 0.5) * vox for i in range(3)], indexing='ij'), -1).reshape(-1, 3)
    wc = igl.fast_winding_number(V, F, cg).reshape(cdims)
    inside = np.repeat(np.repeat(np.repeat(wc > 0.5, cs, 0), cs, 1), cs, 2)[:dims[0], :dims[1], :dims[2]]
    bi = np.argwhere(bandm)
    wb = np.empty(len(bi))
    CH = 3_000_000
    for s in range(0, len(bi), CH):
        q = lo + bi[s:s + CH] * vox
        wb[s:s + CH] = igl.fast_winding_number(V, F, q)
    inside[bandm] = False
    inside[tuple(bi[wb > 0.5].T)] = True
    solid = inside | shell
    # drop tiny disconnected bits
    lab, n = ndimage.label(solid)
    if n > 1:
        sizes = np.bincount(lab.ravel()); sizes[0] = 0
        keep = sizes >= max(50, min_comp_frac * sizes.max())
        solid = keep[lab]
        print(f'[{label}] components {n} -> {keep.sum()}', flush=True)
    # remove small enclosed voids (mesh artefacts), keep big cavities (sinus, cranial cavity)
    lab2, n2 = ndimage.label(~solid)
    if n2 > 1:
        sizes = np.bincount(lab2.ravel()); border = np.unique(np.concatenate([lab2[0].ravel(), lab2[-1].ravel(), lab2[:, 0].ravel(), lab2[:, -1].ravel(), lab2[:, :, 0].ravel(), lab2[:, :, -1].ravel()]))
        small = np.zeros(n2 + 1, bool); small[1:] = sizes[1:] < (30.0 / vox**3)  # < 30 mm^3
        small[border] = False
        solid |= small[lab2]
        print(f'[{label}] enclosed voids {n2-1}, filled {small.sum()}', flush=True)
    f = ndimage.gaussian_filter(solid.astype(np.float32), sigma)
    verts, faces, _, _ = measure.marching_cubes(f, 0.5, spacing=(vox, vox, vox), allow_degenerate=False)
    verts += lo
    m = trimesh.Trimesh(verts, faces[:, ::-1], process=True)
    # orientation check: marching cubes normals point toward decreasing values (outward) -> after flip ensure positive volume
    if m.volume < 0: m.invert()
    print(f'[{label}] mc {len(m.faces)} faces, watertight={m.is_watertight}, vol={m.volume/1000:.1f}cm3, {time.time()-t0:.1f}s', flush=True)
    return m

def simplify(m, target_faces, label=''):
    if len(m.faces) <= target_faces: return m
    v, f = fs.simplify(np.asarray(m.vertices, np.float32), np.asarray(m.faces, np.int32), target_reduction=1 - target_faces / len(m.faces), agg=6)
    m2 = trimesh.Trimesh(v, f, process=True)
    trimesh.smoothing.filter_taubin(m2, lamb=0.5, nu=-0.53, iterations=6)
    print(f'[{label}] simplified -> {len(m2.faces)} faces, watertight={m2.is_watertight}', flush=True)
    return m2

if __name__ == '__main__':
    what = sys.argv[1:]
    if 'mandible' in what:
        V, F = load(MAND)
        m = remesh(V, F, 0.3, sigma=0.8, label='mandible'); m.export(f'{OUT}/mandible_hi.ply')
        simplify(m, 70000, 'mandible').export(f'{OUT}/mandible.ply')
    if 'teeth' in what:
        for fid in sorted(TEETH):
            V, F = load(fid)
            m = remesh(V, F, 0.12, sigma=0.8, pad=1.5, label=fid); m.export(f'{OUT}/{fid}_hi.ply')
            simplify(m, 3000, fid).export(f'{OUT}/{fid}.ply')
    if 'cranium' in what:
        Vs, Fs, off = [], [], 0
        for f in sorted(glob.glob(f'{SRC}/*.obj')):
            fid = os.path.basename(f)[:-4]
            if fid in TEETH or fid in SKIP or fid == MAND: continue
            V, F = load(fid); Vs.append(V); Fs.append(F + off); off += len(V)
        V = np.concatenate(Vs); F = np.concatenate(Fs)
        m = remesh(V, F, 0.4, sigma=0.8, label='cranium'); m.export(f'{OUT}/cranium_hi.ply')
        simplify(m, 260000, 'cranium').export(f'{OUT}/cranium.ply')
