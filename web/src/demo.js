// Trial-version watermark: tiled text drawn INTO the WebGL frame (screenshots and screen recordings
// carry it), plus helpers for the trial badge. Inactive in the full build.
import * as THREE from 'three';
import { DEMO } from './procs.js';

export function trialInfo() {
  if (!DEMO) return null;
  try {
    const bin = atob(__WM__);
    const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
    return { lines: o.lines && o.lines.length ? o.lines : ['试用版'], contact: o.contact || '' };
  } catch (e) {
    return { lines: ['试用版'], contact: '' };
  }
}

export function createWatermark(renderer, lines) {
  const W = 340, H = 200, dpr = 2;
  const c = document.createElement('canvas');
  c.width = W * dpr; c.height = H * dpr;
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  g.translate(W / 2, H / 2);
  g.rotate((-22 * Math.PI) / 180);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '600 15px "Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
  lines.forEach((t, i) => {
    const y = (i - (lines.length - 1) / 2) * 23;
    g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.30)'; g.strokeText(t, 0, y);
    g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillText(t, 0, y);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTex: { value: tex }, uTile: { value: new THREE.Vector2(W, H) }, uDpr: { value: 1 }, uAlpha: { value: 0.3 } },
    vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D uTex; uniform vec2 uTile; uniform float uDpr; uniform float uAlpha;
      void main(){
        vec2 uv = gl_FragCoord.xy / (uTile * uDpr);
        uv.x += mod(floor(uv.y), 2.0) * 0.5;
        vec4 t = texture2D(uTex, fract(uv));
        gl_FragColor = vec4(t.rgb, t.a * uAlpha);
      }`,
    transparent: true, depthTest: false, depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(quad);
  const cam = new THREE.Camera();
  return {
    render() {
      mat.uniforms.uDpr.value = renderer.getPixelRatio();
      const ac = renderer.autoClear; renderer.autoClear = false;
      renderer.render(scene, cam);
      renderer.autoClear = ac;
    },
  };
}
