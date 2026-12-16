import fs from 'node:fs'; import test from 'node:test'; import assert from 'node:assert/strict';
import { clean, derive, SKILLSETS } from '../site/rules.js';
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
