// Record the 3D view (with captions burned in) to an MP4 / WebM file using MediaRecorder.
// While recording, the WebGL canvas renders at the exact output size (e.g. 1080x1920); each frame is
// copied into a 2D "composite" canvas that also draws the caption, and that canvas is captured.

const FORMATS = {
  v: { w: 1080, h: 1920, label: '竖版 9:16' },
  h: { w: 1920, h: 1080, label: '横版 16:9' },
};
const MIMES = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];

export function recordingSupported() {
  return typeof MediaRecorder !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream;
}

function wrapLines(ctx, text, maxW) {
  const out = []; let line = '';
  for (const ch of text) {
    if (ctx.measureText(line + ch).width > maxW && line) { out.push(line); line = ch; } else line += ch;
  }
  if (line) out.push(line);
  return out;
}

// Inside claude.ai the page must go through the `downloads` capability; as a local file a plain link works.
let dlNs;
const dlReady = (async () => {
  try { dlNs = window.claude && window.claude.use ? await window.claude.use('downloads') : null; } catch (e) { dlNs = null; }
})();
async function saveFile(name, blob) {
  if (dlNs === undefined && window.claude && window.claude.use) await Promise.race([dlReady, new Promise((r) => setTimeout(r, 1500))]);
  if (dlNs) {
    try { await dlNs.save({ filename: name, data: blob }); return 'saved'; }
    catch (e) { return e && e.code === 'declined' ? 'declined' : 'failed'; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return 'saved';
}

export function createRecorder({ glCanvas, getCaption, brand }) {
  let rec = null, chunks = [], comp = null, ctx = null, fmt = null, t0 = 0, mime = '';

  function drawFrame() {
    if (!rec) return;
    const { w, h } = fmt;
    ctx.fillStyle = '#0d1420'; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(glCanvas, 0, 0, w, h);
    const s = w / 1080;                                   // UI scale (1 for vertical, 1.78 for 1920 wide)
    const k = Math.min(s, h / 1080);
    // brand label
    ctx.font = `700 ${Math.round(34 * k)}px "Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif`;
    ctx.fillStyle = 'rgba(232,237,245,0.92)'; ctx.textBaseline = 'top';
    ctx.fillText(brand, 48 * k, 48 * k);
    // caption
    const c = getCaption();
    if (c && c.text) {
      const pad = 36 * k, maxW = Math.min(w - 2 * 48 * k, 980 * k);
      ctx.font = `500 ${Math.round(40 * k)}px "Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif`;
      const lines = wrapLines(ctx, c.text, maxW - 2 * pad);
      const lh = 58 * k, tagH = 44 * k;
      const boxH = pad * 2 + tagH + lines.length * lh;
      const x = (w - maxW) / 2, y = h - boxH - (h > w ? 220 : 70) * k;
      ctx.fillStyle = 'rgba(10,15,24,0.82)';
      ctx.beginPath(); ctx.roundRect(x, y, maxW, boxH, 24 * k); ctx.fill();
      ctx.font = `600 ${Math.round(28 * k)}px "Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif`;
      ctx.fillStyle = '#a3b1ff'; ctx.fillText(c.tag + (c.step ? `   ${c.step}` : ''), x + pad, y + pad);
      ctx.font = `500 ${Math.round(40 * k)}px "Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif`;
      ctx.fillStyle = '#eef2f8';
      lines.forEach((l, i) => ctx.fillText(l, x + pad, y + pad + tagH + i * lh));
    }
  }

  function start(fmtKey, onSize) {
    if (rec) return false;
    fmt = FORMATS[fmtKey] || FORMATS.v;
    comp = document.createElement('canvas'); comp.width = fmt.w; comp.height = fmt.h;
    ctx = comp.getContext('2d');
    onSize(fmt.w, fmt.h);
    mime = MIMES.find((m) => MediaRecorder.isTypeSupported(m)) || '';
    const stream = comp.captureStream(30);
    chunks = [];
    rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 14_000_000 } : { videoBitsPerSecond: 14_000_000 });
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    drawFrame();
    rec.start(500);
    t0 = performance.now();
    return true;
  }

  function stop() {
    return new Promise((resolve) => {
      if (!rec) return resolve(null);
      const r = rec;
      r.onstop = () => {
        const type = (mime || 'video/webm').split(';')[0];
        const blob = new Blob(chunks, { type });
        const ext = type.includes('mp4') ? 'mp4' : 'webm';
        const d = new Date(), p = (n) => String(n).padStart(2, '0');
        const name = `颌面手术演示_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}.${ext}`;
        saveFile(name, blob).then((how) => resolve({ name, size: blob.size, ext, how }));
      };
      rec = null;
      r.stop();
    });
  }

  return {
    start, stop, drawFrame,
    get active() { return !!rec; },
    get elapsed() { return rec ? (performance.now() - t0) / 1000 : 0; },
    get format() { return fmt; },
  };
}
