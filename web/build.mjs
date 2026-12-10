// Bundle src/ into one self-contained HTML (works offline by double-click).
//   node build.mjs          full version  -> dist/颌面手术3D演示.html (+ index.html, artifact.html)
//   node build.mjs --demo   trial version -> dist/颌面手术3D演示_试用版.html (+ demo.html, demo_artifact.html)
// The trial build reads demo.config.json: watermark lines, contact, unlocked procedures.
// Locked procedures are removed at compile time (their cutting / transform code is not in the trial file).
import * as esbuild from 'esbuild';
import fs from 'node:fs';

const dev = process.argv.includes('--dev');
const demo = process.argv.includes('--demo');
const PROCS = ['lf', 'bsso', 'genio', 'amo', 'aso', 'zyg', 'angle', 'cortex', 'ortho'];
const cfgFile = fs.existsSync('demo.config.json') ? 'demo.config.json' : 'demo.config.example.json';
const cfg = demo ? JSON.parse(fs.readFileSync(cfgFile, 'utf8')) : { watermark: [], contact: '', unlocked: PROCS };
const b64 = (o) => Buffer.from(JSON.stringify(o), 'utf8').toString('base64');
const define = { __DEMO__: demo ? 'true' : 'false', __WM__: JSON.stringify(demo ? b64({ lines: cfg.watermark, contact: cfg.contact }) : '') };
for (const k of PROCS) define[`__LOCK_${k.toUpperCase()}__`] = demo && !cfg.unlocked.includes(k) ? 'true' : 'false';

const res = await esbuild.build({
  entryPoints: ['src/main.js'], bundle: true, minify: !dev, format: 'iife', define,
  target: ['es2020'], write: false, legalComments: 'none', logLevel: 'warning',
});
const js = res.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const tpl = fs.readFileSync('src/template.html', 'utf8');
let head = tpl.split('<!--HEAD-->')[1].split('<!--/HEAD-->')[0];
const body = tpl.split('<!--BODY-->')[1].split('<!--/BODY-->')[0];
if (demo) head = head.replace('<title>颌面手术 3D 演示</title>', '<title>颌面手术 3D 试用版</title>');
const script = `<script>${js}</script>`;
const full = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
${head}
</head>
<body>
${body}
${script}
</body>
</html>
`;
fs.mkdirSync('../dist', { recursive: true });
const names = demo ? ['颌面手术3D演示_试用版.html', 'demo.html'] : ['颌面手术3D演示.html', 'index.html'];
for (const n of names) fs.writeFileSync(`../dist/${n}`, full);
// full version also goes to docs/ for GitHub Pages (no watermark, no private data)
if (!demo && !dev) { fs.mkdirSync('../docs', { recursive: true }); fs.writeFileSync('../docs/index.html', full); fs.writeFileSync('../docs/.nojekyll', ''); }
fs.writeFileSync(`../dist/${demo ? 'demo_artifact.html' : 'artifact.html'}`, `${head}\n${body}\n${script}\n`);
const mb = (s) => (Buffer.byteLength(s) / 1024 / 1024).toFixed(2) + ' MB';
console.log('built', demo ? 'TRIAL' : 'FULL', dev ? '(dev)' : '', 'html', mb(full), 'locked:', PROCS.filter((k) => define[`__LOCK_${k.toUpperCase()}__`] === 'true').join(',') || '-');
