// The station between missions: medals, cash, who's fit, who's hurt, who's being held, and what's in the armory.
// Plain rules with no screens in them. State goes in, state comes out, so it can be saved anywhere.
// Medals train people. Cash buys what they carry.
import { ITEMS, SLOTS, START, SHELVES, BUILT, fits, bare, pack } from './kit.js';

export const COST = [0, 3, 3, 4, 6, 6, 8, 8, 10, 10, 12]; // medals for each Clearance Level, from the Leveling Guide
export const POINT = [1, 1, 2, 2, 3, 3], HIRE = 5, LEAVE = 2, TOP = 3; // POINT: medals for each step in a stat. TOP: the highest level the game has abilities for so far
export const PAY = { inside: 200, folder: 800, clean: 500, rescue: 600 };
export const SETS = { i: 'Infiltrator', b: 'Bruiser', f: 'Faceman', h: 'Handler', s: 'Sharpshooter', t: 'Tech Operative' };
export const STATS = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'], BUFF = { i: [0, 2, 0, 0, 0, 1], b: [1, 0, 2, 0, 0, 0], f: [0, 0, 0, 1, 0, 2], h: [0, 0, 0, 0, 2, 1], s: [0, 2, 0, 1, 0, 0], t: [0, 0, 0, 2, 1, 0] };
export const NAMES = { a: 'Sparrow', b: 'Atlas', c: 'Domino', d: 'Ledger', e: 'Falcon', f: 'Velvet' }, FACES = { a: 'recruit', b: 'bruiser', c: 'tech', d: 'handler', e: 'sharpshooter', f: 'faceman', x: 'standin' };
const SKILL = { Athletics: 0, Breaching: 0, Acrobatics: 1, Driving: 1, 'Sleight of Hand': 1, Stealth: 1, Endurance: 2, Analysis: 3, Hacking: 3, Investigation: 3, Insight: 4, Medicine: 4, Perception: 4, Surveillance: 4, Survival: 4, Deception: 5, Intimidation: 5, Performance: 5, Persuasion: 5, Seduction: 5 };
const LEADS = 4, PB = 2, TRAINED = ['Stealth', 'Sleight of Hand'], n0 = (v, max = 1e6) => Math.max(0, Math.min(max, Math.floor(+v) || 0)), list = v => (Array.isArray(v) ? v.filter(q => typeof q === 'string') : []);

const rookie = () => ({ set: '', cl: 0, p: [0, 0, 0, 0, 0, 0], away: null, load: bare() });
export const fresh = () => ({ v: 2, medals: 0, cash: 0, tries: 0, crew: { a: rookie() }, own: [START], done: { folder: false, clean: false }, seen: 0, clues: [], links: [], marks: {}, intel: { asked: [], rooms: null, cellar: false, cam: false }, last: null });
// A save from before cash and stats: the people come across with their training, and medals back for the stats they had
function older(s) {
  const f = fresh(), old = Object.entries(s.crew || {}).filter(([, a]) => a && typeof a === 'object'); f.crew = {}; let back = 0;
  old.sort(([k]) => (k === 'r' ? -1 : 1)).slice(0, 6).forEach(([k, a], i) => { const set = SETS[a.set] ? a.set : k !== 'r' && SETS[k] ? k : ''; if (set) back += 6; f.crew[Object.keys(NAMES)[i]] = { ...rookie(), set, cl: set ? a.cl : 0, away: a.away }; });
  const won = s.last?.goal !== 'rescue' && ['Clean', 'Dirty'].includes(s.last?.result); return { ...f, medals: n0(s.medals) + back, tries: s.tries, own: [START, ...list(s.got)], clues: s.clues, links: s.links, marks: s.marks, intel: s.intel, done: { folder: won || list(s.links).length > 0, clean: won && s.last.result === 'Clean' } };
}
export function tidy(s) { // whatever was saved, made safe to use
  const f = fresh(); if (!s || typeof s !== 'object') return f; if (s.v === 1) s = older(s); if (s.v !== 2) return f; const o = { ...f };
  for (const k of ['medals', 'cash', 'tries', 'seen']) o[k] = n0(s[k]); o.own = [...new Set([START, ...list(s.own).filter(n => ITEMS[n])])]; o.crew = {};
  for (const k of Object.keys(NAMES)) { const a = s.crew?.[k]; if (!a || typeof a !== 'object') continue; const set = SETS[a.set] ? a.set : '', load = bare(); for (const z in load) { const n = a.load?.[z]; load[z] = n && o.own.includes(n) && fits(z, n) && !Object.entries(load).some(([y, q]) => y !== z && y !== 'side' && q === n) ? n : n === '' || (a.load && z !== 'side') ? '' : load[z]; }
    o.crew[k] = { set, cl: set ? Math.max(1, n0(a.cl, 10)) : 0, p: STATS.map((_, i) => n0(a.p?.[i], POINT.length)), away: ['hurt', 'held'].includes(a.away?.why) ? { why: a.away.why, left: Math.max(1, +a.away.left || 1) } : null, load }; }
  o.crew.a ||= rookie(); o.done = { folder: !!s.done?.folder, clean: !!s.done?.clean }; o.clues = list(s.clues); o.links = list(s.links); o.marks = s.marks && typeof s.marks === 'object' ? s.marks : {}; o.intel = { ...f.intel, ...(s.intel || {}) }; o.last = s.last?.cash ? s.last : null; return o;
}

// ---- people
export const nameOf = (s, k) => NAMES[k] || 'The stand-in';
export const fit = s => Object.keys(s.crew).filter(k => !s.crew[k].away), held = s => Object.keys(s.crew).filter(k => s.crew[k].away?.why === 'held');
export const ransom = (s, k) => 500 + 500 * s.crew[k].cl; // in cash
export const score = (a, i) => 10 + a.p[i] + (BUFF[a.set]?.[i] || 0), mod = (a, i) => Math.floor((score(a, i) - 10) / 2);
// A sheet the mission rules can use. Stats decide the numbers; the skillset only adds its buff and its abilities.
export function sheetOf(s, k) {
  const a = s.crew[k] || rookie(), mods = STATS.map((_, i) => mod(a, i)), cl = Math.min(TOP, a.cl), [str, dex, con, int, wis, cha] = mods, i = a.set === 'i';
  const bonus = Object.fromEntries(Object.entries(SKILL).map(([n, q]) => [n, mods[q] + (TRAINED.includes(n) ? PB : 0)]));
  return { id: k, name: nameOf(s, k), face: FACES[k], cls: SETS[a.set] || 'Recruit', cl: Math.max(1, cl), st: STATS.map((_, q) => score(a, q)), mods, pb: PB, saves: [], skills: [...TRAINED], bonus, hp: 10 + 3 * con, ac: 10 + dex, downMax: 10 + dex, speed: 15, sp: cl >= 3 ? 3 : 2, ghost: i, quick: i && cl >= 2, silent: i && cl >= 3, medic: false, medkit: false, stealth: bonus.Stealth, picks: PB + dex, hands: PB + dex, search: int, climb: str, tech: int, force: str, med: wis, spares: 1, coins: 2, kit: pack(a.load) };
}
export function squadFor(s, keys, ready) { return keys.map(k => ({ sheet: sheetOf(s, k), about: '', features: featuresOf(s.crew[k]?.set, s.crew[k]?.cl || 0, ready) })); }
export function featuresOf(set, cl, ready) { if (!set) return [['Training', 'Two weeks', 'Stealth and Sleight of Hand. Everything else is hope.']]; const l = ready.find(r => r.sheet.cls === SETS[set]).features; let n = 0; return l.filter(f => (f[0] === 'Core features' ? ++n <= cl : cl > 0)); }

// ---- spending medals. Each returns the new state, or null if it can't be done.
const pay = (s, n, o) => (s.medals >= n ? { ...s, ...o, medals: s.medals - n } : null), put = (s, k, a) => ({ crew: { ...s.crew, [k]: { ...s.crew[k], ...a } } }), taught = a => !!a && a.away?.why !== 'held';
export const next = a => (a.cl < TOP ? COST[a.cl + 1] : 0);
export const train = (s, k, set) => { const a = s.crew[k]; if (!taught(a) || a.cl >= TOP || (!a.set && !SETS[set])) return null; return pay(s, COST[a.cl + 1], put(s, k, { set: a.set || set, cl: a.cl + 1 })); };
export const raise = (s, k, i) => { const a = s.crew[k]; if (!taught(a) || !(i in STATS) || a.p[i] >= POINT.length) return null; return pay(s, POINT[a.p[i]], put(s, k, { p: a.p.map((v, q) => (q === +i ? v + 1 : v)) })); };
export const hire = (s, k) => (NAMES[k] && !s.crew[k] ? pay(s, HIRE, put(s, k, rookie())) : null);

// ---- spending cash
export const opened = (s, sh) => sh <= BUILT && (sh === 0 || (sh === 1 && s.done.folder) || (sh === 2 && s.done.clean) || (sh === 3 && s.links.length >= LEADS));
export const stocked = s => Object.keys(ITEMS).filter(n => opened(s, ITEMS[n].sh)), shelves = s => SHELVES.map((_, i) => i).filter(i => opened(s, i));
export const equip = (s, k, slot, n) => { const a = s.crew[k]; if (!a || !(slot in SLOTS) || (n && (!s.own.includes(n) || !fits(slot, n)))) return null; const load = { ...a.load }; for (const z in load) if (n && load[z] === n) load[z] = ''; load[slot] = n || ''; return { ...s, ...put(s, k, { load }) }; };
// It goes straight into `k`'s bag if there's an empty place for it
export const buy = (s, n, k) => { const q = ITEMS[n]; if (!q || s.own.includes(n) || !opened(s, q.sh) || s.cash < q.p) return null; const o = { ...s, cash: s.cash - q.p, own: [...s.own, n] }, slot = k && s.crew[k] && Object.keys(SLOTS).find(z => fits(z, n) && !s.crew[k].load[z]); return slot ? equip(o, k, slot, n) : o; };
export const free = (s, k) => { const n = s.crew[k]?.away?.why === 'held' ? ransom(s, k) : Infinity; return s.cash >= n ? { ...s, ...put(s, k, { away: null }), cash: s.cash - n } : null; };

// ---- after a mission. `r` is the report the rules hand over; `mine` limits it to one player's own agents.
export function debrief(s, r, mine = null) {
  const lines = [], cash = [], add = (t, n) => lines.push([t, n]), news = r.clues.filter(c => !s.clues.includes(c)), counted = r.went, crew = structuredClone(s.crew), notes = [], rescue = r.goal === 'rescue', home = !!r.out;
  add('Got inside', +!!r.been); cash.push(['Got inside', r.been ? PAY.inside : 0]);
  if (rescue) { add('Cut them loose', +!!r.freed); add('Got them home', r.freed && home ? 2 : 0); cash.push(['Got them home', r.freed && home ? PAY.rescue : 0]); } else { add('Opened the safe', +!!r.safe); add('Red folder', home ? 2 : 0); cash.push(['Red folder', home ? PAY.folder : 0]); }
  add(r.result === 'Dirty' ? 'Dirty result' : 'Clean result', r.result === 'Clean' ? 2 : r.result === 'Dirty' ? 1 : 0); cash.push(['Clean bonus', r.result === 'Clean' ? PAY.clean : 0]); if (news.length || !rescue) add(news.length > 1 ? `${news.length} new clues` : 'New clue', news.length);
  let lost = 0; for (const f of r.fates) if (!mine || mine.includes(f.id)) for (const [n, v] of f.loot || []) { const gone = f.fate !== 'home'; lost += gone; cash.push([n, v, gone]); }
  const went = new Set(r.fates.map(f => f.id));
  if (counted) for (const [k, a] of Object.entries(crew)) if (a.away?.why === 'hurt' && !went.has(k) && --a.away.left <= 0) { a.away = null; notes.push([k, 'fit', `${nameOf(s, k)} is back on duty`]); }
  for (const f of r.fates) { const a = crew[f.id]; if (!a || (mine && !mine.includes(f.id))) { if (f.id === 'x' && (f.fate === 'dead' || f.fate === 'captured')) notes.push(['x', f.fate === 'dead' ? 'hurt' : 'gone', f.fate === 'dead' ? 'The stand-in is in hospital. Head Office will send another' : 'The stand-in was picked up. Head Office has more']); continue; }
    if (f.fate === 'dead') { a.away = { why: 'hurt', left: LEAVE }; notes.push([f.id, 'hurt', `${nameOf(s, f.id)} is on medical leave for ${LEAVE} missions`]); }
    else if (f.fate === 'captured' || f.fate === 'held') { if (f.fate === 'captured') notes.push([f.id, 'held', `${nameOf(s, f.id)} was captured. Ransom: ${usd(ransom(s, f.id))}`]); a.away = { why: 'held', left: 1 }; }
    else if (a.away?.why === 'held') { a.away = null; notes.push([f.id, 'fit', `${nameOf(s, f.id)} is home`]); } }
  if (lost) notes.push(['', 'gone', 'Caught with it, so the valuables are gone']);
  const sum = lines.reduce((n, l) => n + l[1], 0), made = cash.reduce((n, l) => n + (l[2] ? 0 : l[1]), 0), tries = s.tries + +!!counted, done = { folder: s.done.folder || (!rescue && home), clean: s.done.clean || (!rescue && r.result === 'Clean') };
  return { ...s, medals: s.medals + sum, cash: s.cash + made, tries, crew, done, clues: [...s.clues, ...news], last: { lines, sum, cash, made, notes, result: r.result, goal: r.goal, tries } };
}
export const usd = n => '$' + Math.round(n).toLocaleString('en-US');
