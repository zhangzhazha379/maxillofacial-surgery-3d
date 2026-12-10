// DOM for the procedure rail, view bar, toggles and preset picker.
import { PROC_DEFS, GROUPS, PRESETS, PROC_COLORS, STAGE_LABELS, LOCKED, PREOP_PARAMS, getPlan } from './procs.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const VIEW_BUTTONS = [['front', '正面'], ['right', '右侧'], ['left', '左侧'], ['oblique', '斜位'], ['below', '仰视'], ['bottom', '底面']];
const TOGGLES = [['lines', '截骨线'], ['ghost', '术前对比'], ['plates', '钛板'], ['tint', '分块着色'], ['smooth', '边缘平整'], ['xray', '透视'], ['spin', '自动旋转']];

function fmt(v, unit) {
  const r = Math.round(v * 10) / 10;
  const s = (r > 0 && unit !== '%' && unit !== 'mm+' ? '+' : '') + r.toString();
  return unit === '%' ? `${Math.round(v)} %` : `${s} ${unit}`;
}

export function buildUI(app) {
  const state = app.state;
  let tab = 'big';

  // ---- tabs
  const tabs = $('tabs');
  const TABS = [{ id: 'preop', name: '术前', sub: '骨骼位置' }, ...GROUPS];
  tabs.innerHTML = TABS.map((g) => `<button class="tab" role="tab" id="tab-${g.id}" data-tab="${g.id}" aria-selected="false"><b>${g.name}</b><span>${g.sub}</span></button>`).join('');
  tabs.addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); });

  // ---- presets
  const sel = $('preset');
  sel.innerHTML = Object.entries(PRESETS).map(([k, p]) => `<option value="${k}">${esc(p.name)}</option>`).join('');
  sel.addEventListener('change', () => app.onPreset(sel.value));
  $('planBtn').addEventListener('click', () => app.onPlan());

  // ---- views & toggles
  $('views').innerHTML = VIEW_BUTTONS.map(([k, l]) => `<button data-view="${k}">${l}</button>`).join('');
  $('views').addEventListener('click', (e) => { const b = e.target.closest('[data-view]'); if (b) app.onView(b.dataset.view); });
  $('toggles').innerHTML = TOGGLES.map(([k, l]) => `<button data-toggle="${k}" aria-pressed="false">${l}</button>`).join('');
  $('toggles').addEventListener('click', (e) => {
    const b = e.target.closest('[data-toggle]'); if (!b) return;
    const k = b.dataset.toggle; app.onViewToggle(k, !(b.getAttribute('aria-pressed') === 'true'));
  });

  // ---- caption controls
  $('capPause').addEventListener('click', () => app.onCaption('pause'));
  $('capSkip').addEventListener('click', () => app.onCaption('skip'));
  $('capStop').addEventListener('click', () => app.onCaption('stop'));

  const body = $('railBody');

  function cardHTML(k) {
    const d = PROC_DEFS[k];
    if (LOCKED[k]) return `
    <article class="proc locked" id="proc-${k}" data-on="false" style="--c:${PROC_COLORS[k]}">
      <header class="proc-head">
        <span class="dot" aria-hidden="true"></span>
        <div class="proc-title"><small>${esc(d.tag)}</small><h3>${esc(d.title)}</h3></div>
        <span class="lock"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 7V5a3.5 3.5 0 0 1 7 0v2h.5a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h.5Zm1.5 0h4V5a2 2 0 0 0-4 0v2Z"/></svg>完整版</span>
      </header>
      <p class="proc-desc">${esc(d.desc)}</p>
    </article>`;
    const st = state.procs[k];
    const params = d.params.map((q) => `
      <div class="param">
        <label for="${k}-${q.k}">${esc(q.l)}</label><output id="${k}-${q.k}-out" for="${k}-${q.k}"></output>
        <input type="range" id="${k}-${q.k}" data-proc="${k}" data-key="${q.k}" min="${q.min}" max="${q.max}" step="${q.step}" value="${st.p[q.k]}">
      </div>`).join('');
    const toggles = (d.toggles || []).map((t) => `
      <label class="check"><input type="checkbox" id="${k}-${t.k}" data-proc="${k}" data-tkey="${t.k}" ${st.p[t.k] ? 'checked' : ''}>${esc(t.l)}</label>`).join('');
    const stages = STAGE_LABELS[k].map((l, i) => `<button data-proc="${k}" data-stage="${i + 1}" aria-pressed="false">${l}</button>`).join('');
    return `
    <article class="proc" id="proc-${k}" data-on="${st.on}" style="--c:${PROC_COLORS[k]}">
      <header class="proc-head">
        <span class="dot" aria-hidden="true"></span>
        <div class="proc-title"><small>${esc(d.tag)}</small><h3>${esc(d.title)}</h3></div>
        <label class="switch" title="启用 / 显示截骨线"><input type="checkbox" id="on-${k}" data-proc="${k}" data-on ${st.on ? 'checked' : ''} aria-label="启用${esc(d.title)}"><span></span></label>
        <button class="play" data-proc="${k}" data-play>演示</button>
      </header>
      <p class="proc-desc">${esc(d.desc)}</p>
      <div class="stages" role="group" aria-label="手术步骤">${stages}</div>
      <div class="params">${params}${toggles}</div>
      <div class="proc-foot"><button class="link" data-proc="${k}" data-reset>复位此项</button></div>
    </article>`;
  }

  function preopHTML() {
    const cards = PREOP_PARAMS.map((g) => `
    <article class="proc preop" data-on="true" style="--c:${g.color}">
      <header class="proc-head"><span class="dot" aria-hidden="true"></span><div class="proc-title"><h3>${esc(g.group)}</h3></div></header>
      <div class="params">${g.items.map(([k, l, u, min, max, step]) => `
        <div class="param">
          <label for="preop-${k}">${esc(l)}</label><output id="preop-${k}-out" for="preop-${k}"></output>
          <input type="range" id="preop-${k}" data-preop="${k}" data-u="${u}" min="${min}" max="${max}" step="${step}" value="${state.preop[k]}">
        </div>`).join('')}
      </div>
    </article>`).join('');
    return `
      <section class="intro">
        <p>拖动滑块调整手术前的骨骼位置，模拟不同的骨性畸形；也可以先在上方「术前形态」里选一个典型病例再微调。调好后点「一键矫正演示」，会按当前畸形自动生成手术方案并演示。</p>
        <div class="row"><button class="btn primary" data-preop-plan>一键矫正演示</button><button class="btn" data-preop-reset>恢复正常</button></div>
        <p class="plan-hint" id="preopHint"></p>
      </section>` + cards;
  }
  function syncPreop() {
    for (const inp of body.querySelectorAll('input[data-preop]')) {
      const k = inp.dataset.preop, v = state.preop[k] || 0;
      if (document.activeElement !== inp && parseFloat(inp.value) !== v) inp.value = v;
      const min = +inp.min, max = +inp.max, span = max - min;
      const pv = ((v - min) / span) * 100, p0 = ((Math.max(min, Math.min(max, 0)) - min) / span) * 100;
      inp.style.setProperty('--a', Math.min(pv, p0) + '%'); inp.style.setProperty('--b', Math.max(pv, p0) + '%');
      const out = document.getElementById(`preop-${k}-out`); if (out) out.textContent = fmt(v, inp.dataset.u === '°' ? '°' : 'mm');
    }
    const r = getPlan(state);
    const btn = body.querySelector('[data-preop-plan]'); if (btn) btn.disabled = !r.plan;
    const hint = document.getElementById('preopHint');
    if (hint) {
      const names = r.plan ? Object.keys(r.plan).map((k) => PROC_DEFS[k].tag).join(' + ') : '';
      hint.textContent = r.plan ? `方案：${names}` : r.locked ? '该方案需要的术式仅在完整版提供。' : '当前为正常骨骼位置，无需矫正。';
    }
  }
  function render() {
    if (tab === 'preop') { body.innerHTML = preopHTML(); sync(); return; }
    const g = GROUPS.find((x) => x.id === tab);
    body.innerHTML = `
      <section class="intro">
        <p>${esc(g.desc)}</p>
        <div class="row"><button class="btn primary" data-group-play>演示全流程</button><button class="btn" data-group-reset>复位本组</button></div>
      </section>` + g.procs.map(cardHTML).join('');
    sync();
  }

  function setTab(id) {
    tab = id;
    for (const b of tabs.querySelectorAll('.tab')) b.setAttribute('aria-selected', b.dataset.tab === id ? 'true' : 'false');
    render();
    app.onTab && app.onTab(id);
  }

  body.addEventListener('input', (e) => {
    const t = e.target;
    if (t.matches('input[data-preop]')) { app.onPreop(t.dataset.preop, parseFloat(t.value)); return; }
    if (t.matches('input[type=range][data-proc]')) { app.onParam(t.dataset.proc, t.dataset.key, parseFloat(t.value)); syncCard(t.dataset.proc); }
  });
  body.addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches('input[data-on]')) app.onToggle(t.dataset.proc, t.checked);
    else if (t.matches('input[data-tkey]')) app.onParam(t.dataset.proc, t.dataset.tkey, t.checked ? 1 : 0);
  });
  body.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-play')) app.onPlay(b.dataset.proc);
    else if (b.dataset.stage) app.onStage(b.dataset.proc, +b.dataset.stage);
    else if (b.hasAttribute('data-reset')) app.onResetProc(b.dataset.proc);
    else if (b.hasAttribute('data-preop-plan')) app.onPlan();
    else if (b.hasAttribute('data-preop-reset')) app.onPreset('normal');
    else if (b.hasAttribute('data-group-play')) app.onGroupPlay(tab);
    else if (b.hasAttribute('data-group-reset')) app.onGroupReset(tab);
  });

  function syncCard(k) {
    const card = document.getElementById(`proc-${k}`); if (!card) return;
    const st = state.procs[k], d = PROC_DEFS[k];
    card.dataset.on = st.on ? 'true' : 'false';
    const sw = document.getElementById(`on-${k}`); if (sw) sw.checked = st.on;
    for (const q of d.params) {
      const inp = document.getElementById(`${k}-${q.k}`); const out = document.getElementById(`${k}-${q.k}-out`);
      if (!inp) continue;
      if (document.activeElement !== inp && parseFloat(inp.value) !== st.p[q.k]) inp.value = st.p[q.k];
      const span = q.max - q.min; const pv = ((st.p[q.k] - q.min) / span) * 100; const p0 = ((Math.max(q.min, Math.min(q.max, 0)) - q.min) / span) * 100;
      inp.style.setProperty('--a', Math.min(pv, p0) + '%'); inp.style.setProperty('--b', Math.max(pv, p0) + '%');
      out.textContent = fmt(st.p[q.k], q.u);
    }
    for (const t of d.toggles || []) { const c = document.getElementById(`${k}-${t.k}`); if (c) c.checked = !!st.p[t.k]; }
    const stageNow = st.on ? Math.floor(st.prog + 1e-3) : 0;
    for (const b of card.querySelectorAll('[data-stage]')) b.setAttribute('aria-pressed', st.on && +b.dataset.stage === Math.max(1, Math.min(4, stageNow)) ? 'true' : 'false');
  }

  function sync() {
    if (tab === 'preop') syncPreop();
    else for (const k of GROUPS.find((x) => x.id === tab).procs) syncCard(k);
    for (const b of $('toggles').querySelectorAll('[data-toggle]')) b.setAttribute('aria-pressed', app.viewFlag(b.dataset.toggle) ? 'true' : 'false');
    sel.value = state.preset;
    $('planBtn').disabled = !getPlan(state).plan;
  }

  let activeView = 'oblique';
  function setActiveView(name) {
    if (name) activeView = name;
    for (const b of $('views').querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', b.dataset.view === name ? 'true' : 'false');
  }

  setTab('big');
  return { sync, setTab, setActiveView, get tab() { return tab; }, get activeView() { return activeView; } };
}
