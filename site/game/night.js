// No two nights are the same. From one short seed: who's on shift and how many, where they walk, where the safe is,
// where he wrote down the code, and who carries the spare key. Every browser in a mission works out the same night from the same seed.
import { LOOT } from './kit.js';
import { CAST, SHIFT, CELLAR } from './cast.js';

export function dice(seed) { let h = 1779033703 ^ seed.length; for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); } return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const SAFES = {
  'u-safe': ['behind the books in the study', 'Behind the third shelf'], 'u-painting-24y9': ['behind the painting in the master bedroom', 'Behind the canvas'], 'g-painting-22y9': ['behind the big painting in the sitting room', 'Behind the canvas'],
  'g-china': ['behind the china cabinet in the dining room', 'The cabinet swings out on a hinge. Behind it'], 'c-wine4-3': ['behind the end wine rack in the cellar', 'Three bottles aren’t bottles. Behind them'],
};
export const CODES = { 'u-bigdesk': 'in the study desk', 'u-night-3': 'in the bedside table in the master bedroom', 'g-consoleV': 'in the telephone table in the hall', 'g-sideboard': 'in the dining room sideboard', 'u-vanity': 'in the dressing table in the master bedroom' };
// Where someone is held, on a rescue: squares deep in the cellar
export const CELLS = [['in the locked store', 33, 24], ['in the locked store', 32, 21], ['in the boiler room', 24, 25], ['in the laundry', 20, 12], ['in the wine cellar', 36, 16]];
const OUTSIDE = ['the front guard', 'the garden guard', 'the lawn guard'];

// Four small valuables, each in a different piece of furniture
const loot = mix => { const out = {}; for (const [n, [, at]] of mix(Object.entries(LOOT))) { const id = mix(at).find(q => !out[q]); if (id && Object.keys(out).length < 4) out[id] = n; } return out; };
export function tonight(seed, { goal = 'folder', heat = 0 } = {}) {
  const r = dice(seed), pick = l => l[Math.floor(r() * l.length)], mix = l => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const all = mix([...CAST.filter(q => !q.kind), ...SHIFT, CELLAR]), out = all.filter(q => OUTSIDE.includes(q.n)), inn = all.filter(q => !OUTSIDE.includes(q.n)), lead = mix([out[0], inn[0]]);
  // One lap of the same stops, but which of them, in what order and from where changes. Gardens are walked round; rooms aren't.
  const route = q => {
    let beat = q.beat.map(b => ({ ...b, look: mix(b.look).map(([a, t]) => [a, Math.round(t * (0.7 + r() * 0.6) * 10) / 10]) }));
    if (q.lap) { const drop = Math.floor(r() * beat.length); if (beat.length > 7 && r() < 0.6) beat.splice(drop, 1); const k = Math.floor(r() * beat.length); beat = [...beat.slice(k), ...beat.slice(0, k)]; if (r() < 0.5) beat.reverse(); }
    else { beat = mix(beat); const n = Math.max(3, beat.length - Math.floor(r() * (beat.length > 6 ? 5 : 2))); beat.length = Math.min(beat.length, n); }
    return { ...q, key: false, beat, dir: r() < 0.5 ? 1 : -1, x: beat[0].x, y: beat[0].y, f: beat[0].f, ang: beat[0].look[0][0] };
  };
  const guards = [...lead, ...out.slice(1), ...inn.slice(1)].slice(0, 2).concat(mix([...out.slice(1), ...inn.slice(1)])).map(route), more = pick([-1, 0, 0, 0, 1]) + heat, start = Math.max(1, 2 + more);
  const keyed = guards.slice(0, start); (keyed.find(q => inn.some(o => o.n === q.n)) || keyed[0]).key = true;
  return { seed, goal, guards, start, safe: pick(Object.keys(SAFES)), code: pick(Object.keys(CODES)), digits: Array.from({ length: 4 }, () => Math.floor(r() * 10)).join(' '), cell: pick(CELLS), others: CAST.filter(q => q.kind), loot: loot(mix) };
}
