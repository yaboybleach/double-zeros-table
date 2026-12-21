import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { clean, derive, hurt, SKILLSETS, SKILL, MEDALS, nextCost, canLevel } from '../site/rules.js';
const read = f => JSON.parse(readFileSync(new URL('../site/' + f, import.meta.url))), R = { ...read('rules.json'), foe: read('foes.json') }, mk = o => { const d = clean({ bg: 'Soldier', ...o }, R); return [d, derive(d, R)]; }, has = (x, re) => x.problems.some(p => re.test(p));
test('what each level brings', () => {
  const row = cl => { const [, x] = mk({ cl }); return [x.nSpec, x.nFeat, x.pb, x.sp, x.budget, x.signMax, x.incs, x.picks]; };
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(row), [[0, 0, 2, 2, 4, 1, 0, 2], [0, 0, 2, 2, 4, 1, 0, 2], [1, 0, 2, 3, 6, 1, 0, 3], [1, 1, 3, 3, 6, 2, 0, 3], [1, 1, 3, 4, 8, 2, 1, 3], [1, 1, 3, 4, 8, 2, 1, 4], [1, 2, 4, 5, 10, 3, 1, 4], [1, 2, 4, 5, 10, 3, 2, 4], [2, 2, 4, 6, 12, 3, 2, 5], [2, 3, 5, 6, 12, 3, 2, 5]].map(r => (mk({})[0].skillset === 'Handler' ? r.with(7, r[7] + 1) : r)));
});
test('every specialization has a mastery, from CL6, for the first one only', () => {
  for (const s of SKILLSETS) for (const sp of R.cls[s].specs) { const n = R.cls[s].mast[sp]; assert.ok(n && R.cls[s].f[n], sp); assert.ok(!mk({ skillset: s, cl: 5, specs: [sp] })[1].features.some(f => f.n === n)); assert.ok(mk({ skillset: s, cl: 6, specs: [sp] })[1].features.some(f => f.n === n && f.group === 'Mastery')); }
  const two = { skillset: 'Infiltrator', cl: 9, specs: ['Thief', 'Assassin'] }, m = o => mk({ ...two, ...o })[1].features.filter(f => f.group === 'Mastery').map(f => f.n); assert.deepEqual(m({}), ['Clean Sweep']); assert.deepEqual(m({ master: 'Assassin' }), ['Gone Before They Fall']); assert.deepEqual(m({ specs: ['Thief'], master: 'Assassin' }), ['Clean Sweep']);
  const con = o => mk({ skillset: 'Faceman', specs: ['Con Artist'], ...o })[1].features.find(f => f.n === 'Con Artist').uses[0].max; assert.deepEqual([con({ cl: 3 }), con({ cl: 5 }), con({ cl: 6 })], [1, 2, 3]);
});
test('the general feats do what they say', () => {
  const base = { skillset: 'Infiltrator', cl: 4, st: [8, 14, 12, 10, 12, 10], specs: ['Assassin'], skills: ['Stealth', 'Deception', 'Acrobatics'] }, [, o] = mk(base), w = (f, gf) => mk({ ...base, feats: [f], gf })[1]; assert.equal(Object.keys(R.feat).length, 13); for (const n of Object.keys(R.feat)) assert.ok(w(n).features.some(f => f.n === n && f.group === 'Feats' && f.text), n);
  assert.equal(w('Alert').init, o.init + 2); assert.equal(w('Deep Pockets').budget, o.budget + 2); assert.equal(w('Reserves').sp, o.sp + 1); assert.equal(w('Pack Mule').caps.g, o.caps.g + 1); assert.equal(w('Pack Mule').pockets, 4); assert.equal(o.pockets, 3);
  const h = w('Hard to Kill'); assert.equal(h.downMax, h.ac + 5); assert.equal(h.ac, o.ac); assert.ok(has(w('Cross-Trained'), /Cross-Trained/)); assert.ok(has(w('Cross-Trained', { s: ['Stealth', 'Hacking'] }), /Cross-Trained/)); const c = w('Cross-Trained', { s: ['Medicine', 'Hacking'] }); assert.ok(c.prof.has('Hacking') && !has(c, /Cross/));
  assert.equal(w('Specialist', { expert: 'Stealth' }).skill('Stealth'), o.skill('Stealth') + o.pb); assert.ok(has(w('Specialist', { expert: 'Hacking' }), /Specialist/)); assert.ok(!o.canUse('M4') && w('Weapon Training', { arms: 'Rifle (assault)' }).canUse('M4') && !w('Weapon Training', { arms: 'Rifle (assault)' }).canUse('M24'));
  assert.equal(w('A Past Life', { habit: 'Protocol' }).features.filter(f => f.group === 'Background').length, 2); assert.deepEqual(w('A Past Life', { habit: 'Protocol' }).features.filter(f => f.n === 'A Past Life' || f.n === 'Protocol').map(f => f.uses.length), [0, 1]); assert.ok(has(w('A Past Life', { habit: 'Stand To' }), /Past Life/)); assert.equal(mk({ ...base, gf: { arms: 'Rifle (assault)', s: ['Hacking'] } })[1].canUse('M4'), false);
});
test('hard to kill is five more hits taken while down', () => { const [d, x] = mk({ cl: 4, feats: ['Hard to Kill'] }); hurt(d, x.max, R); hurt(d, x.ac, R); let y = derive(d, R); assert.ok(!y.dead); assert.equal(y.downLeft, 5); hurt(d, 5, R); assert.ok(derive(d, R).dead); });
test('paying for a level', () => { assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map(cl => nextCost({ cl })), [3, 4, 6, 6, 8, 8, 10, 10, 12]); assert.equal(MEDALS[10], 67); assert.ok(canLevel({ cl: 3, medals: 6 }) && !canLevel({ cl: 3, medals: 5 }) && !canLevel({ cl: 10, medals: 99 })); });
test('odd data is cleaned', () => { for (const gf of [null, 4, { s: 'x' }, { s: ['Hacking', 'Hacking'], arms: 'x', habit: 3, expert: 'constructor' }]) { const [d] = mk({ gf, master: 'x', feats: ['Alert', 'nope', 'constructor'], cl: 4 }); assert.deepEqual(clean(d, R), d); assert.equal(d.gf.arms, ''); } });
test('kits that break have spares, digital ones never run out', () => {
  const of = n => derive(clean({ skillset: 'Tech Operative', bg: 'Soldier', kits: [n] }, R), R).kits.find(k => k.n === n), q = n => [of(n).max, of(n).spare];
  for (const n of ['Lockpicking kit', "Electronics kit and tinker's tools", 'Cheating set', 'Athletics kit', 'Breaching kit', "Mechanic's kit", 'Survival kit']) assert.deepEqual(q(n), [3, true], n);
  for (const n of ['Communication kit', 'Hacking rig', 'Scope calibration and land navigation']) assert.deepEqual(q(n), [0, false], n); assert.deepEqual(q('Forgery kit'), [3, false]);
});
