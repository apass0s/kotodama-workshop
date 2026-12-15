(() => {
'use strict';
const K = window.Kotodama;
const { MAX_LETTERS, EL, norm, compute, lookup } = K;

/* ======================= helpers ======================= */
const PAGES = 4, PER_PAGE = 8, STEP = 60;
const STORE = 'kotodama-workshop-v2';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const signed = n => (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n);
const cap = s => s[0].toUpperCase() + s.slice(1);
const lower = s => s[0].toLowerCase() + s.slice(1);

/* ======================= describing results ======================= */
const CORES = ['IG', 'AQU', 'TEO', 'TOU', 'SOA', 'SERE', 'NIHI', 'PRA', 'LEF'];
const ELEMENTAL = CORES.slice(0, 6);
const BASE = Object.fromEntries(CORES.map(c => [c, compute(c)]));
const kindOf = r => r.kind & 0x3f;

/* What the mantra does, from the game's effect id and its status/stat bits. */
function effect(r) {
  const [b0, , b2, b3, up, down] = r.bits;
  const stat = b => ({ 1: 'Strength', 2: 'Dexterity', 4: 'Speed', 8: 'Spirit' }[b & 15] || 'Stat');
  const strong = on => (on ? ' (strong)' : '');
  switch (kindOf(r)) {
    case 0x04: case 0x05: case 0x06: case 0x07: {
      const status = { 1: 'burn', 2: 'freeze', 4: 'shock', 8: 'float', 16: 'auto-heal' }[b0];
      return (r.el ? `${cap(EL[r.el])} damage` : 'Void damage') + (status ? ` + ${status}` : '');
    }
    case 0x09: case 0x0a: return 'Earth damage';
    case 0x0b: return 'Huge damage, caster falls';
    case 0x0c: return 'Instant death';
    case 0x0d: return 'Banishes (no EXP or money)';
    case 0x0e:
      if (b0 & 64) return 'Berserk';
      if (b2 & 1) return 'Physical attacks always hit';
      if (b2 & 2) return 'Attacks always critical';
      if (b3 & 2) return 'Invincible';
      return 'Support';
    case 0x0f: return `${stat(up)} up${strong(b2 & 0xa0 || b3 & 0x80)}`;
    case 0x10: return `${stat(down)} down${strong(b2 & 0x50 || b3 & 0x40)}`;
    case 0x11: return 'Revives';
    case 0x12: return 'Auto-revive';
    case 0x13: case 0x1b: return 'Restores HP';
    case 0x14: return `Defense up${strong(b3 & 0x20)}`;
    case 0x15: return `Defense down${strong(b3 & 0x10)}`;
    case 0x16: return b3 & 4 ? 'Blocks one mantra' : r.el ? `Magic defense up, halves ${EL[r.el]}` : 'Magic defense up';
    case 0x17: return 'Magic defense down';
    case 0x18: return 'Absorbs HP';
    case 0x19: return 'Absorbs MP';
    case 0x1a: return 'Huge heal, caster falls';
    case 0x1c: return 'Cures status';
    case 0x1d: return 'Cancels status and stat changes';
    case 0x1e: return 'Cures pollution';
    case 0x1f: return 'Escape';
    case 0x20: return 'Random effect';
    default: return 'No known effect';
  }
}
function targets(t) {
  const n = t & 3;
  if (n === 0) return 'Everyone';
  if (n === 3) return 'Random';
  // bits 2-3: 1x = only enemies, 01 = only allies, both = any (defaults to enemies), none = any (defaults to allies)
  const ally = !(t & 8);
  return n === 1 ? (ally ? 'One ally' : 'One enemy') : (ally ? 'All allies' : 'All enemies');
}
/* Some effects (XOL, NTE…) can't be changed: the game ignores every word in front of them */
const ignoresFront = r => r.kind >> 6 === 2;
const isDamage = r => [4, 5, 6, 7, 9, 10].includes(kindOf(r));
const isHeal = r => [0x13, 0x1b].includes(kindOf(r));
const hasPower = r => isDamage(r) || isHeal(r) || [0x0b, 0x11, 0x18, 0x19, 0x1a].includes(kindOf(r));
const plainDamage = r => kindOf(r) === 4 && !r.bits.some(x => x);
const sameEffect = (a, b) => a.kind === b.kind && a.el === b.el && a.bits.join() === b.bits.join();
const elClass = r => isHeal(r) ? 'heal' : [9, 10].includes(kindOf(r)) ? 'earth' : isDamage(r) ? (r.el ? EL[r.el] : 'void') : 'support';
/* "Nature" mantras are halved until that part of the world is purified; changing the element lifts it */
function nature(r) {
  return { 0x06: r.el === 16 && 'sky', 0x07: r.el === 2 && 'sea', 0x0a: !r.el && 'earth', 0x13: 'sky' }[kindOf(r)] || '';
}

/* ======================= components ======================= */
/* A component id is a word ("KAA") or a pair around a core ("GRAN~NA"). */
const RANK_SUFFIXES = ['LUS', 'TOME', 'REX', 'TIO', 'TEUM', 'NA', 'MEL', 'RANDE', 'NATES'];
const PAIRS = ['LAR~MEL', 'GRAN~NA'];
/* Dictionary words that are really core + affix: IGLUS -> IG, LUS */
const FRAME_WORDS = new Map();
for (const f of [...RANK_SUFFIXES.map(s => '~' + s), ...PAIRS]) for (const c of CORES) {
  const [a, b] = f.split('~'), w = a + c + b;
  if (w.length <= MAX_LETTERS && lookup(w)) FRAME_WORDS.set(w, { pieces: [a, c, b].filter(Boolean), core: c, frame: f });
}

/* Compare core+affix with the bare core over the six elemental cores; keep what most agree on. */
function consistency(make) {
  const groups = new Map();
  for (const c of ELEMENTAL) {
    const s = make(c);
    if (s.length > MAX_LETTERS) continue;
    const r = compute(s), own = r.el === BASE[c].el;
    const key = [own ? 'own' : r.el, r.kind, r.bits, r.mp, r.power, r.t].join('|');
    if (!groups.has(key)) groups.set(key, { r, own, cores: [] });
    groups.get(key).cores.push(c);
  }
  let best = null;
  for (const g of groups.values()) if (!best || g.cores.length > best.cores.length) best = g;
  if (!best) return null;
  return {
    n: best.cores.length, own: best.own, r: best.r,
    dmp: best.r.mp - BASE.IG.mp, dpow: best.r.power - BASE.IG.power,   // all six cores start at 1 MP, power 10
    except: ELEMENTAL.filter(c => make(c).length <= MAX_LETTERS && !best.cores.includes(c)),
  };
}

const lists = {};
function catalog(type) {
  if (lists[type]) return lists[type];
  const affix = (id, make, rank) => { const c = consistency(make); return c && (rank || c.n >= 4) ? { id, type, c, mp: c.dmp, power: c.dpow, rank } : null; };
  let out;
  if (type === 'core') out = CORES.map(id => ({ id, type, r: BASE[id], mp: BASE[id].mp, power: BASE[id].power }));
  else if (type === 'word') out = K.WORDS.map(w => { const r = compute(w.name); return { id: w.name, type, r, mp: r.mp, power: hasPower(r) ? r.power : 0 }; });
  else if (type === 'prefix') out = K.WORDS.filter(w => w.name.length <= MAX_LETTERS - 2).map(w => { const p = K.PRES[w.pre]; return { id: w.name, type, p, w: K.ROOTS[w.root], mp: p.mp, power: p.power }; });
  else if (type === 'suffix') out = K.WORDS.filter(w => w.name.length <= MAX_LETTERS - 2 && !CORES.includes(w.name) && !FRAME_WORDS.has(w.name) && !ignoresFront(compute(w.name))).map(w => affix(w.name, c => c + w.name, RANK_SUFFIXES.includes(w.name))).filter(Boolean);
  else out = PAIRS.map(id => { const [a, b] = id.split('~'); return affix(id, c => a + c + b, true); });
  // rank affixes that aren't dictionary words on their own (they only exist glued to a core)
  if (type === 'suffix') for (const s of RANK_SUFFIXES) if (!out.some(x => x.id === s)) out.push(affix(s, c => c + s, true));
  return (lists[type] = out);
}

/* An affix only sets how many targets there are. The side (ally or enemy) comes from the mantra's effect,
   so it's named only when the affix brings its own effect. */
const howMany = t => ['everyone', 'one target', 'all targets', 'random target'][t & 3];
function prefixText(it) {
  const { p, w } = it, f = p.flags, out = [`${signed(p.mp)} MP`, f & 2 ? `sets power to ${w[8]}, then ${signed(p.power)}` : `${signed(p.power)} power`];
  const r = { kind: w[13], bits: Array.from(w.slice(2, 8)), el: w[1] };
  if (f & 8) out.push(f & 1 && !plainDamage(r) ? targets(compute(it.id).t).toLowerCase() : howMany(w[11]));
  if (f & 16) out.push(`resets MP to ${w[12]} first`);
  if (f & 1 && !plainDamage(r)) out.push(`turns it into: ${lower(effect(r))}`);
  else if (f & 4) out.push(`turns it ${w[1] ? EL[w[1]] : 'void'}`);
  else if (w[1]) out.push(`${EL[w[1]]} word, but doesn't change the element`);
  return out.join(' · ');
}
function affixText(it) {
  const { r, own, dmp, dpow, except } = it.c, out = [`${signed(dmp)} MP`];
  if (hasPower(r)) out.push(`${signed(dpow)} power`);
  out.push(plainDamage(r) ? howMany(r.t) : targets(r.t).toLowerCase());
  if (kindOf(r) === 0x16 && own) out.push("magic defense up, halves the core's element");
  else if (!plainDamage(r)) out.push(lower(effect(r)));
  else if (!own) out.push(`becomes ${r.el ? EL[r.el] : 'void'}`);
  if (except.length) out.push(`differs with ${except.join(', ')}`);
  return out.join(' · ');
}
const wordText = r => `${r.mp} MP · ${effect(r)} · ${targets(r.t).toLowerCase()}${hasPower(r) ? ` · power ${r.power}` : ''}${ignoresFront(r) ? ' · ignores anything in front' : ''}`;
const itemText = it => it.type === 'prefix' ? prefixText(it) : it.c ? affixText(it) : wordText(it.r);

/* Splits a mantra the way a player thinks of it: KAA + IG + LUS */
function pieces(str) {
  const out = [];
  for (const e of K.parse(str)) {
    const f = FRAME_WORDS.get(e.name);
    (f ? f.pieces : [e.name]).forEach(name => out.push({ name }));
  }
  let core = -1;
  out.forEach((p, i) => { if (CORES.includes(p.name)) core = i; });
  if (core < 0) core = out.length - 1;
  out.forEach((p, i) => { p.role = i < core ? 'prefix' : i === core ? 'core' : 'suffix'; });
  return out;
}
/* The pool remembers a word together with what it's used as, so IG the core and IG the prefix are separate: "core:IG", "prefix:IG" */
const keyOf = it => `${it.type}:${it.id}`;
const listed = key => { const [type, id] = key.split(':'); return catalog(type).some(x => x.id === id); };
/* The pool key for one piece of a mantra. A word that isn't one of the nine cores belongs to the Words list. */
function pieceKey(p) {
  const order = { prefix: ['prefix', 'suffix'], core: ['core', 'word'], suffix: ['suffix', 'word'] }[p.role];
  return order.map(type => `${type}:${p.name}`).find(listed) || `word:${p.name}`;
}
/* Pool keys of every component used by a mantra */
function poolKeys(str) {
  const ps = pieces(str);
  let i = 0;
  const keys = K.parse(str).flatMap(e => {
    const f = FRAME_WORDS.get(e.name), mine = ps.slice(i, i += f ? f.pieces.length : 1);
    if (f && !mine.some(p => p.role === 'core')) return [`prefix:${e.name}`];   // a whole word such as IGLUS in front of another core
    return f && f.frame[0] !== '~' ? [`core:${f.core}`, `pair:${f.frame}`] : mine.map(pieceKey);
  });
  return [...new Set(keys)];
}
const showKey = key => { const [type, id] = key.split(':'); return show(id, type); };
/* The mantra you'd get by adding a component to the current one */
function withItem(it, cur) {
  if (it.type === 'prefix') return it.id + cur;
  if (it.type === 'suffix') return cur + it.id;
  if (it.type === 'pair') { const [a, b] = it.id.split('~'); return a + cur + b; }
  if (it.type === 'word') return it.id;
  const ps = pieces(cur), i = ps.findIndex(p => p.role === 'core' && CORES.includes(p.name));
  return i < 0 ? cur + it.id : ps.map((p, j) => (j === i ? it.id : p.name)).join('');
}
const show = (id, type) => type === 'suffix' ? '…' + id : type === 'prefix' ? id + '…' : id.replace('~', '…');

/* ======================= state ======================= */
const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? { ...x } : {});
function sanitize(s) {
  s = obj(s);
  const pool = {}, g = Array.isArray(s.grimoire) ? s.grimoire : [];
  for (const key of Object.keys(obj(s.pool))) {
    if (s.v === 4) {
      if (!/^(core|prefix|suffix|word):[A-Z]+$|^pair:[A-Z]+~[A-Z]+$/.test(key)) continue;
      pool[key.startsWith('suffix:') && !listed(key) && lookup(key.slice(7)) ? 'word:' + key.slice(7) : key] = true;
      continue;
    }
    // older saves didn't store the type: keep each word only as what it's mainly used for
    if (!/^[A-Z]+(~[A-Z]+)?$/.test(key)) continue;
    const type = key.includes('~') ? 'pair' : CORES.includes(key) ? 'core' : RANK_SUFFIXES.includes(key) ? 'suffix' : !FRAME_WORDS.has(key) && listed(`prefix:${key}`) ? 'prefix' : 'word';
    pool[`${type}:${key}`] = true;
    // the oldest ones stored whole words such as IGLUS: unlock their parts too, once
    if (s.v !== 3 && FRAME_WORDS.has(key)) poolKeys(key).forEach(x => { pool[x] = true; });
  }
  return {
    v: 4, tab: s.tab || 'builder', current: norm(s.current), label: String(s.label || ''),
    int: s.int === '' || s.int == null || isNaN(+s.int) ? '' : +s.int,
    pool, found: obj(s.found), measured: obj(s.measured),   // measured: from the old Lab, kept but unused
    grimoire: Array.from({ length: PAGES * PER_PAGE }, (_, i) => (g[i] && norm(g[i].mantra) ? { mantra: norm(g[i].mantra), label: String(g[i].label || '') } : null)),
    page: Math.min(PAGES - 1, Math.max(0, s.page | 0)),
  };
}
let state;
try { state = sanitize(JSON.parse(localStorage.getItem(STORE) || 'null')); } catch (e) { state = sanitize(null); }
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { toast('Could not save to this browser.'); } };
const inPool = key => !!state.pool[key];
const setPool = (key, on) => { if (on) state.pool[key] = true; else delete state.pool[key]; };
const poolSize = () => Object.keys(state.pool).length;

/* List settings. The Builder always opens on "My pool". */
const pick = { type: 'core', src: 'pool', q: '', sort: 'basic', rev: false, shown: STEP };

/* ======================= toast ======================= */
let toastTimer = null;
function toast(msg, label, action) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${label ? `<button type="button">${esc(label)}</button>` : ''}`;
  t.hidden = false;
  if (label) $('button', t).onclick = () => { action(); t.hidden = true; };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, label ? 6000 : 3000);
}

/* ======================= tabs ======================= */
const DRAW = { builder: renderBuilder, grimoire: renderGrimoire, help: () => {} };
function showTab(name) {
  state.tab = DRAW[name] ? name : 'builder'; save();
  $$('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === state.tab));
  $$('.tab').forEach(s => s.classList.toggle('active', s.id === 'tab-' + state.tab));
  render();
}
function render() { DRAW[state.tab](); }

/* ======================= lists ======================= */
function order(list, o) {
  const place = it => CORES.indexOf(it.id);   // ties between cores keep the usual element order
  const byName = (a, b) => a.id.length - b.id.length || (o.type === 'core' ? place(a) - place(b) : a.id.localeCompare(b.id));
  const byPower = (a, b) => b.power - a.power || a.mp - b.mp || byName(a, b);
  const out = list.slice().sort({
    // cores in element order; the nine standard suffixes from cheapest to priciest, then the rest by power
    basic: (a, b) => o.type === 'core' ? place(a) - place(b) : (b.rank ? 1 : 0) - (a.rank ? 1 : 0) || (a.rank ? a.mp - b.mp : 0) || byPower(a, b),
    power: byPower,
    mp: (a, b) => a.mp - b.mp || b.power - a.power || byName(a, b),
    len: byName,
    name: (a, b) => a.id.localeCompare(b.id),
  }[o.sort]);
  return o.rev ? out.reverse() : out;
}
function filtered(o) {
  const q = o.q.trim().toLowerCase(), nq = norm(o.q);
  const list = catalog(o.type).filter(it => o.src === 'all' || (o.src === 'pool') === inPool(keyOf(it)));
  if (!q) return order(list, o);
  const rank = [[], [], []];
  for (const it of list) {
    const h = nq && it.id.startsWith(nq) ? 0 : nq && it.id.includes(nq) ? 1 : itemText(it).toLowerCase().includes(q) ? 2 : -1;
    if (h >= 0) rank[h].push(it);
  }
  return rank.flatMap(x => order(x, o));
}
/* Colour rule: element hues mean the element; the two pinks mean prefix and suffix. A pair is half of each. */
const mantraClass = s => 'el-' + elClass(compute(s));
const nameClass = it => it.r ? 'el-' + elClass(it.r) : 'tag r-' + it.type;
const partClass = p => `part r-${p.role}${p.role === 'core' ? ' ' + mantraClass(p.name) : ''}`;
function nameHtml(id, type) {
  if (!id.includes('~')) return show(id, type);
  const [a, b] = id.split('~');
  return `<span class="r-prefix">${a}</span>…<span class="r-suffix">${b}</span>`;
}
function syncControls(root, o) {
  $$('[data-type]', root).forEach(b => b.classList.toggle('active', b.dataset.type === o.type));
  $$('[data-src]', root).forEach(b => b.classList.toggle('active', b.dataset.src === o.src));
  $('.sort', root).value = o.sort;
  $('.rev', root).classList.toggle('active', o.rev);
  $('.rev', root).setAttribute('aria-pressed', o.rev);
}

/* ======================= builder ======================= */
function setMantra(s) {
  if (s.length > MAX_LETTERS) { toast(`${s} is longer than ${MAX_LETTERS} letters.`); return; }
  state.current = norm(s); save(); renderBuilder();
}
function renderBuilder() {
  const inp = $('#mantraIn'), cur = state.current, ps = pieces(cur);
  if (inp.value !== cur) inp.value = cur;
  if (document.activeElement !== $('#labelIn')) $('#labelIn').value = state.label;
  const letters = ps.flatMap(p => [...p.name].map(ch => `<span class="box ${partClass(p)}">${ch}</span>`));
  while (letters.length < MAX_LETTERS) letters.push('<span class="box"></span>');
  $('#letters').innerHTML = letters.join('');
  $('#chips').innerHTML = ps.map((p, i) => `<span class="chip ${partClass(p)}"><button type="button" class="chip-main" data-info="${p.name}" data-key="${pieceKey(p)}" data-i="${i}" aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight">${p.name}<small>${p.role}</small></button><button type="button" class="chip-x" data-remove="${i}" aria-label="Remove ${p.name}">×</button></span>`).join('');
  $('#chipHint').hidden = ps.length < 2;
  renderResult();
  renderPicker();
}
const INTRO = {
  core: 'The nine basic words: six elements, void, earth and healing.',
  prefix: 'Every dictionary word can go in front of a mantra. If its element is unrelated to the mantra’s, it gives half its power; if it’s the opposite, it halves the mantra instead. “Target” means an enemy or an ally, depending on what the mantra does.',
  suffix: 'Words that change the elemental cores in the same way, compared with the bare core. “Basics first” puts the nine standard ones on top: the game’s own spell levels, from NA and LUS up to TEUM. “Target” means an enemy or an ally, depending on what the mantra does.',
  pair: 'Pairs that work as a set around a core, such as GRAN + IG + NA. Each half alone does something else. “Target” means an enemy or an ally, depending on what the mantra does.',
  word: 'Every word in the game’s dictionary, with what it does alone or at the end of a mantra.',
};
function renderPicker() {
  syncControls($('#picker'), pick);
  $('#poolCount').textContent = `(${poolSize()})`;
  const list = filtered(pick), cur = state.current;
  $('#pickIntro').textContent = INTRO[pick.type];
  $('#pickSummary').textContent = `${list.length} of ${catalog(pick.type).length}`;
  $('#pickList').innerHTML = list.slice(0, pick.shown).map(it => {
    const s = withItem(it, cur), over = s.length > MAX_LETTERS;
    const preview = !cur || it.type === 'word' || s === cur ? '' : over
      ? `<div class="prev">too long (${s.length} letters)</div>`
      : `<div class="prev">→ <b class="${mantraClass(s)}">${s}</b> ${esc(wordText(compute(s)))}</div>`;
    const verb = it.type === 'word' ? 'Use' : it.type === 'core' && pieces(cur).some(p => CORES.includes(p.name)) ? 'Swap' : 'Add';
    return `<div class="pick${inPool(keyOf(it)) ? ' in' : ''}"><label class="check"><input type="checkbox" data-pool="${keyOf(it)}" ${inPool(keyOf(it)) ? 'checked' : ''}><span class="sr">${show(it.id, it.type)} in my pool</span></label>
      <button type="button" class="pick-name ${nameClass(it)}" data-info="${it.id}" data-key="${keyOf(it)}">${nameHtml(it.id, it.type)}</button>
      <div class="pick-info"><div>${esc(itemText(it))}</div>${state.found[it.id] ? `<div class="found">found: ${esc(state.found[it.id])}</div>` : ''}${preview}</div>
      <button type="button" class="add" data-add="${it.id}" ${over ? 'disabled' : ''}>${verb}</button></div>`;
  }).join('') || `<p class="muted">${pick.src !== 'pool' || pick.q ? 'Nothing matches.' : 'Nothing of this kind in your pool yet. Type a mantra you know and add its parts, or switch to All and tick what you’ve found.'}</p>
    ${pick.src === 'pool' && pick.type === 'core' && !pick.q ? '<p><button type="button" id="seedCores" class="primary">Add the 9 basic cores</button></p>' : ''}`;
  $('#picker .more').hidden = list.length <= pick.shown;
}

/* One row of "How the game reads it": only what this word does, not the totals so far */
function stepRow(s, prev, power) {
  const a = s.after, p = K.PRES[s.e.pre], w = K.ROOTS[s.e.root], out = [];
  if (s.rule === 'root') return { text: `${effect(a)} · ${targets(a.t).toLowerCase()}`, mp: a.mp, power: power ? a.power : '—' };
  if (s.rule === 'fixed') return { text: "does nothing: this effect can't be changed", mp: '—', power: '—' };
  const row = { mp: s.f & 16 ? `= ${w[12] + p.mp}` : signed(p.mp), power: '—' };
  if (power) row.power = s.rule === 'opposite' ? '÷ 2' : (s.f & 2 ? `= ${w[8] + s.add}` : signed(s.add)) + (s.repeated ? ', ÷ 2' : '');
  if (s.f & 16) out.push('replaces the MP');
  if (power) {
    if (s.f & 2) out.push('replaces the power');
    if (s.rule === 'opposite') out.push('opposite element, so it halves the power');
    if (s.rule === 'other') out.push('unrelated element, so it gives half its power');
    if (s.repeated) out.push('repeated word, so it then halves the power');
  }
  const same = sameEffect(a, prev);
  if (!same) out.push(`turns it into: ${lower(effect(a))}`);
  if ((a.t & 3) !== (prev.t & 3)) out.push(same ? howMany(a.t) : targets(a.t).toLowerCase());
  row.text = out.join(' · ') || ((l => l.length ? `only changes the ${l.join(' and ')}` : 'changes nothing')([p.mp && 'MP', power && s.add && 'power'].filter(Boolean)));
  return row;
}
function renderResult() {
  const box = $('#result'), cur = state.current, open = $('.breakdown', box)?.open;
  if (!cur) { box.innerHTML = '<p class="muted">Type a mantra above, or start from a core below.</p>'; return; }
  const r = compute(cur, true), notes = [], missing = poolKeys(cur).filter(x => !inPool(x));
  const mult = r.t & 1 ? 1 : .75; // anything but a single target is cut by a quarter
  let desc = '';
  if (isDamage(r)) {
    // the low digit of t0 picks the game's formula: 6 = Spirit + 4 × power, 0 = 2 × power (most status mantras)
    const spirit = (r.t0 & 15) === 6;
    const amount = !spirit ? Math.floor(2 * r.power * mult) : state.int !== '' ? Math.floor((state.int + 4 * r.power) * mult) : `(Spirit + ${4 * r.power})${mult < 1 ? ' × 0.75' : ''}`;
    desc = `<p class="desc">Damage ≈ ${amount} before magic defense and weaknesses.
      ${spirit ? `<label class="intl">Caster's Spirit <input id="intIn" type="number" inputmode="numeric" min="0" value="${esc(state.int)}" placeholder="?"></label>` : "The caster's Spirit doesn't matter."}</p>`;
  } else if (isHeal(r)) desc = `<p class="desc">Heals ${mult < 1 ? `(${r.power} + healing stat) × 0.75 HP each` : `${r.power} HP + the caster's healing stat`} in battle. The stat is hidden in the game; the Rules tab lists it.</p>`;
  // suffixes only exist as whole dictionary words such as IGNA; after anything else the game reads them as the core
  const root = r.parts[r.parts.length - 1], before = r.parts[r.parts.length - 2];
  if (before && RANK_SUFFIXES.includes(root.name) && !CORES.includes(before.name))
    notes.push(`${cur} isn't a word in the game, so ${root.name} is read as the core and ${r.parts.slice(0, -1).map(p => p.name).join(' + ')} as ${r.parts.length > 2 ? 'prefixes' : 'a prefix'}. Suffixes like ${root.name} only work after the nine cores.`);
  if (nature(r)) notes.push(`Nature mantra: half strength until the ${nature(r)} is purified.`);
  for (const s of r.steps) {
    if (s.rule === 'opposite') notes.push(`${s.e.name} has the opposite element, so it halves the power.`);
    if (s.repeated) notes.push(`${s.e.name} is repeated, which halves the power.`);
  }
  let prev = null;
  const rows = r.steps.map(s => {
    const x = stepRow(s, prev, hasPower(r));
    const html = `<tr><td class="mono">${s.e.name}<small>${s.rule === 'root' ? 'root' : 'prefix'}</small></td><td>${esc(x.text)}</td><td class="num">${x.mp}</td><td class="num">${x.power}</td></tr>`;
    prev = s.after; return html;
  }).join('');
  box.innerHTML = `
    <div class="stats">
      <div><span>MP</span><b>${r.mp}</b></div>
      <div><span>Power</span><b>${hasPower(r) ? r.power : '—'}</b></div>
      <div><span>Power / MP</span><b>${hasPower(r) ? (r.power / r.mp).toFixed(1) : '—'}</b></div>
      <div><span>Targets</span><b>${targets(r.t)}</b></div>
      <div><span>Effect</span><b class="el-${elClass(r)}">${esc(effect(r))}</b></div>
    </div>${desc}
    ${notes.length ? `<ul class="warnings">${[...new Set(notes)].map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
    <details class="breakdown"${open ? ' open' : ''}><summary>How the game reads it: ${r.parts.map(p => p.name).join(' + ')}</summary>
      <table><thead><tr><th>Word</th><th>What it does</th><th class="num">MP</th><th class="num">Power</th></tr></thead><tbody>${rows}</tbody>${r.steps.length > 1 ? `<tfoot><tr><th colspan="2">Total</th><td class="num">${r.mp}</td><td class="num">${hasPower(r) ? r.power : '—'}</td></tr></tfoot>` : ''}</table>
      ${r.steps.length > 1 ? '<p class="muted small">Applied from the last word to the first. Each line shows only what that word does.</p>' : ''}</details>
    ${missing.length ? `<p class="row-actions"><button type="button" id="poolAdd">Add ${missing.map(showKey).join(', ')} to my pool</button></p>` : ''}`;
}

/* Everything a word can change when it's in front of a mantra: two words with the same key are interchangeable there */
function frontKey(word) {
  const p = K.PRES[word.pre], w = K.ROOTS[word.root], f = p.flags;
  return [f, p.power, p.hit, p.mp, w[1], w[1] ? w[14] & 7 : '', f & 1 ? [w[0], ...w.slice(2, 8), w[10], w[13], w[14]] : '', f & 2 ? [w[8], w[9]] : '', f & 8 ? w[11] : '', f & 16 ? w[12] : ''].join('|');
}
/* ----- details: the component tried on all nine cores ----- */
let infoId = null, infoKey = null;
function coreTable(title, make) {
  const rows = CORES.map(c => {
    const s = make(c), b = BASE[c];
    if (s.length > MAX_LETTERS) return '';
    const r = compute(s);
    return `<tr><td class="mono"><button type="button" class="linkish el-${elClass(r)}" data-open="${s}">${s}</button></td><td class="num">${r.mp} <small>${signed(r.mp - b.mp)}</small></td><td class="num">${hasPower(r) ? `${r.power} <small>${signed(r.power - b.power)}</small>` : '—'}</td><td>${esc(effect(r))}, ${targets(r.t).toLowerCase()}</td></tr>`;
  }).join('');
  return rows ? `<h3 class="h">${title}</h3><table class="logt"><thead><tr><th>Mantra</th><th class="num">MP</th><th class="num">Power</th><th>Effect</th></tr></thead><tbody>${rows}</tbody></table>` : '';
}
/* Two suffixes are the same if they give the same result on every core they both fit */
function sameSuffix(a, b) {
  const cores = CORES.filter(c => (c + a).length <= MAX_LETTERS && (c + b).length <= MAX_LETTERS);
  const key = s => { const r = compute(s); return [r.mp, r.power, r.hit, r.t0, r.t].join() + '|' + [r.kind, r.el, r.bits].join(); };
  return (cores.length >= 4 || lookup(a)?.root === lookup(b)?.root) && cores.every(c => key(c + a) === key(c + b));
}
/* Shows the component only as the type it was opened from */
function openInfo(key) {
  const [type, id] = key.split(':'), it = catalog(type).find(x => x.id === id), w = lookup(id), html = [];
  infoId = id; infoKey = key;
  html.push(`<p>${esc(it ? itemText(it) : wordText(compute(id)))}</p>`);
  const same = (type === 'prefix' ? catalog('prefix').filter(x => frontKey(lookup(x.id)) === frontKey(w))
    : type === 'suffix' ? catalog('suffix').filter(x => sameSuffix(id, x.id))
    : type === 'pair' ? [] : K.WORDS.filter(x => x.root === w.root).map(x => ({ id: x.name }))
  ).map(x => x.id).filter(x => x !== id).sort((a, b) => a.length - b.length);
  const label = { prefix: 'Does the same as a prefix', suffix: 'Does the same as a suffix' }[type] || 'Does the same alone or at the end of a mantra';
  if (same.length) html.push(`<p class="small muted">${label}: ${same.slice(0, 14).join(', ')}${same.length > 14 ? `<span hidden>, ${same.slice(14).join(', ')}</span> <button type="button" class="linkish" data-more>and ${same.length - 14} more</button>` : ''}</p>`);
  if (type === 'prefix') html.push(coreTable('Before each core', c => id + c));
  else if (type === 'suffix') html.push(coreTable('After each core', c => c + id));
  else if (type === 'pair') { const [a, b] = id.split('~'); html.push(coreTable('Around each core', c => a + c + b)); }
  $('#infoTitle').innerHTML = nameHtml(id, type);
  $('#infoTitle').className = type === 'pair' ? '' : type === 'prefix' || type === 'suffix' ? 'r-' + type : mantraClass(id);
  $('#infoBody').innerHTML = html.join('');
  $('#infoPool').checked = inPool(key);
  $('#infoPoolAs').textContent = `as a ${type}`;
  $('#infoFound').value = state.found[id] || '';
  $('#infoDlg').showModal();
  $('#infoDlg').scrollTop = 0;
}

/* ======================= grimoire ======================= */
function pageTabs(active) {
  return Array.from({ length: PAGES }, (_, p) => `<button type="button" data-page="${p}" class="${p === active ? 'active' : ''}">Page ${p + 1} <small>${state.grimoire.slice(p * PER_PAGE, (p + 1) * PER_PAGE).filter(Boolean).length}/${PER_PAGE}</small></button>`).join('');
}
function renderGrimoire() {
  $('#gPages').innerHTML = pageTabs(state.page);
  $('#gSlots').innerHTML = Array.from({ length: PER_PAGE }, (_, s) => {
    const idx = state.page * PER_PAGE + s, e = state.grimoire[idx];
    if (!e) return `<div class="gslot empty"><div class="gnum">${s + 1}</div><div class="gbody muted">Empty</div><div class="gact">${state.current ? `<button type="button" data-act="write" data-idx="${idx}">Write ${state.current} here</button>` : ''}</div></div>`;
    return `<div class="gslot"><div class="gnum">${s + 1}</div><div class="gbody"><button type="button" class="gword" data-act="load" data-idx="${idx}" aria-label="Open ${e.mantra}">${pieces(e.mantra).map(p => `<span class="${partClass(p)}">${p.name}</span>`).join('')}</button>${e.label ? `<div class="glabel">${esc(e.label)}</div>` : ''}<div class="gmeta">${esc(wordText(compute(e.mantra)))}</div></div>
      <div class="gact"><button type="button" data-act="load" data-idx="${idx}">Open</button>
      <button type="button" data-act="up" data-idx="${idx}" aria-label="Move up" ${idx ? '' : 'disabled'}>↑</button>
      <button type="button" data-act="down" data-idx="${idx}" aria-label="Move down" ${idx < PAGES * PER_PAGE - 1 ? '' : 'disabled'}>↓</button>
      <button type="button" data-act="clear" data-idx="${idx}" aria-label="Erase" class="danger">✕</button></div></div>`;
  }).join('');
}
function writeSlot(idx) {
  const prev = state.grimoire[idx];
  state.grimoire[idx] = { mantra: state.current, label: state.label.trim() };
  save(); render();
  const where = `page ${Math.floor(idx / PER_PAGE) + 1}, slot ${idx % PER_PAGE + 1}`;
  toast(prev ? `Replaced ${prev.mantra} on ${where}.` : `Written to ${where}.`, 'Undo', () => { state.grimoire[idx] = prev; save(); render(); });
}
let dlgPage = 0;
function renderSaveDialog() {
  $('#dlgPages').innerHTML = pageTabs(dlgPage);
  $('#dlgSlots').innerHTML = Array.from({ length: PER_PAGE }, (_, s) => {
    const idx = dlgPage * PER_PAGE + s, e = state.grimoire[idx];
    return `<button type="button" data-idx="${idx}" class="${e ? 'taken' : ''}"><b>${s + 1}</b> ${e ? e.mantra : '<span class="muted">empty</span>'}</button>`;
  }).join('');
}

/* ======================= backup ======================= */
function exportBackup() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'kotodama-workshop', version: 4, state }, null, 2)], { type: 'application/json' }));
  a.download = `kotodama-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
async function importBackup(file) {
  let d = null;
  try { d = JSON.parse(await file.text()); } catch (e) { /* handled below */ }
  if (!d || d.app !== 'kotodama-workshop' || !(d.version >= 2) || !d.state) { toast("That file isn't a Kotodama Workshop backup."); return; }
  const prev = state;
  state = sanitize(d.state); showTab(state.tab);
  toast('Backup imported.', 'Undo', () => { state = prev; showTab(state.tab); });
}

/* ======================= events ======================= */
$$('.tabs button').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
$('#mantraIn').addEventListener('input', e => {
  const v = norm(e.target.value);
  if (e.target.value !== v) {   // rewriting the text sends the cursor to the end, so put it back
    const at = norm(e.target.value.slice(0, e.target.selectionStart)).length;
    e.target.value = v;
    e.target.setSelectionRange(at, at);
  }
  state.current = v; save(); renderBuilder();
});
$('#labelIn').addEventListener('input', e => { state.label = e.target.value; save(); });

function wireList(root, o, draw) {
  const reset = () => { o.shown = STEP; draw(); };
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-type]'), s = e.target.closest('[data-src]');
    if (t) o.type = t.dataset.type; else if (s) o.src = s.dataset.src; else return;
    reset();
  });
  $('.search', root).addEventListener('input', e => { o.q = e.target.value; reset(); });
  $('.sort', root).addEventListener('change', e => { o.sort = e.target.value; reset(); });
  $('.rev', root).addEventListener('click', () => { o.rev = !o.rev; reset(); });
  $('.more', root).addEventListener('click', () => { o.shown += STEP * 2; draw(); });
}
wireList($('#picker'), pick, renderPicker);

/* ----- moving parts: drag a chip (mouse or finger), or Alt + arrow keys ----- */
function movePart(from, to) {
  const names = pieces(state.current).map(p => p.name), [n] = names.splice(from, 1);
  names.splice(to, 0, n);
  setMantra(names.join(''));
}
let drag = null, swallowClick = false;
$('#chips').addEventListener('pointerdown', e => {
  const c = e.target.closest('.chip-main');
  if (!c || e.button) return;
  drag = { c, chip: c.parentElement, from: +c.dataset.i, x: e.clientX, y: e.clientY, on: false, to: null };
});
addEventListener('pointermove', e => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.on) {
    if (Math.hypot(dx, dy) < 8) return;
    drag.on = true; drag.chip.classList.add('dragging');
    try { drag.c.setPointerCapture(e.pointerId); } catch (err) { /* not needed */ }
  }
  e.preventDefault();
  drag.chip.style.transform = `translate(${dx}px, ${dy}px)`;
  // the nearest other chip decides where it lands: before it or after it
  const others = $$('#chips .chip').filter(x => x !== drag.chip);
  let best = null;
  others.forEach((x, k) => {
    const b = x.getBoundingClientRect(), cx = b.left + b.width / 2, d = Math.abs(e.clientX - cx) + 3 * Math.abs(e.clientY - (b.top + b.height / 2));
    if (!best || d < best.d) best = { d, k, x, after: e.clientX > cx };
  });
  others.forEach(x => x.classList.remove('drop-before', 'drop-after'));
  if (!best) return;
  best.x.classList.add(best.after ? 'drop-after' : 'drop-before');
  drag.to = best.k + (best.after ? 1 : 0);
}, { passive: false });
function endDrag() {
  if (!drag) return;
  const d = drag; drag = null;
  if (!d.on) return;
  swallowClick = true; setTimeout(() => { swallowClick = false; }, 400);   // phones send the click a little later
  if (d.to !== null && d.to !== d.from) movePart(d.from, d.to);
  else renderBuilder();
}
addEventListener('pointerup', endDrag);
addEventListener('pointercancel', () => { if (drag) { drag.on = false; endDrag(); renderBuilder(); } });
addEventListener('click', e => { if (swallowClick) { e.stopPropagation(); e.preventDefault(); swallowClick = false; } }, true);
$('#chips').addEventListener('keydown', e => {
  const c = e.target.closest('.chip-main');
  if (!c || !e.altKey || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  const from = +c.dataset.i, to = from + (e.key === 'ArrowLeft' ? -1 : 1);
  if (to < 0 || to >= pieces(state.current).length) return;
  e.preventDefault(); movePart(from, to);
  $(`#chips [data-i="${to}"]`)?.focus();
});

document.addEventListener('click', e => {
  const i = e.target.closest('[data-info]');
  if (i) openInfo(i.dataset.key);
});
$('#tab-builder').addEventListener('click', e => {
  const add = e.target.closest('[data-add]'), rm = e.target.closest('[data-remove]');
  if (add) setMantra(withItem(catalog(pick.type).find(x => x.id === add.dataset.add), state.current));
  else if (rm) setMantra(pieces(state.current).filter((_, j) => j !== +rm.dataset.remove).map(p => p.name).join(''));
  else if (e.target.id === 'seedCores') { CORES.forEach(c => setPool('core:' + c, true)); save(); renderBuilder(); }
  else if (e.target.id === 'poolAdd') {
    const ids = poolKeys(state.current).filter(x => !inPool(x));
    ids.forEach(x => setPool(x, true)); save(); renderBuilder();
    toast(`Added ${ids.map(showKey).join(', ')} to your pool.`, 'Undo', () => { ids.forEach(x => setPool(x, false)); save(); render(); });
  }
});
$('#result').addEventListener('change', e => {
  if (e.target.id === 'intIn') { state.int = e.target.value === '' ? '' : Math.max(0, +e.target.value || 0); save(); renderResult(); }
});
$('#clearBtn').addEventListener('click', () => {
  const prev = { current: state.current, label: state.label };
  state.current = state.label = ''; save(); renderBuilder();
  toast('Cleared.', 'Undo', () => { Object.assign(state, prev); save(); render(); });
});
$('#saveBtn').addEventListener('click', () => {
  if (!state.current) { toast('Build a mantra first.'); return; }
  dlgPage = state.page; $('#saveWhat').textContent = state.current; renderSaveDialog(); $('#saveDlg').showModal();
});
$('#saveDlg').addEventListener('click', e => {
  const p = e.target.closest('[data-page]'), s = e.target.closest('[data-idx]');
  if (p) { dlgPage = +p.dataset.page; renderSaveDialog(); }
  else if (s) { state.page = dlgPage; writeSlot(+s.dataset.idx); $('#saveDlg').close(); }
});
$$('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-close]')) d.close(); }));
$('#infoBody').addEventListener('click', e => {
  const m = e.target.closest('[data-more]');
  if (m) { m.previousElementSibling.hidden = false; m.remove(); return; }
  const o = e.target.closest('[data-open]'); if (!o) return;
  const prev = { current: state.current, label: state.label };
  $('#infoDlg').close(); state.current = o.dataset.open; state.label = ''; showTab('builder'); scrollTo(0, 0);
  if (prev.current && prev.current !== state.current) toast(`Opened ${state.current}.`, 'Undo', () => { Object.assign(state, prev); save(); render(); });
});
$('#infoPool').addEventListener('change', e => { setPool(infoKey, e.target.checked); save(); render(); });
$('#infoFound').addEventListener('change', e => {
  const v = e.target.value.trim();
  if (v) state.found[infoId] = v; else delete state.found[infoId];
  save(); render();
});
// the row stays where it is until the list is redrawn, so a wrong tap is easy to take back
$('#pickList').addEventListener('change', e => {
  const c = e.target.closest('[data-pool]'); if (!c) return;
  setPool(c.dataset.pool, c.checked); save();
  c.closest('.pick').classList.toggle('in', c.checked);
  $('#poolCount').textContent = `(${poolSize()})`;
  renderResult();
});
$('#gPages').addEventListener('click', e => { const b = e.target.closest('[data-page]'); if (b) { state.page = +b.dataset.page; save(); renderGrimoire(); } });
$('#gSlots').addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const idx = +b.dataset.idx, act = b.dataset.act, g = state.grimoire;
  if (act === 'write') writeSlot(idx);
  else if (act === 'load') { state.current = g[idx].mantra; state.label = g[idx].label; showTab('builder'); }
  else if (act === 'clear') {
    const prev = g[idx]; g[idx] = null; save(); renderGrimoire();
    toast(`${prev.mantra} erased.`, 'Undo', () => { state.grimoire[idx] = prev; save(); render(); });
  } else {
    const j = idx + (act === 'up' ? -1 : 1);
    [g[idx], g[j]] = [g[j], g[idx]]; state.page = Math.floor(j / PER_PAGE); save(); renderGrimoire();
  }
});
$('#exportBtn').addEventListener('click', exportBackup);
$('#importIn').addEventListener('change', e => { if (e.target.files[0]) importBackup(e.target.files[0]); e.target.value = ''; });
let armed = null;
$('#resetBtn').addEventListener('click', e => {
  const b = e.currentTarget, disarm = () => { clearTimeout(armed); armed = null; b.textContent = 'Reset everything'; };
  if (!armed) { b.textContent = 'Tap again to erase everything'; armed = setTimeout(disarm, 3500); return; }
  disarm();
  const prev = state;
  state = sanitize({ tab: prev.tab }); save(); render();
  toast('Everything was reset.', 'Undo', () => { state = prev; save(); render(); });
});

showTab(state.tab);
})();
