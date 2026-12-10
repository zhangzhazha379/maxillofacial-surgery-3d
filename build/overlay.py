"""Overlay mm grid + landmark points on rendered ortho views."""
import json, sys, pathlib, numpy as np
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
out = pathlib.Path(sys.argv[1]); pts = json.load(open(sys.argv[2])) if len(sys.argv) > 2 else {}
views = json.load(open(out / 'views_out.json'))
for v in views:
    img = plt.imread(out / (v['name'] + '.png'))
    c = np.array(v['center']); R = np.array(v['right']); U = np.array(v['up']); S = v['scale']
    fig = plt.figure(figsize=(10, 10), dpi=100); ax = fig.add_axes([0, 0, 1, 1]); ax.imshow(img); ax.set_axis_off(); ax.set_xlim(0, img.shape[1]); ax.set_ylim(img.shape[0], 0); ax.set_autoscale_on(False)
    def to_px(p):
        p = np.asarray(p) - c; return 500 + (p @ R) / S * 1000, 500 - (p @ U) / S * 1000
    # grid every 5/10 mm in the view plane (labels show world coords along right/up axes)
    ra = int(np.argmax(np.abs(R))); ua = int(np.argmax(np.abs(U))); names = 'xyz'
    lo_r = c[ra] - S / 2 * np.sign(R[ra]); hi_r = c[ra] + S / 2 * np.sign(R[ra])
    step = 10 if S > 120 else 5
    for g in np.arange(np.floor(min(lo_r, hi_r) / step) * step, max(lo_r, hi_r), step):
        u = 500 + (g - c[ra]) * R[ra] / S * 1000
        ax.axvline(u, color='c' if g % 50 else 'r', lw=0.4, alpha=0.6); ax.text(u + 2, 12, f'{names[ra]}{g:g}', color='b', fontsize=6)
    lo_u = c[ua] - S / 2; hi_u = c[ua] + S / 2
    for g in np.arange(np.floor(lo_u / step) * step, hi_u, step):
        vv = 500 - (g - c[ua]) * U[ua] / S * 1000
        ax.axhline(vv, color='c' if g % 50 else 'r', lw=0.4, alpha=0.6); ax.text(2, vv - 2, f'{names[ua]}{g:g}', color='b', fontsize=6)
    for k, p in pts.items():
        u, vv = to_px(p); ax.plot(u, vv, 'o', ms=4, color='magenta'); ax.text(u + 4, vv - 4, k, color='magenta', fontsize=7)
    fig.savefig(out / (v['name'] + '_grid.png')); plt.close(fig)
print('ok')
