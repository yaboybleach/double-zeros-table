import fs from 'node:fs'; import test from 'node:test'; import assert from 'node:assert/strict';
import { clean, derive, SKILLSETS, rollStats, rollHp, total, assign, hurt, heal, strike, recover } from '../site/rules.js';
const R = JSON.parse(fs.readFileSync(new URL('../site/rules.json', import.meta.url))), mk = o => { const d = clean(o, R); return [d, derive(d, R)]; };
test('Wren, the prototype Infiltrator, comes out the same', () => {
  const [, x] = mk({ skillset: 'Infiltrator', cl: 3, st: [10, 15, 13, 10, 10, 14], skills: ['Stealth', 'Deception', 'Sleight of Hand', 'Acrobatics'], specs: ['Thief'], variant: 'Low Profile', armor: 'Armored suit lining', weapons: ['MP5', 'Throwing knives (3)'], gadgets: ['Smoke pellet pack'], special: ['Secure comms headset'], kit: 'Lockpicking kit' });
  assert.deepEqual([x.st, x.max, x.ac, x.speed, x.sp, x.budget, x.spent, x.skill('Stealth'), x.skill('Perception'), x.saves[1], x.weapons[0].hit, x.points], [[10, 17, 13, 10, 10, 15], 17, 14, 20, 3, 6, 6, 7, 0, 5, 5, 0]);
  assert.deepEqual(x.problems, []);
});
test('level table', () => { const at = cl => mk({ skillset: 'Bruiser', cl })[1]; assert.deepEqual([1, 4, 7, 10].map(l => [at(l).max, at(l).pb, at(l).sp, at(l).budget]), [[25, 2, 2, 4], [29, 3, 3, 6], [33, 4, 5, 10], [37, 5, 6, 12]]); });
test('heavy armor, shield and speed', () => { const [, x] = mk({ skillset: 'Bruiser', variant: 'Assault', armor: 'Assault armor', shield: true, st: [8, 14, 8, 8, 8, 8] }); assert.equal(x.ac, 19); assert.equal(x.speed, 10); });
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
  assert.deepEqual(w(shooter, 'AKM'), ['DEX', 5, '1d12+3']); assert.deepEqual(w(shooter, 'M1014'), ['STR', -1, '2d8−1']); assert.deepEqual(w({ ...shooter, specs: ['Close Quarters'] }, 'M1014'), ['DEX', 5, '2d8+3']); assert.deepEqual(w({ ...shooter, specs: ['Close Quarters'] }, 'MP5'), ['DEX', 5, '1d6+3, burst 2d6+3']);
  assert.equal(w(bruiser, 'Throwing knives (3)')[2], '1d6+3 melee, 1d4+3 thrown'); assert.equal(w(bruiser, 'Brass knuckles')[2], '+1d4 to unarmed strikes'); assert.equal(w(bruiser, 'Garrote')[2], 'Grapple only');
  assert.equal(w({ skillset: 'Bruiser', st: [9, 10, 8, 8, 8, 8] }, 'M4')[2], '1d10');
});

test('every condition has a rule and a group', () => { const g = Object.values(R.condg).flat(); assert.equal(g.length, 27); assert.deepEqual(g, Object.keys(R.cond)); assert.ok(g.every(c => !/undefined/.test(R.cond[c]))); });
test('three strikes blow a cover', () => {
  const d = clean({}, R), s = d.state; strike(d, 0, 1); assert.deepEqual([s.strikes[0], s.conds], [1, ['Suspected']]); strike(d, 0, 2); assert.deepEqual([s.strikes[0], s.conds], [3, ['Blown']]);
  strike(d, 1, 1); assert.deepEqual(s.conds, ['Blown', 'Suspected']); assert.deepEqual(clean(JSON.parse(JSON.stringify(d)), R), d); recover(d); assert.deepEqual([s.strikes, s.conds], [[3, 1, 0], ['Blown', 'Suspected']]);
  strike(d, 0, -1); assert.ok(!s.conds.includes('Blown')); recover(d, true); assert.deepEqual([s.strikes, s.conds], [[0, 0, 0], []]);
});
test('exhaustion and rests', () => { const d = clean({ state: { exh: 9, conds: ['Poisoned', 'Captured', 'Hobbled'] } }, R), c = () => [...derive(d, R).conds]; assert.deepEqual(c(), ['Exhausted', 'Unconscious', 'Poisoned', 'Captured', 'Hobbled']); recover(d); assert.deepEqual(c(), ['Exhausted', 'Captured']); assert.equal(d.state.exh, 3); recover(d, true); assert.deepEqual(c(), ['Captured']); });
