/*
 * The mantra engine of Treasure of the Rudras (Aeon Genesis v2.10), re-implemented
 * from the game's own routine at $C0:D2F9 and verified against it.
 * Pure logic, no page code: works in the browser (window.Kotodama) and in Node.
 */
(function (G) {
'use strict';
const D = G.RUDRA_DATA;
const MAX_LETTERS = 12;
const hex = s => Uint8Array.from(s.match(/../g), h => parseInt(h, 16));
const s8 = v => v > 127 ? v - 256 : v;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/* root record: 0 mask, 1 element, 2-7 status/buff bits, 8 power, 9 accuracy,
   10-11 target, 12 MP, 13 effect kind, 14 graphic */
const ROOTS = D.roots.map(hex);
const PRES = D.prefixes.map(h => { const b = hex(h); return { flags: b[0], power: s8(b[1]), hit: b[2], mp: s8(b[3]) }; });
const SIDES = hex(D.sides), LEVELS = hex(D.levels), RANKS = hex(D.ranks);

const ENTRIES = D.words.split(' ').map((s, i) => { const [name, r, p] = s.split(','); return { i, name, root: parseInt(r, 16), pre: parseInt(p, 16) }; });

/* ----- dictionary search: the game's binary search, compared from the last letter.
   Kept literal because duplicated words resolve to whichever entry it lands on. ----- */
function cmp(entry, word) {           // <0: entry sorts before word
  const n = Math.max(entry.length, word.length);
  for (let k = 1; k <= n; k++) {
    const a = entry.charCodeAt(entry.length - k) || 0, b = word.charCodeAt(word.length - k) || 0;
    if (a !== b) return a - b;
  }
  return 0;
}
const cache = new Map();
function lookup(word) {
  if (cache.has(word)) return cache.get(word);
  let lo = 0, hi = 0x7ff, res = null;
  for (;;) {
    const mid = (lo + hi) >> 1;
    const c = mid >= ENTRIES.length ? 1 : cmp(ENTRIES[mid].name, word);
    if (c === 0) { res = ENTRIES[mid]; break; }
    if (c > 0) { if (hi === mid) break; hi = mid; } else { if (lo === mid) break; lo = mid; }
  }
  if (cache.size > 50000) cache.clear();
  cache.set(word, res);
  return res;
}
const WORDS = [...new Set(ENTRIES.map(e => e.name))].filter(n => /^[A-Z]+$/.test(n)).map(lookup).filter(Boolean);

const norm = s => String(s || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, MAX_LETTERS);

/* Left-to-right list of dictionary entries; the last one is the root. */
function parse(str) {
  const s = norm(str), out = [];
  let end = s.length;
  while (end > 0) {
    let e = null, start = 0;
    for (; start < end; start++) if ((e = lookup(s.slice(start, end)))) break;
    if (!e) return [];                // cannot happen: every letter is a word
    out.unshift(e);
    end = start;
  }
  return out;
}

const OPP = { 1: 2, 2: 1, 4: 8, 8: 4, 16: 32, 32: 16 };
const EL = { 0: 'none', 1: 'fire', 2: 'water', 4: 'lightning', 8: 'wind', 16: 'light', 32: 'dark' };
const EL_ID = { 1: 1, 2: 2, 4: 3, 8: 4, 16: 5, 32: 6 };

function begin(e) {
  const r = ROOTS[e.root];
  return { mask: r[0], el: r[1], bits: Array.from(r.slice(2, 8)), power: r[8], hit: r[9], t0: r[10], t: r[11], mp: r[12], kind: r[13], gfx: r[14] };
}
/* what a prefix is allowed to overwrite = its flags AND the current effect's mask */
function overwrite(st, w, p) {
  const f = p.flags & st.mask;
  if (f & 1) { st.mask = w[0]; st.bits = Array.from(w.slice(2, 8)); st.t0 = w[10]; st.kind = w[13]; st.gfx = w[14]; }
  if (f & 2) { st.power = w[8]; st.hit = w[9]; }
  if (f & 4) st.el = w[1];
  if (f & 8) st.t = w[11];
  if (f & 16) st.mp = w[12];
  return f;
}
const addMp = (st, p) => { const v = st.mp + p.mp; st.mp = p.mp < 0 ? Math.max(v, 0) === v ? v : 1 : Math.min(v, 99); };

function apply(st, e, seen) {
  const w = ROOTS[e.root], p = PRES[e.pre], type = st.kind >> 6;
  let rule, f = 0, add = 0;
  if (type === 2) { f = overwrite(st, w, p); return { rule: 'fixed', f, add, repeated: false }; }
  if (type !== 0 || !w[1] || !st.el) rule = 'plain';
  else if (w[1] & st.el) rule = 'same';
  else if (w[1] & OPP[st.el]) rule = 'opposite';
  else rule = 'other';

  if (rule === 'plain' || rule === 'other') f = overwrite(st, w, p);
  st.hit = (st.hit + p.hit) >> 1;
  let repeated = false;
  if (rule === 'opposite') st.power >>= 1;
  else {
    add = rule === 'other' ? p.power >> 1 : p.power;
    st.power = clamp(st.power + add, 0, 255);
    repeated = seen.slice(0, 5).includes(e.i);
    if (repeated) st.power >>= 1;
  }
  addMp(st, p);
  if (rule === 'same' || rule === 'other') st.gfx = (st.gfx & 0xf8) | RANKS[(w[14] & 7) * 8 + (st.gfx & 7)];
  if (rule === 'opposite') st.gfx = (st.gfx & 0xf8) | ((st.gfx & 7) >> 1);
  return { rule, f, add, repeated };
}
function finish(st) {
  const o = { ...st, bits: st.bits.slice() };
  if (o.kind >> 6 === 1) o.gfx = (o.gfx & 0xf8) + (EL_ID[o.el] || 0);
  const multiGfx = (o.t & 2) ? 1 : 0;
  const t1 = LEVELS[o.gfx * 2], t2 = LEVELS[o.gfx * 2 + 1];
  const below = t => ((t - 1) & 255) >= o.power;
  const level = below(t1) ? 0 : below(t2) ? 1 : 2;
  o.type = multiGfx | (level << 6);
  o.level = level;
  o.t = (o.t & 0xf3) | SIDES[o.kind & 0x3f];
  if (!o.mp) o.mp = 1;
  return o;
}

/* Full result for any string of letters. steps[] holds the running state after each word. */
function compute(str, withSteps) {
  const parts = parse(str);
  if (!parts.length) return null;
  const root = parts[parts.length - 1];
  const st = begin(root), seen = [root.i];
  const steps = withSteps ? [{ e: root, rule: 'root', after: finish(st) }] : null;
  for (let i = parts.length - 2; i >= 0; i--) {
    const info = apply(st, parts[i], seen);
    seen.push(parts[i].i);
    if (steps) steps.push({ e: parts[i], ...info, after: finish(st) });
  }
  return { str: norm(str), parts, root, steps, ...finish(st) };
}

G.Kotodama = { MAX_LETTERS, ENTRIES, WORDS, ROOTS, PRES, EL, norm, lookup, parse, compute };
if (typeof module !== 'undefined' && module.exports) module.exports = G.Kotodama;
})(typeof window !== 'undefined' ? window : globalThis);
