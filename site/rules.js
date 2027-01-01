// Turns a saved sheet into every number the app shows. Pure functions: no page, no network.
export const AB = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];
export const SKILL = { Acrobatics: 1, Analysis: 3, Athletics: 0, Breaching: 0, Deception: 5, Driving: 1, Endurance: 2, Hacking: 3, Insight: 4, Intimidation: 5, Investigation: 3, Medicine: 4, Perception: 4, Performance: 5, Persuasion: 5, Seduction: 5, 'Sleight of Hand': 1, Stealth: 1, Surveillance: 4, Survival: 4 };
export const COST = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
export const MANEUVERS = { 'Dramatic Entrance': 1, 'Escape Plan': 1, 'Big Picture': 1, 'Counter-Surveillance': 1, 'Adrenaline Burst': 1, 'Perfect Shot': 2, 'Seductive Distraction': 2, 'Improvised Gadget': 2, 'Martial Frenzy': 2, Shadow: 2, 'Extraction Call': 3, 'Inside Man': 3, 'Ghost Protocol': 3, 'Impossible Stunt': 3 };
const CLS = {
  Bruiser: { hp: 25, die: 12, con: 4, saves: [0, 2], tier: 2, wp: () => true },
  Faceman: { hp: 17, die: 8, con: 2, saves: [5, 4], tier: 0, wp: w => /^(Small|Knife)/.test(w.Class) || /Concealable/.test(w.Properties) },
  Handler: { hp: 17, die: 8, con: 2, saves: [4, 5], tier: 1, wp: w => /^(Small|Knife)/.test(w.Class) },
  Infiltrator: { hp: 17, die: 8, con: 2, saves: [1, 5], tier: 0, wp: w => /^(Small|Knife|Garrote|Improvised)/.test(w.Class) },
  Sharpshooter: { hp: 21, die: 10, con: 3, saves: [1, 3], tier: 1, wp: (w, d) => /^Rifle|pistol/.test(w.Class) || /^Throwing/.test(w.Weapon) || (d.specs.includes('Close Quarters') && /SMG|shotgun/.test(w.Class)) },
  'Tech Operative': { hp: 17, die: 8, con: 2, saves: [3, 4], tier: 0, wp: w => /^(Small|Knife|Improvised)/.test(w.Class) },
};
export const SENSES = ['Perception', 'Investigation', 'Insight']; // these work without a roll, at 10 + the skill's bonus
export const SKILLSETS = Object.keys(CLS), TIERS = ['Light', 'Medium', 'Heavy'];
export const VARIANT = { 'Low Profile': ['Light', {}], 'Black Tie': ['Light', { w: -1, s: 1 }], 'Stealth Suit': ['Light', { g: 1 }], Tactical: ['Medium', {}], Overcoat: ['Medium', { w: -1 }], Recon: ['Medium', { g: -1, m: 2 }], Assault: ['Heavy', {}], Breacher: ['Heavy', { m: -2, g: 1 }] };
// w: weapons, k: melee weapons, m: spare mags, g: gadgets, s: special gear
const isMelee = w => /^(Knife|Garrote|Improvised)/.test(w.Class);
const BASE = { Light: { w: 2, k: 1, m: 2, g: 3, s: 2 }, Medium: { w: 3, k: 2, m: 4, g: 4, s: 2 }, Heavy: { w: 3, k: 3, m: 6, g: 5, s: 3 } };
export const mod = s => Math.floor((s - 10) / 2), sign = n => (n < 0 ? '−' : '+') + Math.abs(n);
const num = (v, a, b, d) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.min(b, Math.max(a, Math.round(+v))) : d);
const arr = v => (Array.isArray(v) ? v.filter(x => typeof x === 'string') : []), str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');

// Dice for character creation. `die(n)` returns 1 to n, so tests can pass a fixed one.
export const rollStats = die => Array.from({ length: 6 }, () => Array.from({ length: 4 }, () => { let v; do v = die(6); while (v === 1); return v; }).sort((a, b) => b - a));
export const rollHp = (skillset, die) => Array.from({ length: 3 }, () => Array.from({ length: 3 }, () => die(CLS[skillset].die)));
export const total = dice => dice.slice(0, 3).reduce((a, b) => a + b, 0);
// Giving a stat a roll that another stat holds swaps the two, so every roll is always used exactly once.
export function assign(d, stat, roll) { const other = d.pick.indexOf(roll); d.pick[other] = d.pick[stat]; d.pick[stat] = roll; d.st = d.pick.map(i => total(d.rolls[i])); }
const okRolls = x => Array.isArray(x) && x.length === 6 && x.every(q => Array.isArray(q) && q.length === 4 && q.every(v => Number.isInteger(v) && v >= 2 && v <= 6));
const okPick = x => Array.isArray(x) && x.length === 6 && [...x].sort().join() === '0,1,2,3,4,5';

// These follow from something else on the sheet, so they're never stored.
export const AUTO = ['Bleeding', 'Downed', 'Exhausted'];
export const MEDALS = [0, 0, 3, 7, 13, 19, 27, 35, 45, 55, 67]; // total medals spent to reach each Clearance Level

// '1d6, burst 2d6' with +3 becomes '1d6+3, burst 2d6+3'. '+1d4 to unarmed strikes' stays as it is: the strike already has the modifier.
const pairs = (o, f) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).slice(0, 80).map(([k, v]) => [k, f(k, v)]).filter(q => q[1]));
export const withMod = (t, m) => (m ? t.replace(/(^|[^+\d])(\d+d\d+)/g, `$1$2${sign(m)}`) : t);

// Accepts anything that was ever saved and returns a complete, safe sheet.
export function clean(x, R) {
  x = x && typeof x === 'object' ? x : {};
  const s = x.state && typeof x.state === 'object' ? x.state : {}, known = (l, o) => [...new Set(arr(l))].filter(k => k in o);
  const skillset = SKILLSETS.includes(x.skillset) ? x.skillset : 'Infiltrator', C = R.cls[skillset];
  // Covers used to be one block of text. It becomes the first alias's story.
  const aliases = [0, 1, 2].map(i => { const a = Array.isArray(x.aliases) ? x.aliases[i] : !i && x.covers ? { s: x.covers } : null; return { a: str(a?.a, 60), n: str(a?.n, 40), s: str(a?.s, 400) }; });
  const rolls = x.method === 'rolled' && okRolls(x.rolls) ? x.rolls.map(q => [...q].sort((a, b) => b - a)) : null, pick = rolls && okPick(x.pick) ? [...x.pick] : [0, 1, 2, 3, 4, 5];
  return {
    v: 1, real: str(x.real, 80), det: str(x.det, 24), aliases, skillset, cl: num(x.cl, 1, 10, 1), medals: num(x.medals, 0, 999, 0),
    method: x.method === 'rolled' ? 'rolled' : 'buy', st: rolls ? pick.map(i => total(rolls[i])) : AB.map((_, i) => num(x.st?.[i], 3, 18, 8)), rolls, pick, rolled: num(x.rolled, 0, 999, 0), hpRolled: num(x.hpRolled, 0, 999, 0), inc: AB.map((_, i) => num(x.inc?.[i], 0, 4, 0)), hpRoll: +x.hpRoll > 0 ? num(x.hpRoll, 3, 36, 0) : 0,
    bg: x.bg === OWN || R.bg[x.bg] ? x.bg : '', loose: str(x.loose, 300), own: { job: str(x.own?.job, 40), s: [0, 1].map(i => (SKILL[x.own?.s?.[i]] !== undefined && (!i || x.own.s[1] !== x.own.s[0]) ? x.own.s[i] : '')), kit: bgKits(R).includes(x.own?.kit) ? x.own.kit : '', habit: Object.values(R.bg).some(b => b.habit === x.own?.habit) ? x.own.habit : '' },
    skills: known(x.skills, SKILL), specs: arr(x.specs).filter(k => C.specs.includes(k)), feats: arr(x.feats).filter(k => C.feats.includes(k) || Object.hasOwn(R.feat, k)), master: C.specs.includes(x.master) ? x.master : '',
    // What some general feats ask you to choose.
    gf: { habit: Object.values(R.bg).some(b => b.habit === x.gf?.habit) ? x.gf.habit : '', s: [0, 1].map(i => (SKILL[x.gf?.s?.[i]] !== undefined && (!i || x.gf.s[1] !== x.gf.s[0]) ? x.gf.s[i] : '')), expert: SKILL[x.gf?.expert] !== undefined ? x.gf.expert : '', arms: Object.values(R.weapon).some(w => w.Class === x.gf?.arms) ? x.gf.arms : '' },
    variant: x.variant in VARIANT ? x.variant : 'Low Profile', armor: x.armor in R.armor && x.armor !== 'Riot shield' ? x.armor : '', shield: !!x.shield,
    weapons: known(x.weapons, R.weapon), gadgets: known(x.gadgets, R.gadget), special: known(x.special, R.special), field: arr(x.field).filter(n => R.field[n]).slice(0, 20), sig: known(x.sig, R.sig), signed: known(x.signed, R.sig).filter(n => arr(x.sig).includes(n)), kit: x.kit in R.kit ? x.kit : '', kits: known(x.kits, R.kit),
    items: (Array.isArray(x.items) ? x.items : []).filter(i => i && typeof i === 'object' && str(i.n, 60).trim()).slice(0, 60).map(i => ({ n: str(i.n, 60).trim(), q: num(i.q, 1, 999, 1), t: str(i.t, 300) })),
    state: { hurt: num(s.hurt, 0, 999, 0), tmp: num(s.tmp, 0, 99, 0), down: num(s.down, 0, 99, 0), conds: arr(s.conds).filter((c, i, l) => R.cond[c] && !AUTO.includes(c) && l.indexOf(c) === i), exh: num(s.exh, 0, 4, 0), strikes: [0, 1, 2].map(i => num(s.strikes?.[i], 0, 3, 0)), wounds: (Array.isArray(s.wounds) ? s.wounds : []).filter(w => w && typeof w === 'object').slice(0, 12).map(w => ({ l: str(w.l, 40), v: !!w.v, b: num(w.b, 0, 6, 0), r: num(w.r, 0, 999, 0) })), bled: { f: str(s.bled?.f, 40), r: num(s.bled?.r, 0, 999, 0) }, shave: { f: str(s.shave?.f, 40), r: num(s.shave?.r, 0, 999, 0) }, took: arr(s.took).map(t => t.slice(0, 40)).slice(-12), paid: arr(s.paid).map(t => t.slice(0, 40)).slice(-60), sp: num(s.sp, 0, 6, 0), aid: num(s.aid, 0, 3, 0), med: num(s.med, 0, 10, 0), mags: num(s.mags, 0, 20, 0), fired: pairs(s.fired, (k, v) => R.weapon[k]?.Mag && num(v, 0, +R.weapon[k].Mag, 0)), loaded: pairs(s.loaded, (k, v) => R.weapon[k]?.Mag && R.field[v]?.Mag && v), mode: pairs(s.mode, (k, v) => R.weapon[k]?.Modes?.split(', ').includes(v) && v), used: Object.fromEntries(Object.entries(s.used && typeof s.used === 'object' ? s.used : {}).slice(0, 80).map(([k, v]) => [String(k).slice(0, 60), num(v, 0, 99, 0)])) },
  };
}
// state counts what has been spent, so a level-up or new gear never leaves stale totals behind.
export function derive(d, R) {
  const K = CLS[d.skillset], C = R.cls[d.skillset], pb = d.cl >= 10 ? 5 : d.cl >= 7 ? 4 : d.cl >= 4 ? 3 : 2;
  const boni = R.boni[d.skillset], st = AB.map((a, i) => Math.min(d.inc[i] ? Math.max(18, d.st[i] + (boni[a] || 0)) : 99, d.st[i] + (boni[a] || 0) + d.inc[i])), m = st.map(mod), problems = [];
  const incs = (d.cl >= 5) + (d.cl >= 8), incLeft = incs * 2 - d.inc.reduce((a, b) => a + b, 0), points = 27 - d.st.reduce((a, s) => a + (COST[s] ?? 99), 0);
  if (d.method === 'buy') { if (d.st.some(s => s < 8 || s > 15)) problems.push('With point buy, each stat starts between 8 and 15'); else if (points) problems.push(points > 0 ? `${points} stat points left to spend` : `${-points} stat points over the limit of 27`); }
  if (d.method === 'rolled' && !d.rolls && d.st.every(v => v === 8)) problems.push('Roll your stats, or enter the ones you rolled');
  if (incLeft) problems.push(incLeft > 0 ? `${incLeft} stat increase points left to spend` : 'Too many stat increases for this Clearance Level');

  const bg = background(d, R), past = bg?.skills || []; if (!bg) problems.push('Choose a background'); else if (d.bg === OWN && (past.length < 2 || !bg.kit || !bg.habit || !d.own.job.trim())) problems.push('Finish your own background');
  const full = d.skillset === 'Handler' ? Object.keys(SKILL) : Object.values(C.p).length ? (Object.entries(C.p).find(([k]) => k.startsWith('Skills'))?.[1] || '').split(', ') : [];
  const want = (d.skillset === 'Handler' ? 3 : 2) + (d.cl >= 3) + (d.cl >= 6) + (d.cl >= 9), open = full.filter(s => !past.includes(s)), short = Math.max(0, want - open.length);
  // A background can use up part of a skillset's list. If too little is left, the rest of the picks can come from anywhere.
  const list = short ? Object.keys(SKILL).filter(s => !past.includes(s)) : open, chosen = d.skills.filter(s => list.includes(s)), outside = chosen.filter(s => !open.includes(s)).length;
  if (outside > short) problems.push(`Only ${short} pick${short > 1 ? 's' : ''} can come from outside your skillset's list`);
  if (chosen.length !== want) problems.push(chosen.length < want ? `${want - chosen.length} skill pick${want - chosen.length > 1 ? 's' : ''} left` : `${chosen.length - want} skill${chosen.length - want > 1 ? 's' : ''} too many`);
  const expert = new Set(), feat = n => d.feats.includes(n), G = d.gf, prof = new Set([...past, ...chosen, ...(feat('Cross-Trained') ? G.s.filter(Boolean) : [])]);
  if (d.specs.includes('Thief')) expert.add('Stealth');
  if (d.specs.includes('Agent Provocateur')) (prof.has('Seduction') ? expert : prof).add('Seduction');
  if (feat('Specialist') && prof.has(G.expert)) expert.add(G.expert); if (feat('Specialist') && !prof.has(G.expert)) problems.push('Choose a skill you\'re proficient in for Specialist');
  if (feat('Cross-Trained') && (G.s.filter(Boolean).length < 2 || G.s.some(s => past.includes(s) || chosen.includes(s)))) problems.push('Choose two new skills for Cross-Trained'); if (feat('Weapon Training') && !G.arms) problems.push('Choose a weapon class for Weapon Training'); if (feat('A Past Life') && (!G.habit || G.habit === bg?.habit)) problems.push('Choose a different old habit for A Past Life');
  const wp = w => K.wp(w, d) || (feat('Weapon Training') && w.Class === G.arms);
  const skill = n => m[SKILL[n]] + (expert.has(n) ? pb * 2 : prof.has(n) ? pb : 0);

  const nSpec = (d.cl >= 3) + (d.cl >= 9), nFeat = (d.cl >= 4) + (d.cl >= 7) + (d.cl >= 10), mastered = d.cl >= 6 ? (d.specs.includes(d.master) ? d.master : d.specs[0] || '') : '';
  for (const [has, n, w] of [[d.specs.length, nSpec, 'specialization'], [d.feats.length, nFeat, 'feat']]) if (has !== n) problems.push(has < n ? `${n - has} ${w}${n - has > 1 ? 's' : ''} to choose` : `Too many ${w}s for this Clearance Level`);
  const bonusUse = (d.cl >= 5) + (d.cl >= 9), features = [];
  const feature = (group, n) => {
    const text = C.f[n] || R.feat[n] || '', plain = text.replace(/<[^>]*>/g, ' '), uses = [];
    // A Past Life's habit is counted as a habit, below.
    if (n !== 'A Past Life') for (const x of plain.matchAll(/\b(Once|once|\d+) per (phase|mission)/g)) { const max = (/once/i.test(x[1]) ? 1 : +x[1]) + (x[2] === 'mission' ? bonusUse : 0) + (n === 'Con Artist' && mastered === n); if (!uses.some(u => u.per === x[2])) uses.push({ key: `${n}/${x[2]}`, per: x[2], max }); }
    features.push({ group, n, text, uses, extra: uses.some(u => u.per === 'mission') ? bonusUse : 0 });
  };
  C.core.filter(([l]) => l <= d.cl).forEach(([, n]) => feature('Core features', n)); if (d.cl >= 5 && !C.f[SHAVE]) features.push({ group: 'Core features', n: SHAVE, text: SHAVE_TEXT, uses: [], extra: 0 }); d.specs.forEach(n => feature('Specializations', n)); if (mastered) feature('Mastery', C.mast[mastered]); d.feats.forEach(n => feature('Feats', n)); if (d.cl >= 10) feature('Capstone', C.cap);
  const habit = (n, t, max) => features.push({ group: 'Background', n, text: `${t}. ${max > 1 ? 'Twice' : 'Once'} per mission, no roll.`, uses: [{ key: `${n}/mission`, per: 'mission', max }], extra: 0 });
  if (bg?.habit) habit(bg.habit, bg.t, d.cl >= 8 ? 2 : 1); if (feat('A Past Life') && G.habit && G.habit !== bg?.habit) habit(G.habit, Object.values(R.bg).find(b => b.habit === G.habit).t, 1);

  const [tier, ch] = VARIANT[d.variant], caps = Object.fromEntries(Object.entries(BASE[tier]).map(([k, v]) => [k, v + (ch[k] || 0)])), t = TIERS.indexOf(tier), gads = d.gadgets.filter(n => d.variant !== 'Breacher' || !/^(Breaching charge|Door ram)$/.test(n)).length, pocket = d.field.filter(n => !R.field[n].Mag).length, signMax = d.cl >= 7 ? 3 : d.cl >= 4 ? 2 : 1;
  const pockets = 3 + feat('Pack Mule'); caps.g += +feat('Pack Mule');
  const boxes = d.field.length - pocket; if (boxes > caps.m) problems.push(`${boxes} special magazines, but this loadout holds ${caps.m} spare mags`); caps.m = Math.max(0, caps.m - boxes); // each special magazine takes a spare mag's place
  if (pocket > pockets) problems.push(`${pocket} field items, but this agent can carry ${pockets}`); if (d.signed.length > signMax) problems.push(`${d.signed.length} pieces of signature gear signed out, but the limit is ${signMax} at this Clearance Level`);
  if (t > K.tier) problems.push(`${d.skillset}s can't use a ${tier} loadout`);
  const A = R.armor[d.armor], at = A ? TIERS.indexOf(A.Class) : -1, armored = A && at <= K.tier;
  if (A && !armored) problems.push(`Not proficient with the ${d.armor}: it gives no AC`);
  if (at > t) problems.push(`The ${d.armor} doesn't fit a ${tier} loadout`);
  if (d.variant === 'Overcoat' && at === 1 && d.armor !== 'Tactical vest') problems.push('An Overcoat only hides the Tactical vest or light armor');
  let ac = 10 + m[1]; if (armored) { const x = A.AC.match(/^(\d+)( \+ DEX)?(?: \(max \+(\d)\))?/); ac = +x[1] + (x[2] ? Math.min(m[1], x[3] ? +x[3] : 99) : 0); } if (d.shield && K.tier === 2) ac += 2;
  const heavy = A && at === 2, weapons = d.weapons.map(n => { const w = R.weapon[n], p = wp(w); const use = w.Stat.split(' or ').map(a => AB.indexOf(a)); if (/shotgun/.test(w.Class) && d.specs.includes('Close Quarters')) use.push(1); const i = use.reduce((a, b) => (m[b] > m[a] ? b : a)); const ms = w.Modes ? w.Modes.split(', ') : []; return { n, w, ...(launcher(w) ? { rounds: ms.map(t => R.round[t]), dc: 8 + m[i] + (p ? pb : 0) } : {}), modes: ms, mode: ms.includes(d.state.mode[n]) ? d.state.mode[n] : ms[0], mag: +w.Mag || 0, left: Math.max(0, (+w.Mag || 0) - (d.state.fired[n] || 0)), prof: p, stat: AB[i], mod: m[i], hit: m[i] + (p ? pb : 0), dmg: withMod(w.Damage, m[i]) }; });
  const blades = weapons.filter(x => isMelee(x.w)).length, melee = Math.min(blades, caps.k), slots = weapons.length - melee + (d.shield && tier !== 'Heavy' ? 1 : 0); // melee weapons fill their own slots first
  if (slots > caps.w) problems.push(`${slots} weapon slots needed, but this loadout has ${caps.w}${blades > caps.k ? `, plus ${caps.k} for melee` : ''}`); if (gads > caps.g) problems.push(`${gads} gadgets, but this loadout holds ${caps.g}`); if (d.special.length > caps.s) problems.push(`${d.special.length} special gear items, but this loadout holds ${caps.s}`);
  if (['Low Profile', 'Overcoat', 'Black Tie'].includes(d.variant) && d.gadgets.includes('Door ram')) problems.push(`The door ram can't be concealed in ${d.variant}`);
  if (['Low Profile', 'Overcoat', 'Black Tie'].includes(d.variant)) weapons.filter(x => !/Concealable/.test(x.w.Properties)).forEach(x => problems.push(`The ${x.n} can't be concealed in ${d.variant}`));
  weapons.filter(x => !x.prof).forEach(x => problems.push(`Not proficient with the ${x.n}`));
  const cost = o => parseInt(o?.Cost, 10) || 0, team = n => /per team/.test(R.special[n].Cost);
  const spent = d.weapons.reduce((a, n) => a + cost(R.weapon[n]), 0) + cost(A) + (d.shield ? 2 : 0) + d.gadgets.reduce((a, n) => a + cost(R.gadget[n]), 0) + d.special.filter(n => !team(n)).reduce((a, n) => a + cost(R.special[n]), 0) + d.kits.filter(k => k !== d.kit).length * 2;
  const kitOk = k => !!R.kit[k] && (bg?.kit === k || (R.kit[k]['Proficient skillsets'].includes(d.skillset) && (k !== "Poisoner's kit" || d.specs.includes('Assassin')))), freeKits = Object.keys(R.kit).filter(k => k !== 'MedKit' && kitOk(k));
  if (!d.kit) problems.push('Choose your free kit'); else if (!kitOk(d.kit)) problems.push(`Your free kit must be one your skillset or background is proficient with`);
  const budget = 4 + 2 * Math.floor((d.cl - 1) / 2) + 2 * feat('Deep Pockets'), medkit = d.kits.includes('MedKit'), allKits = [...new Set([d.kit, ...d.kits])].filter(Boolean);
  const kits = allKits.filter(k => k !== 'MedKit').map(k => { const s = AB.indexOf(R.kit[k].Stat), p = kitOk(k), ch = parseInt(R.kit[k].Charges, 10) || 0; return { n: k, stat: AB[s], prof: p, mod: m[s] + (p ? pb : 0), max: ch, spare: /spare/.test(R.kit[k].Charges), key: `kit/${k}` }; });

  const max = (d.hpRoll || K.hp) + K.con * ((d.cl >= 4) + (d.cl >= 7) + (d.cl >= 10)), downMax = ac + 5 * feat('Hard to Kill'), sp = 2 + Math.floor((d.cl - 1) / 2) + feat('Reserves'), hp = Math.max(0, max - d.state.hurt);
  const bleed = d.state.wounds.reduce((a, w) => a + w.b, 0), down = hp ? 0 : Math.min(downMax, d.state.down), conds = new Set(); if (bleed) conds.add('Bleeding'); if (!hp) conds.add('Downed'); if (d.state.exh) conds.add('Exhausted'); if (d.state.exh > 3) conds.add('Unconscious'); for (const c of d.state.conds) conds.add(c);
  return { bg, past, open, gads, pocket, signMax, bleed, downMax, mastered, pockets, downLeft: downMax - down, dead: !hp && down >= downMax, conds, st, m, pb, points, incLeft, incs, saves: AB.map((_, i) => m[i] + (K.saves.includes(i) ? pb : 0)), saveProf: K.saves, list, picks: want, chosen, prof, expert, skill, passive: n => 10 + skill(n), nSpec, nFeat, features, tier, maxTier: TIERS[K.tier], caps, slots, melee, weapons, kits, freeKits, medkit, ac, speed: speeds(st[1], heavy).walk, speeds: speeds(st[1], heavy), heavy: !!heavy, shave: d.cl >= 5, init: m[1] + 2 * feat('Alert'), max, hp, sp, spLeft: Math.max(0, sp - d.state.sp), budget, spent, over: Math.max(0, spent - budget), mags: Math.max(0, caps.m - d.state.mags), problems, baseHp: K.hp, hpDice: `3d${K.die}`, canUse: n => !!wp(R.weapon[n]), armorOk: n => TIERS.indexOf(R.armor[n].Class) <= K.tier, kitOk, medHeal: 10 + (prof.has('Medicine') ? pb : 0) };
}
// Damage comes off temporary HP, then HP. Once an agent is downed it eats into their downed HP instead.
export function hurt(d, n, R) {
  const s = d.state, x = derive(d, R); s.hurt = Math.min(s.hurt, x.max); const soak = Math.min(s.tmp, n); s.tmp -= soak; n -= soak;
  if (x.hp > 0) { s.hurt = Math.min(x.max, s.hurt + n); s.down = 0; if (s.hurt >= x.max) s.tmp = 0; } else s.down = Math.min(x.downMax, s.down + n);
}
// n strikes against cover i. Any strike leaves the agent Suspected, and the third blows that cover.
export function strike(d, i, n) {
  const s = d.state, was = s.strikes[i], now = s.strikes[i] = Math.min(3, Math.max(0, was + n)), c = new Set(s.conds);
  if (now === 3 && was < 3) { c.delete('Suspected'); c.add('Blown'); } else if (n > 0 && now < 3) c.add('Suspected');
  if (was === 3 && now < 3 && !s.strikes.includes(3)) c.delete('Blown'); if (!s.strikes.some(Boolean)) c.delete('Suspected'); s.conds = [...c];
}
// A long rest fixes the body, not the trouble the agent is in. A new mission clears everything but being held.
const LASTS = ['Captured', 'Restrained', 'Charmed', 'Suspected', 'Blown', 'Hunted', 'Tagged', 'Off Comms'];
export function recover(d, mission) { const s = d.state; s.conds = s.conds.filter(c => (mission ? c === 'Captured' : LASTS.includes(c))); s.exh = mission ? 0 : Math.max(0, s.exh - 1); if (mission) { s.strikes = [0, 0, 0]; s.fired = {}; s.loaded = {}; } }
export function heal(d, n, R) { const s = d.state; s.hurt = Math.max(0, Math.min(s.hurt, derive(d, R).max) - n); s.down = 0; }
// The job an agent had before the agency. 'Your own' mixes two skills, a kit and a habit from the list.
export const OWN = 'Your own', bgKits = R => [...new Set(Object.values(R.bg).map(b => b.kit))];
export function background(d, R) {
  if (d.bg !== OWN) { const b = R.bg[d.bg]; return b ? { ...b, name: d.bg, loose: d.loose || b.loose } : null; }
  const h = Object.values(R.bg).find(b => b.habit === d.own.habit); return { name: d.own.job || 'Your own background', skills: d.own.s.filter(Boolean), kit: d.own.kit, habit: h?.habit || '', t: h?.t || '', loose: d.loose, about: '' };
}
// Leveling up spends banked medals. 0 means there's no next level, or not enough to pay for it.
export const nextCost = d => (d.cl < 10 ? MEDALS[d.cl + 1] - MEDALS[d.cl] : 0), canLevel = d => d.cl < 10 && d.medals >= nextCost(d);
export const card = (d, x) => ({ hp: x.hp, max: x.max, ac: x.ac });

/* The live table */
// '2d6+1d4-1' becomes { dice: [[2, 6], [1, 4]], mod: -1 }, or null if it isn't dice.
export function parseDice(t) {
  t = String(t).toLowerCase().replace(/\s/g, '').replace(/−/g, '-'); if (!/^\d*d\d+([+-]\d*d\d+|[+-]\d+)*$/.test(t)) return null; const dice = []; let mod = 0;
  for (const [, s, n, f, flat] of t.matchAll(/([+-]?)(?:(\d*)d(\d+)|(\d+))/g)) { if (flat) mod += (s === '-' ? -1 : 1) * flat; else if (s === '-') return null; else dice.push([+(n || 1), +f]); }
  return dice.length <= 8 && dice.every(([n, f]) => n > 0 && n <= 40 && f > 1 && f <= 100) && dice.reduce((a, q) => a + q[0], 0) <= 60 && Math.abs(mod) <= 60 ? { dice, mod } : null;
}
// The one place that says how a weapon can be used, for attacks and damage alike. Firing modes belong here.
// adv: what this mode does to the attack roll. best: roll the damage twice and keep the higher.
// Launchers fire one round at a time and pick what kind, so a kind of round stands where a firing mode would.
export const COSTS = { Bolt: 1, Semi: 2, Burst: 3, Full: 5 };
export const modeText = q => `${q.dice.map(([n, f]) => `${n}d${f}`).join('+')}${q.mod ? sign(q.mod) : ''}${q.best ? ', best of 2' : ''}`;
// Spends the rounds for one attack. Too few left still gives one normal attack, which empties the gun. Suppressing costs double and needs all of it.
// Returns null if the gun can't do it, or { mode, last }.
export function shoot(d, n, R, mode, suppress) {
  const w = R.weapon[n], left = w.Mag - (d.state.fired[n] || 0), cost = (COSTS[mode] ?? 1) * (suppress ? 2 : 1); if (left <= 0 || (suppress && (mode === 'Bolt' || left < cost))) return null;
  d.state.fired[n] = Math.min(+w.Mag, w.Mag - left + cost); return { last: left < cost, mode: left < cost ? w.Modes.split(', ')[0] : mode };
}
// Uses one spare mag, or two for a belt. Rounds left in the old one are lost.
export const spares = w => (/Belt-fed|Bulky ammo/.test(w.Properties) ? 2 : 1), launcher = w => /launcher/.test(w.Class), canSuppress = (w, d, mode) => mode !== 'Bolt' && !launcher(w) && (/Suppression/.test(w.Properties) || d.feats.includes('Kill Zone'));
export const propOf = (R, p) => { const k = p.replace(/ \(.*\)/, ''); return R.prop[k] || R.prop[k + ' (garrote)']; };
export function reload(d, n, R) { const k = spares(R.weapon[n]); if (!d.state.fired[n] || /Disposable/.test(R.weapon[n].Properties) || derive(d, R).mags < k) return false; d.state.mags += k; delete d.state.fired[n]; delete d.state.loaded[n]; return true; }
// Field items. Which guns take a special magazine, loading one, and using anything else up. Some do their work on the sheet straight away.
export const takes = (n, w) => /pistol|SMG|assault/.test(w.Class) && (n !== 'Subsonic magazine' || /Suppressed/.test(w.Properties));
const spend = (d, n) => { const i = d.field.indexOf(n); if (i < 0) return false; d.field.splice(i, 1); return true; };
export function loadMag(d, n, gun) { if (!spend(d, n)) return false; d.state.mags++; delete d.state.fired[gun]; d.state.loaded[gun] = n; return true; }
export function useField(d, n) { if (!spend(d, n)) return false; const s = d.state; if (n === 'Stim shot') s.tmp = Math.max(s.tmp, 8); if (n === 'Clotting foam') s.wounds.forEach(w => { w.b = 0; }); if (n === 'Broad antidote') s.conds = s.conds.filter(c => !/^(Poisoned|Drugged)$/.test(c)); return true; }
// A new mission: site-specific items are gone, the rest carry over, and only once-a-campaign uses stay spent.
export function newMission(d, R) { recover(d, true); d.field = d.field.filter(n => !/Site-specific/.test(R.field[n].Effect)); const s = d.state; s.used = Object.fromEntries(Object.entries(s.used).filter(([k]) => k.endsWith('/campaign'))); s.mags = 0; }
export function modes({ n, w, mod: m, rounds }, d) {
  if (rounds) return rounds.map(q => ({ t: q.Round, cost: 1, blast: true, dice: parseDice(q.Damage)?.dice || [], mod: 0, radius: q.Radius }));
  const gun = /firearm|Rifle|Heavy/.test(w.Class), cuts = /^Knife/.test(w.Class), o = (t, x, e) => ({ t, ...x, mod: x.mod + m, gun, cuts, ...e }), fist = d.feats.includes('Iron Fist') ? { dice: [[1, 6]], mod: 0 } : d.feats.includes('Hand-to-Hand') ? { dice: [[1, 4]], mod: 0 } : { dice: [], mod: 1 };
  if (n === 'Unarmed strike') return [o('', fist)]; if (/unarmed/.test(w.Damage)) return [o('', { dice: [...fist.dice, [1, 4]], mod: fist.mod })];
  const out = w.Damage.split(', ').map(t => { const q = t.match(/^(\d+d\d+)(?: (\w+))?$/); return q && o(q[2] ? q[2][0].toUpperCase() + q[2].slice(1) : '', parseDice(q[1])); }).filter(Boolean); if (!w.Modes) return out;
  return w.Modes.split(', ').map(t => ({ ...out[0], t, cost: COSTS[t], ...(t === 'Burst' ? { adv: -1, dice: out[0].dice.map(([n, f]) => [n + 1, f]) } : t === 'Full' ? { best: true } : {}) }));
}
// Every agent is proficient with an unarmed strike. It uses STR, or STR or DEX with Hand-to-Hand, which also adds a second strike and martial moves.
export const unarmed = (d, x, R) => { const h = d.feats.includes('Hand-to-Hand'), dex = h && x.m[1] > x.m[0], m = x.m[dex ? 1 : 0];
  return { n: 'Unarmed strike', w: { Class: 'Unarmed', Damage: '1', Properties: h ? 'Blunt. A 6 knocks out. A second strike as a bonus action. Once a turn on a hit: Disarm, Trip, Shove or Grab (both hands free)' : 'Blunt. A 6 knocks out' }, stat: dex ? 'DEX' : 'STR', mod: m, hit: m + (/unarmed/i.test(R.cls[d.skillset].p.Weapons) ? x.pb : 0) }; };
// What a damage roll does to this target. q is the roll's dice. A vest turns a firearm's torso hit into a non-vital one.
// q.nohead: an enemy without the Marksman tag fired it, so a 6 is a vital hit, not a headshot. A vest doesn't stop that one: it isn't a torso hit.
export function impact(q, mod, { vest, mook } = {}) {
  const { hit, sum, gun, cuts } = q, low = !!(q.nohead && gun && hit === 6), saved = !!(vest && gun && (hit === 4 || hit === 5)), mult = saved ? 1 : low ? 2 : hit > 5 ? (gun ? 3 : 1) : hit > 3 ? 2 : 1, bleeds = (gun || cuts) && !saved;
  return { dmg: Math.max(1, sum * mult + mod), mult, bleed: !bleeds ? 0 : hit > 3 ? 6 : 4, vital: hit > 3 && !saved, kill: !!(mook && gun && hit === 6 && !low), name: saved ? 'stopped by the vest' : hit < 4 ? 'non-vital' : hit < 6 || low ? 'vital' : gun ? 'headshot' : 'decisive blow' };
}
// Only enemies with the Marksman tag land true headshots with a firearm. Melee 6s are decisive blows for everyone.
export const marksman = (R, f) => !!R.foe[f?.block]?.marksman;
// Close Shave, every skillset's CL5 feature. The save is DEX or CON against the attack roll's total. Halving rounds down, to at least 1.
export const SHAVE = 'Close Shave', SHAVE_TEXT = 'As a reaction when an attack hits you, make a DEX or CON save (your choice) against the attacker\'s attack roll total. Declare it as soon as the hit lands, before the impact die is rolled. On a success you take half the damage. It doesn\'t change the hit: a headshot is still a headshot, tripled and then halved. Against a melee decisive blow, a success also stops the blow from knocking you out or downing you outright: you only go down if the halved damage takes you to 0 HP. A natural 20 always passes and a natural 1 always fails. It uses your one reaction for the round.';
export const halved = n => Math.max(1, Math.floor(n / 2));
export const shaved = (save, atk) => { const nat = save.dice?.sum; return nat === 20 || (nat !== 1 && save.total >= atk.total); };
// Speeds in yards per round. Walk is 4, plus 1 for every 2 DEX above 10. Heavy armor takes 1 off every speed.
export const PACES = ['crawl', 'crouch', 'walk', 'run'], PACE = { crawl: 'Crawl', crouch: 'Crouch', walk: 'Walk', run: 'Run' };
export const PACE_TEXT = { crawl: 'Half your Walk. You\'re Prone: safe while Pinned Down, and the quietest way to move. Standing up costs half your movement.', crouch: 'Walk − 2, at least 2. Half cover counts as three-quarter cover for you.', walk: 'The default.', run: 'Twice your Walk. Disadvantage on Stealth and attacks that turn, and anyone nearby hears you.' };
export function speeds(dex, heavy) { const w = 4 + Math.max(0, Math.floor((dex - 10) / 2)), o = { crawl: Math.floor(w / 2), crouch: Math.max(2, w - 2), walk: w, run: 2 * w }; if (heavy) for (const k of PACES) o[k] = Math.max(1, o[k] - 1); return o; }
// Bleeding at the end of each finished round, once. A wound from round r first deals damage at the end of round r + 1.
// The sheet remembers the last round it paid for, so reloading or opening it late never charges twice or skips one.
export function endRounds(d, fight, from, R) {
  const s = d.state; let lost = 0; if (s.bled.f !== fight.id) { s.bled = { f: fight.id, r: Math.max(0, (from || 1) - 1) }; s.wounds.forEach(w => { w.r = 0; }); }
  for (let k = s.bled.r + 1; k < fight.round; k++) { const n = s.wounds.reduce((a, w) => a + (w.r < k ? w.b : 0), 0); if (n) { hurt(d, n, R); lost += n; } s.bled.r = k; }
  return lost;
}
export const hasVest = d => /Kevlar vest|Plate carrier/.test(d.armor);

/* Enemies */
// The numbers a new enemy starts with: its block, up to two variants, and the armor an Armored one wears. Armor sets AC before Bulky takes 1 off.
export const VARIANTS = ['Bulky', 'Veteran', 'Lookout', 'Armored'];
const armorAc = (A, dex) => { const q = A.AC.match(/^(\d+)( \+ DEX)?(?: \(max \+(\d)\))?/); return +q[1] + (q[2] ? Math.min(dex, q[3] ? +q[3] : 99) : 0); };
export function buildFoe(R, block, { v = [], armor = '' } = {}) {
  const B = R.foe[block], has = x => v.includes(x), A = has('Armored') && armor !== 'Riot shield' ? R.armor[armor] : null, hp = has('Bulky') ? Math.round(B.hp * 2.5) : B.hp, state = {};
  if (v.length) state.v = v.slice(0, 2); if (A) state.armor = armor;
  return { block, hp, max: hp, ac: (A ? armorAc(A, B.dex) : B.ac) - (has('Bulky') ? 1 : 0), atk: B.atk + (has('Veteran') ? 1 : 0) - (has('Lookout') ? 1 : 0), dex: B.dex, mook: B.tier === 'Mook', vest: A ? /Kevlar vest|Plate carrier/.test(armor) : B.vest, state };
}
// Everything else on the block, worked out from what's stored. An enemy someone typed in by hand has no block, and gets the plain version.
export function foeStats(R, f) {
  const st = f.state || {}, v = st.v || [], has = x => v.includes(x), B = R.foe[f.block], tiers = Object.keys(R.ftier), n = t => +String(t).replace('−', '-') || 0;
  const saves = Object.fromEntries(AB.map(a => [a, 0])); for (const [, a, x] of (B?.saves || '').matchAll(/([A-Z]{3}) ([+−-]\d+)/g)) saves[a] = n(x);
  const tier = B?.tier || (f.mook ? 'Mook' : 'Professional'), brk = has('Bulky') || f.block === 'Bulky Thug' ? tiers[Math.min(tiers.indexOf(tier) + 1, 3)] : tier, dc = has('Veteran') ? 1 : 0;
  const cls = w => (/^Knife|^Throwing/.test(w.Class) ? 'blade' : launcher(w) ? 'blast' : /firearm|Rifle|Heavy/.test(w.Class) ? 'gun' : 'blunt');
  // A rogue agent carries an agent's weapons, with +3 on the ones that use DEX.
  const own = (st.arms || []).filter(k => R.weapon[k]).map(k => { const w = R.weapon[k], first = (w.Modes || '').split(', ')[0], d = w.Damage.match(/^\d+d\d+/); return [k, d ? d[0] + (/DEX/.test(w.Stat) && !launcher(w) ? '+3' : '') : '1', cls(w), { r: /\d/.test(w.Range) ? w.Range : '', ...(+w.Mag ? { m: launcher(w) ? +w.Mag : Math.max(1, Math.floor(w.Mag / (COSTS[first] || 1))), u: launcher(w) ? 'rounds' : 'mag' } : {}), k }]; });
  const w = [...(B?.w || []), ...own].map(([name, dice, kind, x = {}]) => {
    const q = parseDice(dice) || { dice: [], mod: 1 }, W = R.weapon[x.k], plus = has('Bulky') && /blade|blunt/.test(kind) ? 2 : 0, d = q.dice, mod = q.mod + plus, fire = kind === 'gun' && W?.Modes ? W.Modes.split(', ') : [''], rounds = kind === 'blast' ? W.Modes.split(', ').map(t => R.round[t]) : null;
    return { name, kind, range: x.r || '', max: x.m || 0, unit: x.u || '', left: Math.max(0, (x.m || 0) - (st.shot?.[name] || 0)), dice: modeText({ dice: d, mod }) || '1', rounds, props: W?.Properties || '',
      modes: rounds ? [] : fire.map((t, i) => ({ t: t && fire.length > 1 && i ? `${name}, ${t.toLowerCase()}` : name, short: t, w: name, cost: x.m ? (i && { Burst: 2, Full: 3 }[t]) || 1 : 0, mod, gun: kind === 'gun', cuts: kind === 'blade', dice: t === 'Burst' ? d.map(([a, c], j) => [a + (j ? 0 : 1), c]) : d, ...(t === 'Burst' ? { adv: -1 } : {}), ...(t === 'Full' ? { best: true } : {}) })) };
  });
  const big = has('Bulky') ? R.foe['Bulky Thug'].traits : [], lift = a => (dc && a.dc ? { ...a, dc: a.dc + dc, t: a.t.replace(`DC ${a.dc}`, `DC ${a.dc + dc}`) } : a);
  return { B, st, v, tier, marksman: !!B?.marksman, saves, per: n(B?.per) + (has('Veteran') ? 2 : 0) + (has('Lookout') ? 3 : 0), w, breaks: R.ftier[brk].breaks, brk: /Never/.test(R.ftier[brk].breaks) ? 0 : 12, quiet: R.ftier[tier].down,
    traits: [...(B?.traits || []), ...big].map(lift), acts: (B?.acts || []).map(lift), reacts: (B?.reacts || []).map(lift) };
}

/* Planned encounters */
export const ARRIVE = { start: 'At the start', round: 'At round', alarm: 'When the alarm reaches', call: 'When I say so' };
// Accepts anything that was ever saved and returns a complete, safe plan.
export function cleanPlan(x, R) {
  const o = v => (v && typeof v === 'object' ? v : {}), list = v => (Array.isArray(v) ? v : []); x = o(x);
  const groups = list(x.groups).slice(0, 12).map((g, i) => { g = o(g); const k = g.when in ARRIVE ? g.when : i ? 'call' : 'start'; return { id: str(g.id, 12) || 'g' + i, name: str(g.name, 60), when: k, n: k === 'alarm' ? num(g.n, 1, 3, 2) : num(g.n, 1, 99, 3),
    foes: list(g.foes).filter(f => R.foe[f?.block]).slice(0, 20).map((f, j) => ({ id: str(f.id, 12) || `f${i}-${j}`, block: f.block, name: str(f.name, 50), q: num(f.q, 1, 12, 1), v: arr(f.v).filter(v => VARIANTS.includes(v) && !(v === 'Bulky' && f.block === 'Bulky Thug')).slice(0, 2), armor: R.armor[f.armor] && f.armor !== 'Riot shield' ? f.armor : 'Kevlar vest', hidden: !!f.hidden, ...(f.block === 'Rogue Agent' ? { state: { sk: R.cls[f.state?.sk] ? f.state.sk : '', spec: str(f.state?.spec, 60), arms: [0, 1, 2].map(i => (R.weapon[f.state?.arms?.[i]] ? f.state.arms[i] : '')) } } : {}) })) }; });
  const team = list(x.team).slice(0, 12).map(o).filter(a => a.sk === 'Sharpshooter' || a.sk === 'Bruiser' || CF.light.includes(a.sk)).map(a => ({ sk: a.sk, cl: num(a.cl, 1, 10, 1), name: str(a.name, 40) }));
  return { team, groups: groups.length ? groups : [{ id: 'g0', name: '', when: 'start', n: 1, foes: [] }], notes: Object.fromEntries(['setup', 'tactics', 'ends', 'loot'].map(k => [k, str(o(x.notes)[k], 2000)])) };
}
export const heads = g => g.foes.reduce((a, f) => a + f.q, 0);
/* Danger Rating. Every agent and enemy has a combat factor (CF), measured in simulated firefights with a Security Guard as 1.
   DR = the enemies' CF ÷ the team's average CF. Read it against the number of agents: a DR equal to the headcount is a Hard fight. */
export const CF = {
  light: ['Faceman', 'Handler', 'Infiltrator', 'Tech Operative'],
  agent: { light: [1.4, 1.4, 1.5, 1.7, 2.3, 2.3, 2.4, 2.8, 3.0, 3.2], Sharpshooter: [2.0, 2.0, 2.0, 2.2, 2.8, 3.1, 3.2, 3.5, 3.8, 4.1], Bruiser: [2.2, 2.4, 2.7, 2.9, 3.8, 4.1, 4.5, 4.8, 5.0, 5.3] },
  foe: { Thug: 0.4, 'Bulky Thug': 0.7, 'Security Guard': 1, 'Counter-spy': 1.1, Grenadier: 1.5, Bodyguard: 2.3, Assaulter: 2.2, Sniper: 2.3, Breacher: 2.4, 'Machine Gunner': 2.4, 'Rocket Gunner': 2.9, 'Rogue Agent': 3.2, 'Special Operator': 3.4 },
  variant: { Bulky: 1.35, Veteran: 1.1, Lookout: 0.95, Armored: 1.2 },
  outnumbered: 1.3, // when there are more than twice as many enemies as agents
  bands: [[0.5, 'Easy', 'Agents rarely go down.'], [0.75, 'Medium', 'An agent may go down.'], [1.25, 'Hard', 'Expect about one agent in four to go down.'], [1.75, 'Deadly', 'Expect half the team to go down. The team can lose a straight fight.'], [Infinity, 'Suicidal', 'The team will most likely lose a straight fight.']],
};
export const agentCF = (sk, cl) => (CF.agent[CF.light.includes(sk) ? 'light' : sk] || CF.agent.light)[Math.min(10, Math.max(1, Math.round(cl) || 1)) - 1];
export const foeCF = (block, v = []) => v.reduce((a, x) => a * (CF.variant[x] || 1), CF.foe[block] ?? 1);
// How hard the encounter is for this team, at the start and once every group has arrived.
export function rate(plan, team) {
  const n = team.length || 1, avg = team.length ? team.reduce((a, t) => a + agentCF(t.sk, t.cl), 0) / n : agentCF('Faceman', 1);
  const at = gs => {
    const fs = gs.flatMap(g => g.foes), h = fs.reduce((a, f) => a + f.q, 0), many = h > 2 * n, cf = fs.reduce((a, f) => a + f.q * foeCF(f.block, f.v), 0) * (many ? CF.outnumbered : 1), per = cf / avg / n;
    return { heads: h, many, cf: Math.round(cf * 10) / 10, dr: Math.round(cf / avg * 10) / 10, per, band: h ? CF.bands.findIndex(b => per <= b[0]) : -1 };
  };
  return { n, avg: Math.round(avg * 100) / 100, start: at(plan.groups.filter(g => g.when === 'start')), all: at(plan.groups) };
}
// What the enemy needs to go into a fight or onto a map.
export const readyFoe = (R, f) => { const q = buildFoe(R, f.block, { v: f.v, armor: f.armor }); if (f.state) Object.assign(q.state, f.state); return q; };
export const due = (g, round, alarm) => (g.when === 'round' ? round >= g.n : g.when === 'alarm' ? alarm >= g.n : g.when === 'start');
