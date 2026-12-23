// The station between missions: medals, who's fit, who's hurt, who's being held, and what's in the cupboard.
// Plain rules with no screens in them. State goes in, state comes out, so it can be saved anywhere.
export const COST = [0, 3, 3, 4, 6, 6, 8, 8, 10, 10, 12]; // medals for each Clearance Level, from the Leveling Guide
export const HIRE = 8, LEAVE = 2, TOP = 3; // TOP: the highest level the game has abilities for so far
export const SETS = { i: 'Infiltrator', b: 'Bruiser', f: 'Faceman', h: 'Handler', s: 'Sharpshooter', t: 'Tech Operative' };
export const PRICES = { 'Glass cutter': 1, 'Lockpick set': 1, 'Snake camera': 1, 'Decoy speaker': 1, 'Suppressed pistol': 2, 'Grappling hook watch': 2, 'Tranquilizer syringe': 2, 'Flashbang pack': 2, 'Breaching charge': 2, 'Kevlar vest': 3, 'EMP lighter': 3, 'Explosive pen': 3 };
const LATE = { i: 'Performance', b: 'Endurance', f: 'Insight', h: 'Performance', s: 'Survival', t: 'Investigation' }; // the skill each one picks up at CL3

export const fresh = () => ({ v: 1, medals: 0, tries: 0, crew: { r: { set: '', cl: 0, away: null } }, got: [], clues: [], links: [], marks: {}, intel: { asked: [], rooms: null, cellar: false, cam: false }, last: null });
export function tidy(s) { // whatever was saved, made safe to use
  const f = fresh(); if (!s || typeof s !== 'object' || s.v !== 1) return f; const o = { ...f, ...s }; o.medals = Math.max(0, Math.floor(+o.medals) || 0); o.crew = {};
  for (const [k, a] of Object.entries(s.crew || {})) if ((k === 'r' || SETS[k]) && a && typeof a === 'object') o.crew[k] = { set: SETS[a.set] ? a.set : k === 'r' ? '' : k, cl: Math.max(0, Math.min(10, Math.floor(+a.cl) || 0)), away: ['hurt', 'held'].includes(a.away?.why) ? { why: a.away.why, left: Math.max(1, +a.away.left || 1) } : null }; o.crew.r ||= f.crew.r;
  o.got = (Array.isArray(s.got) ? s.got : []).filter(k => PRICES[k]); for (const k of ['clues', 'links']) o[k] = Array.isArray(s[k]) ? s[k].filter(q => typeof q === 'string') : []; o.marks = s.marks && typeof s.marks === 'object' ? s.marks : {}; o.intel = { ...f.intel, ...(s.intel || {}) }; return o;
}

// ---- people
export const nameOf = (s, k) => { const a = s.crew[k], c = SETS[a?.set || (k === 'r' ? '' : k)]; return k === 'x' ? 'The Stand-in' : c ? 'The ' + c : 'The Recruit'; };
export const fit = s => Object.keys(s.crew).filter(k => !s.crew[k].away), held = s => Object.keys(s.crew).filter(k => s.crew[k].away?.why === 'held');
export const roster = s => ['r', ...Object.keys(SETS).filter(k => k !== s.crew.r.set)]; // the Recruit takes the place of whoever they become
export const ransom = (s, k) => 2 + 2 * s.crew[k].cl;
// A sheet the mission rules can use. `ready` is starters.json: the CL3 version of each skillset.
export function sheetOf(s, k, ready) {
  const a = k === 'x' ? { set: '', cl: 0 } : s.crew[k], base = { id: k, name: nameOf(s, k), owned: [...s.got], face: k === 'r' ? 'recruit' : k === 'x' ? 'standin' : undefined };
  if (!a.set) { const mods = [0, 1, 0, 0, 0, 0], skills = ['Stealth', 'Sleight of Hand'], bonus = Object.fromEntries(Object.keys(ready[0].sheet.bonus).map(n => [n, 0])); for (const n of ['Acrobatics', 'Driving']) bonus[n] = 1; bonus.Stealth = bonus['Sleight of Hand'] = 3; return { ...base, cls: 'Recruit', cl: 1, mods, st: [10, 12, 10, 10, 10, 10], saves: [], pb: 2, skills, bonus, hp: 10, ac: 11, downMax: 11, speed: 10, sp: 2, ghost: false, quick: false, silent: false, medic: false, medkit: false, stealth: 3, picks: 3, hands: 3, search: 0, climb: 0, tech: 0, force: 0, med: 0, spares: 1, coins: 2 }; }
  const q = structuredClone(ready.find(r => r.sheet.cls === SETS[a.set]).sheet), cl = Math.min(TOP, Math.max(1, a.cl)); Object.assign(q, base, { cl, ac: 10 + q.mods[1] }); q.downMax = q.ac; delete q.about; if (!q.face) delete q.face;
  if (cl < 3) { const late = LATE[a.set]; if (q.skills.includes(late)) { q.skills = q.skills.filter(n => n !== late); q.bonus[late] -= q.pb; if (late === 'Investigation') q.search = q.bonus[late]; } q.sp = 2; q.silent = false; q.spares = Math.min(q.spares, 2); } if (cl < 2) q.quick = false; return q;
}
export function squadFor(s, keys, ready) { return keys.map(k => ({ sheet: sheetOf(s, k, ready), about: '', features: featuresOf(k === 'x' ? '' : s.crew[k].set, k === 'x' ? 0 : s.crew[k].cl, ready) })); }
export function featuresOf(set, cl, ready) { if (!set) return [['Training', 'Two weeks', 'Stealth and Sleight of Hand. Everything else is hope.']]; const l = ready.find(r => r.sheet.cls === SETS[set]).features; let n = 0; return l.filter(f => (f[0] === 'Core features' ? ++n <= cl : cl > 0)); }

// ---- spending. Each returns the new state, or null if it can't be done.
const pay = (s, n, o) => (s.medals >= n ? { ...s, ...o, medals: s.medals - n } : null), put = (s, k, a) => ({ crew: { ...s.crew, [k]: { ...s.crew[k], ...a } } });
export const next = (s, k) => { const a = s.crew[k]; return !a ? HIRE : COST[a.cl + 1] || 0; };
export const train = (s, k, set) => { const a = s.crew[k]; if (!a || a.cl >= TOP || a.away?.why === 'held' || (!a.set && (!SETS[set] || s.crew[set]))) return null; return pay(s, COST[a.cl + 1], put(s, k, { set: a.set || set, cl: a.cl + 1 })); };
export const hire = (s, k) => (SETS[k] && !s.crew[k] && s.crew.r.set !== k ? pay(s, HIRE, put(s, k, { set: k, cl: 1, away: null })) : null);
export const buy = (s, n) => (PRICES[n] && !s.got.includes(n) ? pay(s, PRICES[n], { got: [...s.got, n] }) : null);
export const free = (s, k) => (s.crew[k]?.away?.why === 'held' ? pay(s, ransom(s, k), put(s, k, { away: null })) : null);

// ---- after a mission. `r` is the report the rules hand over; `mine` limits it to one player's own agents.
export function debrief(s, r, mine = null) {
  const lines = [], add = (t, n) => lines.push([t, n]), news = r.clues.filter(c => !s.clues.includes(c)), counted = r.went, crew = structuredClone(s.crew), notes = [];
  add('Got inside', +!!r.been);
  if (r.goal === 'rescue') { add('Cut them loose', +!!r.freed); add('Got them home', r.freed && r.out ? 2 : 0); } else { add('Opened the safe', +!!r.safe); add('Got out with the red folder', r.out ? 2 : 0); }
  add(r.result === 'Dirty' ? 'Dirty result' : 'Clean result', r.result === 'Clean' ? 2 : r.result === 'Dirty' ? 1 : 0); if (news.length || r.goal !== 'rescue') add(news.length > 1 ? `${news.length} new clues` : 'New clue', news.length);
  const went = new Set(r.fates.map(f => f.id));
  if (counted) for (const [k, a] of Object.entries(crew)) if (a.away?.why === 'hurt' && !went.has(k) && --a.away.left <= 0) { a.away = null; notes.push([k, 'fit', `${nameOf(s, k)} is back on duty`]); }
  for (const f of r.fates) { const a = crew[f.id]; if (!a || (mine && !mine.includes(f.id))) { if (f.id === 'x' && (f.fate === 'dead' || f.fate === 'captured')) notes.push(['x', f.fate === 'dead' ? 'hurt' : 'gone', f.fate === 'dead' ? 'The stand-in is in hospital. Head Office will send another' : 'The stand-in was picked up. Head Office has more']); continue; }
    if (f.fate === 'dead') { a.away = { why: 'hurt', left: LEAVE }; notes.push([f.id, 'hurt', `${nameOf(s, f.id)} is on medical leave for ${LEAVE} missions`]); }
    else if (f.fate === 'captured' || f.fate === 'held') { if (f.fate === 'captured') notes.push([f.id, 'held', `${nameOf(s, f.id)} was captured`]); a.away = { why: 'held', left: 1 }; }
    else if (a.away?.why === 'held') { a.away = null; notes.push([f.id, 'fit', `${nameOf(s, f.id)} is home`]); } }
  const sum = lines.reduce((n, l) => n + l[1], 0), tries = s.tries + +!!counted;
  return { ...s, medals: s.medals + sum, tries, crew, clues: [...s.clues, ...news], last: { lines, sum, notes, result: r.result, goal: r.goal, tries } };
}
