(() => {
'use strict';

/* ======================= constants & helpers ======================= */

const MAX_LETTERS = 12;
const PAGES = 4, PER_PAGE = 8;
const STORE = 'kotodama-workshop-v2';
const LIST_STEP = 150;

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s || '').toUpperCase().replace(/[^A-Z]/g, '');
const numOrNull = v => (v === '' || v == null || isNaN(Number(v))) ? null : Number(v);
const signed = n => n == null ? '?' : (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n);
const has = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k) && o[k] !== undefined;

const ELEMENTS = ['fire', 'water', 'wind', 'lightning', 'light', 'dark'];
const OPPOSITE = { fire: 'water', water: 'fire', wind: 'lightning', lightning: 'wind', light: 'dark', dark: 'light' };
const EL_LABEL = { fire: 'Fire', water: 'Water', wind: 'Wind', lightning: 'Lightning', light: 'Light', dark: 'Dark', void: 'Void', earth: 'Earth', none: '—' };
const FIXED = new Set(['Lethal', 'Annihilator', 'Suicide annihilator', 'Suicide restorator', 'Unknown magic', 'Purifies pollution']);
const RANGE_LOCKED = new Set(['Light damage, autoheal', 'Madness status', 'Cancel magical status', 'Auto-restore', 'Attack cannot fail',
  'Absorbs HP', 'Absorbs MP', 'To escape a fight', 'Resurrection', 'Purifies pollution', '-']);
const LEVEL_LABEL = ['weak', 'normal', 'strong'];
const SRC = window.RUDRA_KNOWN.sources;

/* ======================= dictionary ======================= */

function elementOf(desc) {
  let m = desc.match(/^(Fire|Water|Wind|Lightning|Light|Dark)\b/);
  if (m) return m[1].toLowerCase();
  m = desc.match(/^Defense vs (\w+)/);
  if (m) return m[1].toLowerCase();
  if (desc === 'Void damage') return 'void';
  if (desc === 'Earth damage') return 'earth';
  return 'none';
}
function kindOf(desc) {
  if (FIXED.has(desc)) return 'fixed';
  if (desc === 'Restores HP') return 'heal';
  if (/^(Fire|Water|Wind|Lightning|Light|Dark), \w+ status$/.test(desc) || desc === 'Light damage, autoheal') return 'status';
  if (/ damage$/.test(desc)) return 'damage';
  return 'support';
}

const WORDS = (() => {
  const W = window.RUDRA_WORDS;
  return W.rows.split(';').map(r => {
    const [name, mp, d, anim, type, t] = r.split(',');
    const desc = W.descs[+d], target = W.targets[+t];
    const element = elementOf(desc), kind = kindOf(desc);
    const a = +anim, ty = +type;
    const rank = (kind === 'damage' || kind === 'status') && a < 64 && a % 8 <= 5 ? a % 8 : null;
    return {
      name, mp: +mp, desc, anim: a, type: ty, target, element, kind,
      iel: ELEMENTS.includes(element) && kind !== 'support' ? element : 'none',
      multi: /^(Multiple|Everyone)/.test(target),
      everyone: target === 'Everyone',
      rank, level: (ty >> 6) & 3,
      rangeLocked: RANGE_LOCKED.has(desc) || target === 'Everyone' || kind === 'fixed',
    };
  });
})();
const MAP = new Map(WORDS.map(w => [w.name, w]));
const MAX_WORD = Math.max(...WORDS.map(w => w.name.length));

/* Reads a mantra the way the game does: from the end, longest word first. */
function parse(str) {
  const s = norm(str).slice(0, MAX_LETTERS);
  const out = [];
  let end = s.length;
  while (end > 0) {
    let found = null;
    for (let len = Math.min(end, MAX_WORD); len >= 1; len--) {
      const sub = s.slice(end - len, end);
      if (MAP.has(sub)) { found = sub; break; }
    }
    if (!found) found = s[end - 1];
    out.unshift({ name: found, start: end - found.length });
    end -= found.length;
  }
  return out;
}

/* ======================= state ======================= */

function defaultState() {
  return {
    tab: 'builder', mode: 'all', current: '', label: '', int: '',
    pool: {}, found: {}, measured: {},
    grimoire: Array(PAGES * PER_PAGE).fill(null), page: 0,
  };
}
function sanitize(s) {
  const d = defaultState();
  const o = { ...d, ...(s && typeof s === 'object' ? s : {}) };
  for (const k of ['pool', 'found', 'measured'])
    if (!o[k] || typeof o[k] !== 'object' || Array.isArray(o[k])) o[k] = {};
  const g = Array.isArray(o.grimoire) ? o.grimoire : [];
  o.grimoire = Array.from({ length: PAGES * PER_PAGE }, (_, i) =>
    g[i] && typeof g[i].mantra === 'string' && norm(g[i].mantra) ? { mantra: norm(g[i].mantra).slice(0, MAX_LETTERS), label: String(g[i].label || '') } : null);
  o.current = norm(o.current).slice(0, MAX_LETTERS);
  o.label = String(o.label || '');
  o.int = numOrNull(o.int) ?? '';
  if (!['all', 'pool'].includes(o.mode)) o.mode = 'all';
  o.page = Math.min(PAGES - 1, Math.max(0, o.page | 0));
  return o;
}
function loadState() {
  try { const raw = localStorage.getItem(STORE); if (raw) return sanitize(JSON.parse(raw)); } catch (e) { /* ignore */ }
  return defaultState();
}
let state = loadState();
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { toast('Could not save to this browser.'); } };
const inPool = name => !!state.pool[name];
const poolSize = () => Object.keys(state.pool).filter(k => MAP.has(k)).length;

/* ======================= prefix / root data ======================= */

function prefixInfo(name) {
  const w = MAP.get(name);
  const k = window.RUDRA_KNOWN.prefix[name] || {};
  const u = state.measured[name] || {};
  const pick = (f, dflt, dsrc) => has(u, f) ? { v: u[f], src: 'user' } : has(k, f) ? { v: k[f], src: k.src } : { v: dflt, src: dsrc };
  const el = w ? w.iel : 'none';
  return {
    mp: pick('mp', null, 'unknown'),
    power: pick('power', null, 'unknown'),
    element: pick('element', el, 'assumed'),
    grant: pick('grant', el !== 'none', 'assumed'),
    range: pick('range', w ? (w.multi ? 'multi' : 'single') : null, 'assumed'),
    effect: k.effect || null,
    note: k.note || '',
  };
}
function rootPower(name) {
  const u = state.measured[name];
  if (u && has(u, 'rootPower')) return { v: u.rootPower, src: 'user' };
  const k = window.RUDRA_KNOWN.root[name];
  if (k) return { v: k.power, src: k.src };
  return { v: null, src: 'unknown' };
}
const prefixKnown = name => { const p = prefixInfo(name); return p.mp.v != null || p.power.v != null; };

/* ======================= calculation ======================= */

function compute(mantra) {
  const parts = parse(mantra);
  if (!parts.length) return null;
  const root = MAP.get(parts[parts.length - 1].name);
  const rp = rootPower(root.name);
  const st = {
    mp: root.mp, pa: rp.v == null ? 1 : 0, pb: rp.v == null ? 0 : rp.v,
    iel: root.iel, element: root.element, multi: root.multi, kind: root.kind,
    fixed: root.kind === 'fixed', rangeLocked: root.rangeLocked, lethal: false,
  };
  const mpUnknown = [], powerUnknown = [], rangeAssumed = [], elementAssumed = [], repeated = [];
  const counts = {};
  const snap = () => ({ mp: st.mp, power: fmtPower(st.pa, st.pb, powerUnknown.length > 0), element: st.element, multi: st.multi });
  const steps = [{ name: root.name, role: 'Root', what: rootLabel(root), ...snap() }];

  for (let i = parts.length - 2; i >= 0; i--) {
    const name = parts[i].name;
    const info = prefixInfo(name);
    if (st.fixed) { steps.push({ name, role: 'Prefix', what: 'Ignored: the effect is fixed', ignored: true, ...snap() }); continue; }

    if (info.mp.v == null) mpUnknown.push(name); else st.mp += info.mp.v;

    const pe = info.element.v, ce = st.iel;
    const pattern = (ce === 'none' || pe === 'none') ? 4 : pe === ce ? 1 : OPPOSITE[pe] === ce ? 2 : 3;
    const P = info.power.v;
    let what;
    if (pattern === 2) {
      st.pa /= 2; st.pb = st.pa === 0 ? Math.floor(st.pb / 2) : st.pb / 2;
      what = `Opposite element: power halved`;
    } else {
      const add = P == null ? null : pattern === 3 ? Math.trunc(P / 2) : P;
      if (add == null) powerUnknown.push(name); else st.pb += add;
      what = pattern === 1 ? `Same element: ${signed(add)} power`
        : pattern === 3 ? `Other element: half power (${signed(add)})`
        : `${signed(add)} power`;
    }
    counts[name] = (counts[name] || 0) + 1;
    if (counts[name] > 1) {
      st.pa /= 2; st.pb = st.pa === 0 ? Math.floor(st.pb / 2) : st.pb / 2;
      what += ', repeated word: power halved';
      if (!repeated.includes(name)) repeated.push(name);
    }
    if (st.pa === 0 && st.pb < 0) st.pb = 0;

    if (pattern >= 3) {
      if (info.range.v && !st.rangeLocked) {
        const m = info.range.v === 'multi';
        if (info.range.src === 'assumed') rangeAssumed.push(name);
        if (m !== st.multi) { st.multi = m; what += m ? ', hits multiple' : ', single target'; }
      }
      if (info.grant.v && pe !== 'none' && pe !== st.iel) {
        if (info.grant.src === 'assumed' || info.element.src === 'assumed') elementAssumed.push(name);
        if (st.kind !== 'heal') { st.iel = pe; st.element = pe; what += `, becomes ${EL_LABEL[pe].toLowerCase()}`; }
      }
    }
    if (info.effect === 'lethal') { st.lethal = true; st.fixed = true; what += ', adds instant death'; }
    steps.push({ name, role: 'Prefix', what, pattern, ...snap() });
  }

  const r = {
    parts, root, steps, mpUnknown, powerUnknown, rangeAssumed, elementAssumed, repeated,
    mp: Math.max(1, st.mp), mpRaw: st.mp, pa: st.pa, pb: st.pb,
    element: st.element, multi: st.multi, lethal: st.lethal, kind: st.kind,
    letters: parts.reduce((n, p) => n + p.name.length, 0),
  };
  r.mpText = (mpUnknown.length ? `${r.mp} + ?` : String(r.mp));
  r.powerText = r.kind === 'fixed' || r.lethal ? '—' : fmtPower(r.pa, r.pb, powerUnknown.length > 0);
  r.targetText = targetText(r);
  r.effectText = effectText(r);
  r.warnings = warnings(r);
  return r;
}

function fmtPower(pa, pb, unknownBits) {
  let s;
  if (pa === 0) s = String(Math.max(0, Math.floor(pb)));
  else {
    const b = Math.round(pb * 10) / 10;
    s = (pa === 1 ? 'R' : `R/${Math.round(1 / pa)}`) + (b ? ` ${b > 0 ? '+' : '−'} ${Math.abs(b)}` : '');
  }
  return unknownBits ? s + ' + ?' : s;
}
function rootLabel(w) {
  return `${w.desc} · ${w.mp} MP · ${w.multi ? 'multiple' : 'single'}${w.rank != null ? ` · rank ${w.rank}, ${LEVEL_LABEL[w.level]}` : ''}`;
}
function targetText(r) {
  const t = r.root.target;
  if (r.root.everyone) return 'Everyone (both sides)';
  const side = /Party/.test(t) ? ' ally' : /Enemy/.test(t) ? ' enemy' : '';
  if (r.multi) return side ? `All${side === ' ally' ? ' allies' : ' enemies'}` : 'Multiple';
  return side ? `One${side}` : 'Single';
}
function effectText(r) {
  if (r.lethal) return 'Instant death';
  const w = r.root;
  if (r.kind === 'damage') return `${EL_LABEL[r.element] || 'Void'} damage`;
  if (r.kind === 'heal') return 'Restores HP';
  if (w.desc === 'Magic defense up' && ELEMENTS.includes(r.element)) return `Magic defense up + halves ${EL_LABEL[r.element].toLowerCase()} damage`;
  if (r.kind === 'status' && r.element !== w.element && ELEMENTS.includes(r.element)) return `${EL_LABEL[r.element]} damage (${w.desc.split(', ')[1]})`;
  return w.desc;
}
function warnings(r) {
  const out = [];
  for (const k of ['mpUnknown', 'powerUnknown', 'rangeAssumed', 'elementAssumed']) r[k] = [...new Set(r[k])];
  if (r.root.kind === 'fixed' && r.parts.length > 1) out.push(`${r.root.name} has a fixed effect: the prefixes do nothing, not even change the MP.`);
  if (r.mpUnknown.length) out.push(`Prefix MP unknown for ${r.mpUnknown.join(', ')}. Measure it in the Lab (takes seconds: just enscribe it).`);
  if (r.powerUnknown.length && r.kind !== 'fixed') out.push(`Prefix power unknown for ${r.powerUnknown.join(', ')}.`);
  if (r.pa !== 0 && r.kind !== 'fixed' && !r.lethal) out.push(`R = ${r.root.name}'s own power, which isn't known.`);
  if (r.rangeAssumed.length) out.push(`Targets are a guess: ${r.rangeAssumed.join(', ')} assumed to set targets like ${r.rangeAssumed.length > 1 ? 'they do' : 'it does'} as a root.`);
  if (r.elementAssumed.length) out.push(`Element is a guess: ${r.elementAssumed.join(', ')} assumed to pass on ${r.elementAssumed.length > 1 ? 'their' : 'its'} element.`);
  if (r.repeated.length) out.push(`${r.repeated.join(', ')} appears more than once: each repeat halves the power.`);
  if (r.mpRaw < 1 && !r.mpUnknown.length) out.push('MP would go below 1, so it costs 1.');
  return out;
}

/* ======================= rendering helpers ======================= */

function mpTag(n) { return n == null ? '?' : signed(n); }
function wordLine(w) {
  return `${w.mp} MP · ${esc(w.desc)} · ${w.multi ? 'multiple' : 'single'}${w.rank != null ? ` · rank ${w.rank}` : ''}`;
}
function prefixLine(name) {
  const p = prefixInfo(name);
  if (p.mp.v == null && p.power.v == null) return '<span class="muted">prefix: not measured</span>';
  const bits = [`${mpTag(p.mp.v)} MP`, `${mpTag(p.power.v)} power`];
  if (p.range.src !== 'assumed' && p.range.v) bits.push(p.range.v === 'multi' ? 'makes multiple' : 'makes single');
  if (p.effect === 'lethal') bits.push('instant death');
  return `prefix: ${bits.join(' · ')}`;
}
function segClass(i, n) { return i === n - 1 ? 'root' : (i % 2 ? 'pre-b' : 'pre-a'); }

let toastTimer = null;
function toast(msg, actionLabel, action) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${actionLabel ? `<button type="button">${esc(actionLabel)}</button>` : ''}`;
  t.hidden = false;
  if (actionLabel) $('button', t).onclick = () => { action(); t.hidden = true; };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, actionLabel ? 6000 : 3000);
}

/* ======================= tabs ======================= */

const TABS = ['builder', 'grimoire', 'dictionary', 'lab', 'help'];
function showTab(name) {
  if (!TABS.includes(name)) name = 'builder';
  state.tab = name; save();
  $$('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  $$('.tab').forEach(s => s.classList.toggle('active', s.id === 'tab-' + name));
  render();
}
function render() {
  ({ builder: renderBuilder, grimoire: renderGrimoire, dictionary: renderDictionary, lab: renderLab, help: () => {} })[state.tab]();
}

/* ======================= builder ======================= */

function setMantra(s) {
  state.current = norm(s).slice(0, MAX_LETTERS);
  save(); renderBuilder();
}

function renderBuilder() {
  const inp = $('#mantraIn');
  if (inp.value !== state.current) inp.value = state.current;
  if (document.activeElement !== $('#labelIn')) $('#labelIn').value = state.label;
  $$('#modeSeg button').forEach(b => b.classList.toggle('active', b.dataset.mode === state.mode));
  $('#poolCount').textContent = `(${poolSize()})`;

  const r = state.current ? compute(state.current) : null;
  const parts = r ? r.parts : [];

  // letter boxes
  let html = '';
  const segOf = [];
  parts.forEach((p, i) => { for (const ch of p.name) segOf.push({ ch, cls: segClass(i, parts.length) }); });
  for (let i = 0; i < MAX_LETTERS; i++) {
    const l = segOf[i];
    html += l ? `<span class="box ${l.cls}">${l.ch}</span>` : '<span class="box"></span>';
  }
  $('#letters').innerHTML = html;

  // chips
  $('#chips').innerHTML = parts.map((p, i) => {
    const w = MAP.get(p.name);
    const isRoot = i === parts.length - 1;
    const pi = isRoot ? null : prefixInfo(p.name);
    const sub = isRoot ? `root · ${w.mp} MP` : `prefix · ${mpTag(pi.mp.v)} MP`;
    return `<span class="chip ${segClass(i, parts.length)}${inPool(p.name) ? '' : ' notpool'}">
      <button type="button" class="chip-main" data-word="${p.name}" title="Details">${p.name}<small>${sub}</small></button>
      <button type="button" class="chip-x" data-remove="${i}" aria-label="Remove ${p.name}">×</button></span>`;
  }).join('') + (parts.length ? `<span class="muted small readnote">Read right to left: the last word is the root.</span>` : '');

  renderPicker();
  renderResult(r);
}

function renderResult(r) {
  const box = $('#result');
  if (!r) {
    box.innerHTML = `<p class="muted">Type a mantra above, or add words from the list. The game reads it from the end, taking the longest word it knows each time.</p>`;
    return;
  }
  const notPool = r.parts.filter(p => !inPool(p.name)).map(p => p.name);
  const intVal = numOrNull(state.int);
  let dmg = '';
  if (r.pa === 0 && !r.powerUnknown.length && r.kind !== 'fixed' && !r.lethal && (r.kind === 'damage' || r.kind === 'status')) {
    const mult = r.multi && !r.root.everyone ? 0.75 : 1;
    const base = (intVal ?? 0) + 4 * r.pb;
    dmg = intVal != null
      ? `≈ ${Math.floor(base * mult)} before the target's magic defense and elements`
      : `≈ (INT + ${4 * r.pb})${mult !== 1 ? ' × 0.75' : ''} before magic defense and elements`;
  } else if (r.kind === 'heal' && r.pa === 0 && !r.powerUnknown.length) {
    dmg = `heals kindness + ${r.pb}`;
  }
  box.innerHTML = `
    <div class="word">${r.parts.map((p, i) => `<span class="${segClass(i, r.parts.length)}">${p.name}</span>`).join('<span class="sep">·</span>')}</div>
    <div class="stats">
      <div><span>MP</span><b>${esc(r.mpText)}</b></div>
      <div><span>Power</span><b>${esc(r.powerText)}</b></div>
      <div><span>Targets</span><b>${esc(r.targetText)}${r.rangeAssumed.length ? '<i class="q">?</i>' : ''}</b></div>
      <div><span>Effect</span><b>${esc(r.effectText)}${r.elementAssumed.length ? '<i class="q">?</i>' : ''}</b></div>
    </div>
    ${dmg ? `<p class="desc">Damage: ${esc(dmg)}. <label class="intl">Caster INT <input id="intIn" type="number" inputmode="numeric" value="${esc(state.int)}" placeholder="?"></label></p>` : ''}
    ${r.warnings.length ? `<ul class="warnings">${r.warnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
    <details class="breakdown" open><summary>Step by step (the order the game applies them)</summary>
      <table><thead><tr><th>Word</th><th>What it does</th><th class="num">MP</th><th class="num">Power</th><th>Result</th></tr></thead><tbody>
      ${r.steps.map(s => `<tr class="${s.ignored ? 'ign' : ''}"><td class="mono">${s.name}<small>${s.role}</small></td><td>${esc(s.what)}</td><td class="num">${s.mp}${r.mpUnknown.includes(s.name) ? '+?' : ''}</td><td class="num">${esc(s.power)}</td><td>${esc(EL_LABEL[s.element] || s.element)} · ${s.multi ? 'multi' : 'single'}</td></tr>`).join('')}
      </tbody></table>
    </details>
    ${notPool.length ? `<p class="row-actions"><button type="button" id="poolAdd">Add ${esc(notPool.join(', '))} to my pool</button></p>` : ''}`;
}

let pickQ = '';
function searchWords(q, { limit = 40, poolOnly = false } = {}) {
  const nq = norm(q), lq = q.trim().toLowerCase();
  let list = WORDS.filter(w => !poolOnly || inPool(w.name));
  if (!lq) return list.slice(0, limit);
  const a = [], b = [], c = [];
  for (const w of list) {
    if (nq && w.name.startsWith(nq)) a.push(w);
    else if (nq && w.name.includes(nq)) b.push(w);
    else if (w.desc.toLowerCase().includes(lq) || (EL_LABEL[w.element] || '').toLowerCase() === lq) c.push(w);
  }
  a.sort((x, y) => x.name.length - y.name.length || x.name.localeCompare(y.name));
  return [...a, ...b, ...c].slice(0, limit);
}
function renderPicker() {
  const poolOnly = state.mode === 'pool';
  const list = searchWords(pickQ, { poolOnly });
  const room = MAX_LETTERS - state.current.length;
  $('#pickList').innerHTML = list.length ? list.map(w => `
    <div class="pick">
      <button type="button" class="pick-name" data-word="${w.name}">${w.name}</button>
      <div class="pick-info"><div>${wordLine(w)}</div><div class="small">${prefixLine(w.name)}</div></div>
      <div class="pick-btns">
        <button type="button" data-front="${w.name}" ${w.name.length > room ? 'disabled' : ''} title="Add in front (as a prefix)">+ front</button>
        <button type="button" data-end="${w.name}" ${w.name.length > room ? 'disabled' : ''} title="Add at the end (becomes the root)">+ end</button>
      </div>
    </div>`).join('')
    : `<p class="muted">${poolOnly ? 'No words in your pool match. Switch to "All words", or add words from the Dictionary.' : 'No words match.'}</p>`;
}

/* ======================= grimoire ======================= */

function pageTabsHTML(active) {
  let html = '';
  for (let p = 0; p < PAGES; p++) {
    const used = state.grimoire.slice(p * PER_PAGE, (p + 1) * PER_PAGE).filter(Boolean).length;
    html += `<button type="button" data-page="${p}" class="${p === active ? 'active' : ''}">Page ${p + 1} <small>${used}/${PER_PAGE}</small></button>`;
  }
  return html;
}
function renderGrimoire() {
  $('#gPages').innerHTML = pageTabsHTML(state.page);
  let html = '';
  for (let s = 0; s < PER_PAGE; s++) {
    const idx = state.page * PER_PAGE + s;
    const e = state.grimoire[idx];
    if (!e) {
      html += `<div class="gslot empty"><div class="gnum">${s + 1}</div><div class="gbody"><div class="muted">Empty</div></div>
        <div class="gact"><button type="button" data-act="write" data-idx="${idx}">Write current mantra here</button></div></div>`;
      continue;
    }
    const r = compute(e.mantra);
    html += `<div class="gslot"><div class="gnum">${s + 1}</div>
      <div class="gbody"><div class="gword">${r.parts.map((p, i) => `<span class="${segClass(i, r.parts.length)}">${p.name}</span>`).join('')}</div>
        ${e.label ? `<div class="glabel">${esc(e.label)}</div>` : ''}
        <div class="gmeta">${esc(`${r.mpText} MP · ${r.effectText} · ${r.targetText}${r.powerText !== '—' ? ` · power ${r.powerText}` : ''}`)}</div>
      </div>
      <div class="gact">
        <button type="button" data-act="load" data-idx="${idx}">Open</button>
        <button type="button" data-act="up" data-idx="${idx}" aria-label="Move up" ${idx === 0 ? 'disabled' : ''}>↑</button>
        <button type="button" data-act="down" data-idx="${idx}" aria-label="Move down" ${idx === PAGES * PER_PAGE - 1 ? 'disabled' : ''}>↓</button>
        <button type="button" data-act="clear" data-idx="${idx}" aria-label="Erase" class="danger">✕</button>
      </div></div>`;
  }
  $('#gSlots').innerHTML = html;
}
function writeSlot(idx) {
  if (!state.current) { toast('The builder is empty: build a mantra first.'); return false; }
  const prev = state.grimoire[idx];
  state.grimoire[idx] = { mantra: state.current, label: state.label.trim() };
  save(); render();
  const where = `page ${Math.floor(idx / PER_PAGE) + 1}, slot ${idx % PER_PAGE + 1}`;
  toast(prev ? `Replaced ${where}.` : `Written to ${where}.`, prev ? 'Undo' : null, () => { state.grimoire[idx] = prev; save(); render(); });
  return true;
}
let dlgPage = 0;
function openSaveDialog() {
  if (!state.current) { toast('The builder is empty: build a mantra first.'); return; }
  dlgPage = state.page;
  $('#saveWhat').textContent = state.current + (state.label.trim() ? ` (${state.label.trim()})` : '');
  renderSaveDialog();
  $('#saveDlg').showModal();
}
function renderSaveDialog() {
  $('#dlgPages').innerHTML = pageTabsHTML(dlgPage);
  let html = '';
  for (let s = 0; s < PER_PAGE; s++) {
    const idx = dlgPage * PER_PAGE + s, e = state.grimoire[idx];
    html += `<button type="button" data-idx="${idx}" class="${e ? 'taken' : ''}"><b>${s + 1}</b> ${e ? esc(e.mantra) : '<span class="muted">empty</span>'}</button>`;
  }
  $('#dlgSlots').innerHTML = html;
}

/* ======================= dictionary ======================= */

let dShown = LIST_STEP;
function dictFiltered() {
  const q = $('#dQ').value, el = $('#dEl').value, kind = $('#dKind').value, tg = $('#dTarget').value, show = $('#dShow').value, sort = $('#dSort').value;
  let list = q.trim() ? searchWords(q, { limit: Infinity }) : WORDS.slice();
  list = list.filter(w =>
    (!el || w.element === el) && (!kind || w.kind === kind) &&
    (!tg || (tg === 'multi') === w.multi) &&
    (!show || (show === 'pool' ? inPool(w.name) : prefixKnown(w.name))));
  const cmp = {
    name: null,
    mp: (a, b) => a.mp - b.mp || a.name.localeCompare(b.name),
    rank: (a, b) => (b.rank ?? -1) - (a.rank ?? -1) || b.level - a.level || a.mp - b.mp,
    len: (a, b) => a.name.length - b.name.length || a.name.localeCompare(b.name),
  }[sort];
  if (cmp) list.sort(cmp);
  return list;
}
function renderDictionary() {
  const list = dictFiltered();
  $('#dSummary').textContent = `${list.length} of ${WORDS.length} words · ${poolSize()} in your pool · prefix data known for ${WORDS.filter(w => prefixKnown(w.name)).length}`;
  $('#dList').innerHTML = list.slice(0, dShown).map(w => `
    <div class="drow${inPool(w.name) ? ' in' : ''}">
      <label class="check"><input type="checkbox" data-pool="${w.name}" ${inPool(w.name) ? 'checked' : ''}><span class="sr">In my pool</span></label>
      <button type="button" class="dname el-${w.element}" data-word="${w.name}">${w.name}</button>
      <div class="dinfo"><div>${wordLine(w)}</div><div class="small">${prefixLine(w.name)}${state.found[w.name] ? ` · <span class="found">found: ${esc(state.found[w.name])}</span>` : ''}</div></div>
    </div>`).join('') || '<p class="muted">Nothing matches.</p>';
  $('#dMore').hidden = list.length <= dShown;
}

/* ----- word dialog ----- */
let dlgWord = null;
function openWord(name) {
  const w = MAP.get(name); if (!w) return;
  dlgWord = name;
  const p = prefixInfo(name), rp = rootPower(name);
  const f = $('#wordForm');
  $('#wordDlgTitle').textContent = name;
  const srcOf = s => s === 'user' ? 'your measurement' : s === 'assumed' ? 'assumed' : s === 'unknown' ? 'unknown' : (SRC[s] || s);
  $('#wordInfo').innerHTML = `
    <p><b>As the root:</b> ${wordLine(w)}${w.rank != null ? ` (${LEVEL_LABEL[w.level]} graphic)` : ''}. Targets: ${esc(w.target)}.</p>
    <p class="small muted">Prefix values: MP ${srcOf(p.mp.src)} · power ${srcOf(p.power.src)} · element ${srcOf(p.element.src)} · targets ${srcOf(p.range.src)}${p.note ? ` · ${esc(p.note)}` : ''}</p>
    <div class="row-actions">
      <button type="button" data-dlg-front ${name.length > MAX_LETTERS - state.current.length ? 'disabled' : ''}>Add to front of mantra</button>
      <button type="button" data-dlg-end ${name.length > MAX_LETTERS - state.current.length ? 'disabled' : ''}>Add to end of mantra</button>
      <button type="button" data-dlg-lab>Measure in Lab</button>
    </div>`;
  f.mp.value = p.mp.v ?? ''; f.power.value = p.power.v ?? '';
  f.element.value = p.element.v; f.grant.value = String(!!p.grant.v); f.range.value = p.range.v || '';
  f.rootPower.value = rp.v ?? '';
  f.found.value = state.found[name] || '';
  f.pool.checked = inPool(name);
  f._orig = { element: f.element.value, grant: f.grant.value, range: f.range.value };
  $('#wordSrc').textContent = state.measured[name] ? 'Your own values are saved for this word.' : '';
  $('#wordReset').hidden = !state.measured[name];
  $('#wordDlg').showModal();
}
function saveWord(ev) {
  ev.preventDefault();
  const f = $('#wordForm'), name = dlgWord;
  const before = prefixInfo(name), rpBefore = rootPower(name);
  const m = { ...(state.measured[name] || {}) };
  const setNum = (field, val, prev) => {
    const v = numOrNull(val);
    if (v !== prev.v) { if (v == null) delete m[field]; else m[field] = v; }
  };
  setNum('mp', f.mp.value, before.mp);
  setNum('power', f.power.value, before.power);
  setNum('rootPower', f.rootPower.value, rpBefore);
  if (f.element.value !== f._orig.element) m.element = f.element.value;
  if (f.grant.value !== f._orig.grant) m.grant = f.grant.value === 'true';
  if (f.range.value !== f._orig.range) m.range = f.range.value || null;
  if (Object.keys(m).length) state.measured[name] = { ...m, date: m.date || new Date().toISOString().slice(0, 10) };
  else delete state.measured[name];
  const found = f.found.value.trim();
  if (found) state.found[name] = found; else delete state.found[name];
  if (f.pool.checked) state.pool[name] = true; else delete state.pool[name];
  save(); $('#wordDlg').close(); render();
  toast(`${name} saved.`);
}

/* ======================= lab ======================= */

const MP_ROOTS = ['IGTEUM', 'KIRA', 'JIN', 'GOD', 'IGTIO', 'IGREX', 'LEF', 'IG'];
const HEAL_ROOTS = ['LEF', 'LEFLUS', 'MEGAMI'];
function cleanTest(word, roots) {
  for (const root of roots) {
    const s = word + root;
    if (s.length > MAX_LETTERS) continue;
    const p = parse(s);
    if (p.length === 2 && p[0].name === word && p[1].name === root) return root;
  }
  return null;
}
let labWord = '';
function renderLab() {
  const inp = $('#labWord');
  if (document.activeElement !== inp) inp.value = labWord;
  const body = $('#labBody');
  const w = MAP.get(labWord);
  if (!labWord) body.innerHTML = '<p class="muted">Type a word from the dictionary.</p>';
  else if (!w) body.innerHTML = `<p class="muted">${esc(labWord)} isn't a dictionary word. The game would read it as ${esc(parse(labWord).map(p => p.name).join(' + '))}.</p>`;
  else {
    const mpRoot = cleanTest(labWord, MP_ROOTS), healRoot = cleanTest(labWord, HEAL_ROOTS);
    const p = prefixInfo(labWord);
    const mr = mpRoot && MAP.get(mpRoot);
    body.innerHTML = `
      <p class="small muted">${wordLine(w)} · currently: ${prefixLine(labWord)}</p>
      <div class="labstep">
        <h4>1 · MP (no battle needed)</h4>
        ${mpRoot ? `<p>Enscribe <b class="mono">${labWord}${mpRoot}</b>. ${mpRoot} alone costs ${mr.mp} MP. What MP does the menu show?</p>
          <label class="field inline-f">MP shown <input id="labMp" type="number" inputmode="numeric" min="1" max="99"></label>
          <p class="calc" id="labMpOut"></p>`
          : `<p class="muted">${labWord} merges with every test root (or is too long), so it can't be measured this way.</p>`}
      </div>
      <div class="labstep">
        <h4>2 · Power (healing test)</h4>
        ${healRoot ? `<p>Hurt an ally well below max HP. Have the <b>same character</b> cast <b class="mono">${healRoot}</b> and note the HP restored, then cast <b class="mono">${labWord}${healRoot}</b> on the same ally. Healing has no randomness, so the difference is ${labWord}'s prefix power.</p>
          <div class="inline-fields"><label class="field inline-f">${healRoot} healed <input id="labH0" type="number" inputmode="numeric"></label>
          <label class="field inline-f">${labWord}${healRoot} healed <input id="labH1" type="number" inputmode="numeric"></label></div>
          <p class="calc" id="labPwOut"></p>`
          : `<p class="muted">${labWord} merges with the healing words, so it can't be measured this way.</p>`}
        <p class="small muted">If the prefix lowers power, healing can't drop below the caster's kindness, so very negative values may read too high.</p>
      </div>
      <div class="row-actions"><button type="button" class="primary" id="labSave">Save measurement</button>
        <button type="button" id="labOpen">Edit all values</button></div>`;
    body._roots = { mpRoot, healRoot, cur: p };
  }
  renderLabLog();
}
function labValues() {
  const { mpRoot, healRoot } = $('#labBody')._roots || {};
  const mpShown = numOrNull($('#labMp')?.value), h0 = numOrNull($('#labH0')?.value), h1 = numOrNull($('#labH1')?.value);
  const out = {};
  if (mpRoot && mpShown != null) out.mp = mpShown - MAP.get(mpRoot).mp;
  if (healRoot && h0 != null && h1 != null) out.power = h1 - h0;
  if (out.mp != null && mpShown === 1) out.mpFloor = true;
  return out;
}
function updateLabCalc() {
  const v = labValues();
  const mo = $('#labMpOut'), po = $('#labPwOut');
  if (mo) mo.textContent = v.mp != null ? `${labWord} as a prefix: ${signed(v.mp)} MP${v.mpFloor ? ' (the menu showed 1, the minimum, so the real value may be lower)' : ''}` : '';
  if (po) po.textContent = v.power != null ? `${labWord} as a prefix: ${signed(v.power)} power` : '';
}
function renderLabLog() {
  const names = Object.keys(state.measured).filter(n => MAP.has(n)).sort();
  $('#labLog').innerHTML = names.length ? `<table class="logt"><thead><tr><th>Word</th><th class="num">MP</th><th class="num">Power</th><th>Other</th><th>Date</th><th></th></tr></thead><tbody>
    ${names.map(n => { const m = state.measured[n]; return `<tr><td class="mono"><button type="button" class="linkish" data-word="${n}">${n}</button></td>
      <td class="num">${has(m, 'mp') ? signed(m.mp) : ''}</td><td class="num">${has(m, 'power') ? signed(m.power) : ''}</td>
      <td class="small">${[has(m, 'rootPower') ? `root power ${m.rootPower}` : '', has(m, 'range') ? `targets: ${m.range || 'no change'}` : '', has(m, 'element') ? `element: ${m.element}` : '', has(m, 'grant') ? (m.grant ? 'changes element' : "doesn't change element") : ''].filter(Boolean).join(', ')}</td>
      <td class="small muted">${esc(m.date || '')}</td>
      <td><button type="button" class="danger" data-forget="${n}" aria-label="Forget ${n}">✕</button></td></tr>`; }).join('')}
    </tbody></table>` : '<p class="muted">Nothing measured yet.</p>';
}

/* ======================= backup ======================= */

function exportBackup() {
  const blob = new Blob([JSON.stringify({ app: 'kotodama-workshop', version: 2, savedAt: new Date().toISOString(), state }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `kotodama-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function importBackup(file) {
  const rd = new FileReader();
  rd.onload = () => {
    try {
      const data = JSON.parse(rd.result);
      if (!data || data.app !== 'kotodama-workshop' || data.version !== 2 || !data.state) throw new Error('bad');
      const prev = state;
      state = sanitize(data.state); save(); showTab(state.tab);
      toast('Backup imported.', 'Undo', () => { state = prev; save(); showTab(state.tab); });
    } catch (e) { toast("That file isn't a backup from this version of Kotodama Workshop."); }
  };
  rd.readAsText(file);
}
let resetArmed = null;
function resetAll(btn) {
  if (!resetArmed) {
    btn.textContent = 'Tap again to erase everything';
    resetArmed = setTimeout(() => { resetArmed = null; btn.textContent = 'Reset everything'; }, 3500);
    return;
  }
  clearTimeout(resetArmed); resetArmed = null; btn.textContent = 'Reset everything';
  const prev = state;
  state = defaultState(); state.tab = prev.tab; save(); render();
  toast('Everything was reset.', 'Undo', () => { state = prev; save(); render(); });
}

/* ======================= events ======================= */

$$('.tabs button').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));

$('#mantraIn').addEventListener('input', e => {
  const v = norm(e.target.value).slice(0, MAX_LETTERS);
  if (e.target.value !== v) e.target.value = v;
  state.current = v; save(); renderBuilder();
});
$('#labelIn').addEventListener('input', e => { state.label = e.target.value; save(); });
$('#modeSeg').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  state.mode = b.dataset.mode; save(); renderBuilder();
  if (state.mode === 'pool' && poolSize() === 0) toast('Your pool is empty. Tick words in the Dictionary, or tap "Add … to my pool" under a mantra.');
});
$('#pickQ').addEventListener('input', e => { pickQ = e.target.value; renderPicker(); });
$('#tab-builder').addEventListener('click', e => {
  const t = e.target;
  const front = t.closest('[data-front]'), end = t.closest('[data-end]'), rm = t.closest('[data-remove]'), wd = t.closest('[data-word]');
  if (front) setMantra(front.dataset.front + state.current);
  else if (end) setMantra(state.current + end.dataset.end);
  else if (rm) {
    const parts = parse(state.current); const i = +rm.dataset.remove;
    setMantra(parts.filter((_, j) => j !== i).map(p => p.name).join(''));
  } else if (wd) openWord(wd.dataset.word);
  else if (t.id === 'poolAdd') {
    const names = parse(state.current).map(p => p.name).filter(n => !inPool(n));
    names.forEach(n => { state.pool[n] = true; }); save(); renderBuilder();
    toast(`Added ${names.join(', ')} to your pool.`, 'Undo', () => { names.forEach(n => delete state.pool[n]); save(); render(); });
  }
});
$('#tab-builder').addEventListener('input', e => {
  if (e.target.id === 'intIn') { state.int = numOrNull(e.target.value) ?? ''; save(); const pos = e.target.selectionStart; renderResult(compute(state.current)); const ni = $('#intIn'); if (ni) { ni.focus(); try { ni.setSelectionRange(pos, pos); } catch (x) { /* number inputs */ } } }
});
$('#clearBtn').addEventListener('click', () => {
  const prev = { current: state.current, label: state.label };
  state.current = ''; state.label = ''; save(); renderBuilder();
  toast('Builder cleared.', 'Undo', () => { Object.assign(state, prev); save(); renderBuilder(); });
});
$('#saveBtn').addEventListener('click', openSaveDialog);

$('#saveDlg').addEventListener('click', e => {
  if (e.target === $('#saveDlg') || e.target.closest('[data-close]')) { $('#saveDlg').close(); return; }
  const pb = e.target.closest('[data-page]');
  if (pb) { dlgPage = +pb.dataset.page; renderSaveDialog(); return; }
  const sb = e.target.closest('[data-idx]');
  if (sb && writeSlot(+sb.dataset.idx)) { state.page = dlgPage; save(); $('#saveDlg').close(); }
});

$('#gPages').addEventListener('click', e => {
  const b = e.target.closest('[data-page]'); if (!b) return;
  state.page = +b.dataset.page; save(); renderGrimoire();
});
$('#gSlots').addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const idx = +b.dataset.idx, act = b.dataset.act;
  if (act === 'write') writeSlot(idx);
  else if (act === 'load') {
    const g = state.grimoire[idx];
    state.current = g.mantra; state.label = g.label || ''; save(); showTab('builder');
  } else if (act === 'clear') {
    const prev = state.grimoire[idx];
    state.grimoire[idx] = null; save(); renderGrimoire();
    toast('Slot erased.', 'Undo', () => { state.grimoire[idx] = prev; save(); renderGrimoire(); });
  } else if (act === 'up' || act === 'down') {
    const j = act === 'up' ? idx - 1 : idx + 1;
    [state.grimoire[idx], state.grimoire[j]] = [state.grimoire[j], state.grimoire[idx]];
    state.page = Math.floor(j / PER_PAGE); save(); renderGrimoire();
  }
});

['#dQ', '#dEl', '#dKind', '#dTarget', '#dShow', '#dSort'].forEach(s => $(s).addEventListener('input', () => { dShown = LIST_STEP; renderDictionary(); }));
$('#dMore').addEventListener('click', () => { dShown += LIST_STEP; renderDictionary(); });
$('#dList').addEventListener('change', e => {
  const c = e.target.closest('[data-pool]'); if (!c) return;
  if (c.checked) state.pool[c.dataset.pool] = true; else delete state.pool[c.dataset.pool];
  save(); c.closest('.drow').classList.toggle('in', c.checked);
  $('#dSummary').textContent = $('#dSummary').textContent.replace(/\d+ in your pool/, `${poolSize()} in your pool`);
});
$('#dList').addEventListener('click', e => { const b = e.target.closest('[data-word]'); if (b) openWord(b.dataset.word); });

$('#wordForm').addEventListener('submit', saveWord);
$('#wordDlg').addEventListener('click', e => {
  const t = e.target;
  if (t === $('#wordDlg') || t.closest('[data-close]')) { $('#wordDlg').close(); return; }
  if (t.closest('[data-dlg-front]')) { $('#wordDlg').close(); state.current = (dlgWord + state.current).slice(0, MAX_LETTERS); save(); showTab('builder'); }
  else if (t.closest('[data-dlg-end]')) { $('#wordDlg').close(); state.current = (state.current + dlgWord).slice(0, MAX_LETTERS); save(); showTab('builder'); }
  else if (t.closest('[data-dlg-lab]')) { $('#wordDlg').close(); labWord = dlgWord; showTab('lab'); }
  else if (t.id === 'wordReset') {
    const name = dlgWord, prev = state.measured[name];
    delete state.measured[name]; save(); $('#wordDlg').close(); render();
    toast(`Forgot your values for ${name}.`, 'Undo', () => { state.measured[name] = prev; save(); render(); });
  }
});

$('#labWord').addEventListener('input', e => {
  const v = norm(e.target.value).slice(0, MAX_LETTERS);
  if (e.target.value !== v) e.target.value = v;
  labWord = v; renderLab();
});
$('#tab-lab').addEventListener('input', e => { if (['labMp', 'labH0', 'labH1'].includes(e.target.id)) updateLabCalc(); });
$('#tab-lab').addEventListener('click', e => {
  const t = e.target;
  if (t.id === 'labSave') {
    const v = labValues();
    if (v.mp == null && v.power == null) { toast('Enter the MP shown, or both healing numbers, first.'); return; }
    const prev = state.measured[labWord];
    const m = { ...(prev || {}) };
    if (v.mp != null) m.mp = v.mp;
    if (v.power != null) m.power = v.power;
    m.date = new Date().toISOString().slice(0, 10);
    state.measured[labWord] = m; state.pool[labWord] = true; save(); renderLab();
    toast(`Saved ${labWord}: ${v.mp != null ? signed(v.mp) + ' MP ' : ''}${v.power != null ? signed(v.power) + ' power' : ''}`.trim());
  } else if (t.id === 'labOpen') openWord(labWord);
  else if (t.closest('[data-word]')) openWord(t.closest('[data-word]').dataset.word);
  else if (t.closest('[data-forget]')) {
    const n = t.closest('[data-forget]').dataset.forget, prev = state.measured[n];
    delete state.measured[n]; save(); renderLab();
    toast(`Forgot ${n}.`, 'Undo', () => { state.measured[n] = prev; save(); renderLab(); });
  }
});

$('#exportBtn').addEventListener('click', exportBackup);
$('#importIn').addEventListener('change', e => { const f = e.target.files[0]; if (f) importBackup(f); e.target.value = ''; });
$('#resetBtn').addEventListener('click', e => resetAll(e.currentTarget));

// expose the engine for testing in the console
window.Kotodama = { parse, compute, MAP };

showTab(state.tab);
})();
