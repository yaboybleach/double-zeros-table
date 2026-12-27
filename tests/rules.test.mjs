import fs from 'node:fs'; import test from 'node:test'; import assert from 'node:assert/strict';
import { clean, derive, SKILLSETS, rollStats, rollHp, total, assign, hurt, heal, strike, recover, parseDice, modes, unarmed, impact, endRounds, hasVest, shoot, canSuppress, propOf, reload, COSTS, loadMag, useField, newMission, speeds, marksman, shaved, halved, SHAVE } from '../site/rules.js';
const load = f => JSON.parse(fs.readFileSync(new URL('../site/' + f, import.meta.url))), R = { ...load('rules.json'), foe: load('foes.json') }, mk = o => { const d = clean(o, R); return [d, derive(d, R)]; };
test('Wren, the prototype Infiltrator, comes out the same', () => {
  const [, x] = mk({ skillset: 'Infiltrator', cl: 3, st: [10, 15, 13, 10, 10, 14], bg: 'Stunt Performer', skills: ['Stealth', 'Deception', 'Sleight of Hand'], specs: ['Thief'], variant: 'Low Profile', armor: 'Armored suit lining', weapons: ['MP5', 'Throwing knives (3)'], gadgets: ['Smoke pellet pack'], special: ['Secure comms headset'], kit: 'Lockpicking kit' });
  assert.deepEqual([x.st, x.max, x.ac, x.speed, x.sp, x.budget, x.spent, x.skill('Stealth'), x.skill('Perception'), x.saves[1], x.weapons[0].hit, x.points], [[10, 17, 13, 10, 10, 15], 17, 14, 7, 3, 6, 6, 7, 0, 5, 5, 0]);
  assert.deepEqual(x.problems, []);
});
test('level table', () => { const at = cl => mk({ skillset: 'Bruiser', cl })[1]; assert.deepEqual([1, 4, 7, 10].map(l => [at(l).max, at(l).pb, at(l).sp, at(l).budget]), [[25, 2, 2, 4], [29, 3, 3, 6], [33, 4, 5, 10], [37, 5, 6, 12]]); });
test('heavy armor, shield and speed', () => { const [, x] = mk({ skillset: 'Bruiser', variant: 'Assault', armor: 'Assault armor', shield: true, st: [8, 14, 8, 8, 8, 8] }); assert.equal(x.ac, 19); assert.equal(x.speed, 5); assert.deepEqual(x.speeds, { crawl: 2, crouch: 3, walk: 5, run: 11 }); });
test('four speeds from DEX', () => { const at = dex => speeds(dex); assert.deepEqual([8, 10, 11, 14, 18].map(at), [{ crawl: 2, crouch: 2, walk: 4, run: 8 }, { crawl: 2, crouch: 2, walk: 4, run: 8 }, { crawl: 2, crouch: 2, walk: 4, run: 8 }, { crawl: 3, crouch: 4, walk: 6, run: 12 }, { crawl: 4, crouch: 6, walk: 8, run: 16 }]); assert.deepEqual(speeds(10, true), { crawl: 1, crouch: 1, walk: 3, run: 7 }); assert.deepEqual(mk({ skillset: 'Faceman', st: [8, 14, 8, 8, 8, 8] })[1].speeds, speeds(14)); });
test('Close Shave arrives at CL5 for every skillset, as a reaction', () => { for (const s of SKILLSETS) { assert.ok(!mk({ skillset: s, cl: 4 })[1].features.some(f => f.n === SHAVE), s); const x = mk({ skillset: s, cl: 5 })[1], f = x.features.find(f => f.n === SHAVE); assert.ok(x.shave && f && /\ba reaction\b/.test(f.text), s); }
  const atk = { total: 15 }; assert.ok(shaved({ total: 15, dice: { sum: 9 } }, atk)); assert.ok(!shaved({ total: 14, dice: { sum: 9 } }, atk)); assert.ok(shaved({ total: 5, dice: { sum: 20 } }, atk)); assert.ok(!shaved({ total: 30, dice: { sum: 1 } }, atk)); assert.deepEqual([halved(17), halved(1)], [8, 1]); });
test('no armor bonus without proficiency', () => { const [, x] = mk({ skillset: 'Faceman', armor: 'Assault armor', st: [8, 14, 8, 8, 8, 8] }); assert.equal(x.ac, 12); assert.ok(x.problems.some(p => /Not proficient with the Assault/.test(p))); });
test('medium armor caps DEX', () => assert.equal(mk({ skillset: 'Sharpshooter', variant: 'Tactical', armor: 'Plate carrier', st: [8, 15, 8, 8, 8, 8] })[1].ac, 16));
test('per-mission uses grow at CL5 and CL9', () => { const u = cl => mk({ skillset: 'Handler', cl })[1].features.find(f => f.n === 'Command Presence').uses[0].max; assert.deepEqual([4, 5, 9].map(u), [3, 4, 5]); });
test('every skillset has full text at every level', () => { for (const s of SKILLSETS) for (let cl = 1; cl <= 10; cl++) { const C = R.cls[s], [, x] = mk({ skillset: s, cl, specs: C.specs, feats: C.feats }); for (const f of x.features) assert.ok(f.text.length > 20, s + f.n); assert.ok(x.list.length >= 6 && x.freeKits.length, s); assert.ok([x.max, x.ac, x.speed, ...x.saves].every(Number.isFinite)); } });
test('junk data is made safe', () => { for (const j of [null, 5, [], { st: 'x', state: 3, cl: 1e99, weapons: [{}], used: 1 }, { state: { used: { a: 'b' } } }]) assert.ok(Number.isFinite(mk(j)[1].max)); });
test('saving and reloading never changes a sheet', () => { for (const s of SKILLSETS) { const a = clean({ skillset: s, cl: 5 }, R); assert.deepEqual(clean(JSON.parse(JSON.stringify(a)), R), a); assert.equal(derive(clean(a, R), R).max, derive(a, R).max); } });

test('stat rolls: 4d6, no 1s, drop the lowest', () => { const seq = [1, 6, 1, 1, 2, 3, 4]; let i = 0; const q = rollStats(() => seq[i++ % seq.length])[0]; assert.deepEqual(q, [6, 4, 3, 2]); assert.equal(total(q), 13); const die = n => 1 + Math.floor(Math.random() * n); let sum = 0; for (let k = 0; k < 5000; k++) for (const r of rollStats(die)) { assert.ok(r.every(v => v > 1)); sum += total(r); } assert.ok(Math.abs(sum / 30000 - 13.43) < 0.1, sum / 30000); });
test('assigning rolls swaps, and survives a save', () => { const d = clean({ method: 'rolled', rolls: [[6, 6, 6, 2], [5, 5, 5, 2], [4, 4, 4, 2], [3, 3, 3, 2], [3, 3, 2, 2], [2, 2, 2, 2]], rolled: 1 }, R); assign(d, 1, 0); assert.deepEqual(d.st, [15, 18, 12, 9, 8, 6]); assign(d, 1, 0); assert.deepEqual(d.st, [15, 18, 12, 9, 8, 6]); assert.deepEqual(clean(JSON.parse(JSON.stringify(d)), R), d); });
test('faked rolls are thrown out', () => { assert.equal(clean({ method: 'rolled', rolls: Array(6).fill([9, 9, 9, 9]) }, R).rolls, null); });
test('HP dice by skillset', () => { assert.deepEqual(rollHp('Bruiser', n => n)[0], [12, 12, 12]); assert.deepEqual(rollHp('Handler', n => n)[0], [8, 8, 8]); });
test('carried items are kept and tidied', () => assert.deepEqual(clean({ items: [{ n: ' Keycard ', q: 2, t: 'Vault' }, { n: '' }, 7] }, R).items, [{ n: 'Keycard', q: 2, t: 'Vault' }]));

test('damage, downed HP and death', () => { const d = clean({ skillset: 'Infiltrator', st: [8, 14, 8, 8, 8, 8] }, R), x = () => derive(d, R); d.state.tmp = 3; hurt(d, 5, R); assert.deepEqual([x().hp, d.state.tmp], [15, 0]); hurt(d, 99, R); assert.deepEqual([x().hp, x().downLeft, x().dead, x().conds.has('Downed')], [0, 13, false, true]); hurt(d, 12, R); assert.equal(x().downLeft, 1); assert.deepEqual(clean(JSON.parse(JSON.stringify(d)), R), d); hurt(d, 4, R); assert.ok(x().dead); heal(d, 1, R); assert.deepEqual([x().hp, x().dead, x().downLeft], [1, false, 13]); });
test('bleeding adds up and shows as a condition', () => { const d = clean({ state: { wounds: [{ l: 'Arm', b: 3 }, { v: 1, b: 5 }, { b: 99 }, 4], conds: ['Stunned', 'Nonsense', 'Stunned', 'Bleeding'] } }, R), x = derive(d, R); assert.equal(x.bleed, 14); assert.deepEqual([...x.conds], ['Bleeding', 'Stunned']); d.state.wounds = []; assert.deepEqual([...derive(d, R).conds], ['Stunned']); });
test('old cover text is kept', () => { const d = clean({ covers: 'Elena, Canadian' }, R); assert.equal(d.aliases[0].s, 'Elena, Canadian'); assert.deepEqual(clean(JSON.parse(JSON.stringify(d)), R), d); });

test('weapons add the right stat to hit and damage', () => {
  const w = (o, n) => { const x = derive(clean({ weapons: [n], cl: 3, ...o }, R), R).weapons[0]; return [x.stat, x.hit, x.dmg]; }, bruiser = { skillset: 'Bruiser', st: [15, 8, 8, 8, 8, 8] }, shooter = { skillset: 'Sharpshooter', st: [8, 14, 8, 8, 8, 8] };
  assert.deepEqual(w(bruiser, 'M1014'), ['STR', 5, '2d8+3']); assert.deepEqual(w(bruiser, 'AKM'), ['STR', 5, '1d12+3']); assert.deepEqual(w(bruiser, 'M24'), ['DEX', 1, '2d10−1']);
  assert.deepEqual(w(shooter, 'AKM'), ['DEX', 5, '1d12+3']); assert.deepEqual(w(shooter, 'M1014'), ['STR', -1, '2d8−1']); assert.deepEqual(w({ ...shooter, specs: ['Close Quarters'] }, 'M1014'), ['DEX', 5, '2d8+3']); assert.deepEqual(w({ ...shooter, specs: ['Close Quarters'] }, 'MP5'), ['DEX', 5, '2d4+3']);
  assert.equal(w(bruiser, 'Throwing knives (3)')[2], '1d6+3 melee, 1d4+3 thrown'); assert.equal(w(bruiser, 'Brass knuckles')[2], '+1d4 to unarmed strikes'); assert.equal(w(bruiser, 'Garrote')[2], 'Grapple only');
  assert.equal(w({ skillset: 'Bruiser', st: [9, 10, 8, 8, 8, 8] }, 'M4')[2], '1d10');
});

test('every condition has a rule and a group', () => { const g = Object.values(R.condg).flat(); assert.equal(g.length, 28); assert.deepEqual(g, Object.keys(R.cond)); assert.ok(g.every(c => !/undefined/.test(R.cond[c]))); });
test('three strikes blow a cover', () => {
  const d = clean({}, R), s = d.state; strike(d, 0, 1); assert.deepEqual([s.strikes[0], s.conds], [1, ['Suspected']]); strike(d, 0, 2); assert.deepEqual([s.strikes[0], s.conds], [3, ['Blown']]);
  strike(d, 1, 1); assert.deepEqual(s.conds, ['Blown', 'Suspected']); assert.deepEqual(clean(JSON.parse(JSON.stringify(d)), R), d); recover(d); assert.deepEqual([s.strikes, s.conds], [[3, 1, 0], ['Blown', 'Suspected']]);
  strike(d, 0, -1); assert.ok(!s.conds.includes('Blown')); recover(d, true); assert.deepEqual([s.strikes, s.conds], [[0, 0, 0], []]);
});
test('exhaustion and rests', () => { const d = clean({ state: { exh: 9, conds: ['Poisoned', 'Captured', 'Hobbled'] } }, R), c = () => [...derive(d, R).conds]; assert.deepEqual(c(), ['Exhausted', 'Unconscious', 'Poisoned', 'Captured', 'Hobbled']); recover(d); assert.deepEqual(c(), ['Exhausted', 'Captured']); assert.equal(d.state.exh, 3); recover(d, true); assert.deepEqual(c(), ['Captured']); });

test('dice notation', () => { assert.deepEqual(parseDice(' 2d6 + 1d4 − 1'), { dice: [[2, 6], [1, 4]], mod: -1 }); assert.deepEqual(parseDice('d20'), { dice: [[1, 20]], mod: 0 }); for (const t of ['', '5', '2d', '2d6-1d4', '99d6', '1d1', '1d6+x', '1d6+99', '2d6;']) assert.equal(parseDice(t), null, t); });
test('every weapon can be rolled the ways its entry says', () => {
  const m = (n, o = {}) => { const d = clean({ skillset: 'Bruiser', st: [14, 10, 8, 8, 8, 8], weapons: [n], ...o }, R), x = derive(d, R); return modes(n === 'Unarmed strike' ? unarmed(d, x, R) : x.weapons[0], d); };
  for (const [n, w] of Object.entries(R.weapon)) if (n !== 'Garrote') { const l = m(n); assert.ok(l.length, n); assert.ok(l.every(q => Number.isFinite(q.mod) && (q.gun || q.cuts || q.blast || /Improvised/.test(w.Class))), n); }
  assert.deepEqual(m('Garrote'), []); assert.deepEqual(m('MP5').map(q => [q.t, q.dice, q.mod]), [['Semi', [[2, 4]], 0], ['Burst', [[3, 4]], 0]]); assert.deepEqual(m('AA-12').map(q => [q.t, q.dice, !!q.best]), [['Semi', [[2, 8]], false], ['Full', [[2, 8]], true]]); assert.deepEqual(m('Throwing knives (3)').map(q => [q.t, q.dice[0][1], q.gun, q.cuts]), [['Melee', 6, false, true], ['Thrown', 4, false, true]]);
  const s = derive(clean({ skillset: 'Bruiser', st: [14, 10, 8, 8, 8, 8] }, R), R).m[0]; assert.deepEqual(m('Unarmed strike').map(q => [q.dice, q.mod]), [[[], 1 + s]]); assert.deepEqual(m('Unarmed strike', { cl: 4, feats: ['Iron Fist'] })[0].dice, [[1, 6]]); assert.deepEqual(m('Brass knuckles')[0], { t: '', dice: [[1, 4]], mod: 1 + s, gun: false, cuts: false });
});
test('impact, vests and Mooks', () => {
  const i = (hit, o = {}, t) => { const q = impact({ hit, sum: 5, gun: true, ...o }, 2, t); return [q.dmg, q.bleed, q.kill]; };
  assert.deepEqual([i(3), i(4), i(6)], [[7, 4, false], [12, 6, false], [17, 6, false]]); assert.deepEqual(i(5, {}, { vest: true }), [7, 0, false]); assert.deepEqual(i(3, {}, { vest: true }), [7, 4, false]); assert.deepEqual(i(6, {}, { vest: true, mook: true }), [17, 6, true]);
  assert.deepEqual(i(5, { gun: false, cuts: true }, { vest: true }), [12, 6, false]); assert.deepEqual(i(6, { gun: false, cuts: true }, { mook: true }), [7, 6, false]); assert.deepEqual(i(5, { gun: false }), [12, 0, false]); assert.equal(impact({ hit: 1, sum: 1 }, -5).dmg, 1); assert.ok(hasVest({ armor: 'Kevlar vest' }) && !hasVest({ armor: 'Tactical vest' }));
});
test('only Marksman enemies land headshots', () => {
  const i = (hit, o = {}, t) => { const q = impact({ hit, sum: 5, gun: true, nohead: true, ...o }, 2, t); return [q.dmg, q.bleed, q.kill, q.name]; };
  assert.deepEqual(i(6), [12, 6, false, 'vital']); assert.deepEqual(i(6, {}, { vest: true }), [12, 6, false, 'vital']); assert.deepEqual(i(5), [12, 6, false, 'vital']); assert.deepEqual(i(6, { gun: false, cuts: true }), [7, 6, false, 'decisive blow']);
  assert.deepEqual(Object.entries(R.foe).filter(([, f]) => f.marksman).map(([k]) => k), ['Sniper', 'Special Operator', 'Rogue Agent']); assert.ok(marksman(R, { block: 'Sniper' }) && !marksman(R, { block: 'Thug' }) && !marksman(R, {}));
});
test('bleeding is paid once per round, from the round after the hit', () => {
  const d = clean({ skillset: 'Bruiser' }, R), f = r => ({ id: 'fight-1', round: r }), s = d.state, go = (r, from) => endRounds(d, f(r), from, R), w = (b, r) => s.wounds.push({ l: '', v: false, b, r });
  w(1, 9); assert.equal(go(0), 0); assert.equal(go(1), 0); w(3, 1); assert.equal(go(2), 1, 'an old wound bleeds in round 1, the new one waits'); assert.equal(go(2), 0); assert.equal(go(3), 4); w(2, 3);
  const back = clean(JSON.parse(JSON.stringify(d)), R); assert.deepEqual(back, d); assert.equal(endRounds(back, f(3), 1, R), 0, 'a reload charges nothing'); assert.equal(endRounds(back, f(5), 1, R), 4 + 6, 'a closed sheet catches up'); s.wounds.forEach(q => { q.b = 0; }); assert.equal(go(9), 0);
  s.wounds = [{ l: '', v: false, b: 2, r: 8 }]; assert.equal(endRounds(d, { id: 'fight-2', round: 4 }, 3, R), 2, 'joining late only pays from then on'); assert.equal(s.hurt, 1 + 4 + 2);
});
test('enemies come from the stat blocks', () => { assert.deepEqual(Object.keys(R.foe), ['Thug', 'Bulky Thug', 'Security Guard', 'Bodyguard', 'Counter-spy', 'Assaulter', 'Breacher', 'Sniper', 'Machine Gunner', 'Grenadier', 'Rocket Gunner', 'Special Operator', 'Rogue Agent']); for (const f of Object.values(R.foe)) assert.ok(f.hp > 0 && f.ac > 9 && f.w.every(w => parseDice(w[1]))); assert.deepEqual([R.foe.Bodyguard.vest, R.foe.Assaulter.vest, R.foe.Thug.tier], [true, false, 'Mook']); });

test('firing modes spend rounds', () => {
  for (const [n, w] of Object.entries(R.weapon)) if (w.Mag) { assert.ok(+w.Mag > 0 && w.Modes.split(', ').every(m => R.mode[m] || R.round[m]), n); } for (const m in COSTS) assert.equal(R.mode[m].cost, COSTS[m]);
  const d = clean({ skillset: 'Bruiser', weapons: ['M4', 'M24'] }, R), g = n => derive(d, R).weapons.find(w => w.n === n); assert.deepEqual([g('M4').left, g('M4').mode, g('M24').mode], [30, 'Semi', 'Bolt']);
  shoot(d, 'M4', R, 'Semi'); assert.equal(g('M4').left, 28); for (let i = 0; i < 5; i++) assert.deepEqual(shoot(d, 'M4', R, 'Full'), { last: false, mode: 'Full' }); assert.equal(g('M4').left, 3);
  assert.equal(shoot(d, 'M4', R, 'Semi', true), null); assert.deepEqual(shoot(d, 'M4', R, 'Full'), { last: true, mode: 'Semi' }); assert.equal(g('M4').left, 0); assert.equal(shoot(d, 'M4', R, 'Semi'), null);
  assert.equal(shoot(d, 'M24', R, 'Bolt', true), null); shoot(d, 'M24', R, 'Bolt'); assert.equal(g('M24').left, 4); d.state.mode.M4 = 'Full'; assert.deepEqual(clean(JSON.parse(JSON.stringify(d)), R), d);
  const had = derive(d, R).mags; assert.ok(reload(d, 'M4', R)); assert.deepEqual([g('M4').left, derive(d, R).mags], [30, had - 1]); assert.equal(reload(d, 'M4', R), false); shoot(d, 'M4', R, 'Full', true); assert.equal(g('M4').left, 20);
  assert.deepEqual(clean({ weapons: ['M4'], state: { fired: { M4: 999, Nope: 3 }, mode: { M4: 'Burst' } } }, R).state.mode, {}); recover(d, true); assert.equal(g('M24').left, 5);
});
test('who is proficient with unarmed strikes', () => { const u = s => { const d = clean({ skillset: s, st: [14, 8, 8, 8, 8, 8] }, R), x = derive(d, R); return unarmed(d, x, R).hit - x.m[0]; }; assert.deepEqual(SKILLSETS.map(u), SKILLSETS.map(() => 2)); });
test('Hand-to-Hand', () => {
  const mk = (st, feats) => { const d = clean({ skillset: 'Infiltrator', cl: 4, st, feats }, R), x = derive(d, R); return [unarmed(d, x, R), x, d]; };
  const [u, x, d] = mk([8, 16, 10, 10, 10, 10], ['Hand-to-Hand']); assert.equal(u.stat, 'DEX'); assert.equal(u.mod, x.m[1]); assert.equal(u.hit, x.m[1] + x.pb); assert.deepEqual(modes(u, d)[0].dice, [[1, 4]]); assert.match(u.w.Properties, /Grab \(both hands free\)/);
  const [s] = mk([16, 8, 10, 10, 10, 10], ['Hand-to-Hand']); assert.equal(s.stat, 'STR');
  const [n, , nd] = mk([8, 16, 10, 10, 10, 10], []); assert.equal(n.stat, 'STR'); assert.deepEqual(modes(n, nd)[0].dice, []);
  const b = clean({ skillset: 'Bruiser', cl: 7, st: [16, 8, 10, 10, 10, 10], feats: ['Iron Fist', 'Hand-to-Hand'] }, R); assert.deepEqual(modes(unarmed(b, derive(b, R), R), b)[0].dice, [[1, 6]]);
  assert.match(R.feat['Hand-to-Hand'], /both your hands free/);
});
test('machine guns suppress without a feat and eat two spares a reload; suppressed guns carry their own distance', () => {
  const d = clean({ skillset: 'Bruiser', weapons: ['M249 SAW', 'M4', 'Suppressed pistol'] }, R), w = n => derive(d, R).weapons.find(q => q.n === n), m0 = derive(d, R).mags;
  assert.deepEqual([canSuppress(w('M249 SAW').w, d, 'Full'), canSuppress(w('M4').w, d, 'Full'), canSuppress(w('Suppressed pistol').w, d, 'Bolt')], [true, false, false]);
  shoot(d, 'M249 SAW', R, 'Full', true); assert.equal(w('M249 SAW').left, 190); assert.ok(reload(d, 'M249 SAW', R)); assert.equal(derive(d, R).mags, m0 - 2); d.state.mags = derive(d, R).caps.m - 1; shoot(d, 'M249 SAW', R, 'Full'); assert.equal(reload(d, 'M249 SAW', R), false, 'one spare is not enough'); 
  shoot(d, 'Suppressed pistol', R, 'Bolt'); assert.equal(w('Suppressed pistol').left, 7); const ear = n => R.weapon[n].Properties.match(/Suppressed \((\d+) yd\)/)?.[1]; assert.deepEqual(['Suppressed pistol', 'Walther PPK', 'MP5-SD', 'VSS', 'Stoner 96', 'MP5'].map(ear), ['5', '30', '50', '50', '80', undefined]);
  for (const q of Object.values(R.weapon)) for (const p of q.Properties.split(/[,.] /)) assert.ok(propOf(R, p) || /^(Takes|Standard|Can't)/.test(p), q.Weapon + ': ' + p); const who = s => { const x = derive(clean({ skillset: s }, R), R); return ['PKM', 'VSS', 'MP5-SD'].map(n => x.canUse(n)); }; assert.deepEqual([who('Bruiser'), who('Sharpshooter'), who('Infiltrator')], [[true, true, true], [false, true, false], [false, false, true]]);
});
test('launchers pick a round, spend one at a time and load their own way', () => {
  const d = clean({ skillset: 'Bruiser', cl: 1, st: [14, 8, 8, 8, 8, 8], weapons: ['AT4', 'RPG-7', 'Milkor MGL'], feats: ['Kill Zone'] }, R), w = n => derive(d, R).weapons.find(q => q.n === n), m0 = derive(d, R).mags, s = derive(d, R).m[0];
  assert.deepEqual([w('RPG-7').modes, w('Milkor MGL').modes, w('AT4').dc], [['Anti-tank', 'Fragmentation'], ['Explosive', 'Smoke', 'Concussion', 'Gas'], 8 + 2 + s]); assert.deepEqual(modes(w('RPG-7'), d).map(q => [q.dice, q.mod, q.radius]), [[[[6, 6]], 0, '2 yd'], [[[4, 6]], 0, '6 yd']]); assert.deepEqual(modes(w('Milkor MGL'), d).map(q => q.dice.length), [1, 0, 0, 0]);
  for (const n of ['AT4', 'RPG-7', 'Milkor MGL']) { shoot(d, n, R, w(n).mode); assert.equal(canSuppress(w(n).w, d, w(n).mode), false); } assert.deepEqual([w('AT4').left, w('RPG-7').left, w('Milkor MGL').left], [0, 0, 5]); assert.equal(shoot(d, 'AT4', R, 'Anti-tank'), null); assert.equal(reload(d, 'AT4', R), false, 'an AT4 is scrap once fired'); assert.ok(reload(d, 'RPG-7', R)); assert.equal(derive(d, R).mags, m0 - 2);
  for (const [n, q] of Object.entries(R.weapon)) if (/launcher/.test(q.Class)) for (const t of q.Modes.split(', ')) { assert.ok(R.round[t]['Fired by'].includes(n), n + ' ' + t); if (R.round[t].Damage !== '—' && t === q.Modes.split(', ')[0]) assert.equal(R.round[t].Damage, q.Damage); }
  recover(d, true); assert.equal(w('AT4').left, 1);
});

test('melee weapons have their own slots', () => {
  const K = ['Throwing knives (3)', 'Brass knuckles', 'Printed knife', 'Garrote'], at = (variant, weapons, o = {}) => { const x = mk({ skillset: 'Bruiser', variant, weapons, ...o })[1]; return [x.slots, x.melee, x.problems.some(p => /weapon slots/.test(p))]; };
  assert.deepEqual(['Light', 'Medium', 'Heavy'].map(t => R.tier[t]['Melee weapons']), ['1', '2', '3']);
  assert.deepEqual(at('Low Profile', ['MP5', 'Glock 17', K[0]]), [2, 1, false]); assert.deepEqual(at('Low Profile', ['MP5', 'Glock 17', K[0], K[1]]), [3, 1, true]); assert.deepEqual(at('Low Profile', ['MP5', K[0], K[1]]), [2, 1, false]);
  assert.deepEqual(at('Black Tie', ['Glock 17', K[2]]), [1, 1, false]); assert.deepEqual(at('Tactical', ['MP5', 'Glock 17', 'M4', K[0], K[1]]), [3, 2, false]); assert.deepEqual(at('Overcoat', ['MP5', 'Glock 17', K[0], K[1]]), [2, 2, false]);
  assert.deepEqual(at('Assault', ['MP5', 'Glock 17', 'M4', K[0], K[1], K[2]], { shield: true }), [3, 3, false]); assert.deepEqual(at('Assault', ['MP5', 'Glock 17', 'M4', ...K]), [4, 3, true]);
});
test('field items, signature gear and the Breacher\'s charges', () => {
  const base = { skillset: 'Infiltrator', cl: 3, st: [10, 15, 13, 10, 10, 14], kit: 'Lockpicking kit', weapons: ['MP5', 'Garrote'], skills: ['Stealth', 'Deception', 'Sleight of Hand', 'Acrobatics'], specs: ['Thief'] }, go = o => { const d = clean({ ...base, ...o }, R); return [d, derive(d, R)]; };
  let [d, x] = go({ field: ['Stim shot', 'Stim shot', 'Tracer magazine', 'Nonsense', "Guard's keycard"], sig: ['House Chip', 'The Zero Key'], signed: ['House Chip', 'Turncoat'] });
  assert.equal(x.pocket, 3); assert.equal(x.caps.m, 1); assert.equal(x.mags, 1); assert.deepEqual(d.signed, ['House Chip']); assert.equal(x.signMax, 1);
  d.state.fired.MP5 = 10; assert.ok(loadMag(d, 'Tracer magazine', 'MP5')); x = derive(d, R); assert.equal(x.mags, 1, 'an ordinary spare isn\'t spent'); assert.equal(d.state.loaded.MP5, 'Tracer magazine'); assert.equal(d.state.fired.MP5, undefined);
  useField(d, 'Stim shot'); assert.equal(d.state.tmp, 8); assert.equal(d.field.length, 2);
  d.state.used = { 'sig/The Zero Key/campaign': 1, 'sig/House Chip/mission': 1 }; newMission(d, R); assert.deepEqual(d.field, ['Stim shot']); assert.deepEqual(d.state.used, { 'sig/The Zero Key/campaign': 1 }); assert.deepEqual(d.state.loaded, {});
  assert.ok(go({ field: Array(4).fill('Stim shot') })[1].problems.some(p => /carry 3/.test(p))); assert.ok(go({ gadgets: ['Door ram'] })[1].problems.some(p => /concealed/.test(p)));
  assert.equal(go({ skillset: 'Bruiser', variant: 'Breacher', gadgets: ['Door ram', 'Taser'] })[1].gads, 1);
});

test('rules as written cards', () => { assert.equal(Object.keys(R.raw).length, 5); for (const t of Object.values(R.raw)) assert.ok(t.length > 100 && !/[|*#]|undefined/.test(t)); assert.match(R.raw['What to expect from the Spy Master'], /fair, fun, and active\./); });
