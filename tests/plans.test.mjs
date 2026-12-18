import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { cleanPlan, costOf, weigh, readyFoe, due, foeStats } from '../site/rules.js';
const read = f => JSON.parse(readFileSync(new URL('../site/' + f, import.meta.url))), R = { ...read('rules.json'), foe: read('foes.json') };
const plan = (...gs) => cleanPlan({ groups: gs }, R);
test('costs follow the rubric', () => {
  const c = (n, v) => costOf(R, n, v); assert.deepEqual(['Thug', 'Bulky Thug', 'Security Guard', 'Bodyguard', 'Counter-spy', 'Assaulter', 'Breacher', 'Sniper', 'Machine Gunner', 'Grenadier', 'Rocket Gunner', 'Special Operator', 'Rogue Agent'].map(n => c(n)), [1, 2, 1, 2, 2, 2, 2, 2, 3, 3, 3, 4, 8]);
  assert.equal(c('Thug', ['Veteran']), 2); assert.equal(c('Bodyguard', ['Armored']), 3); assert.equal(c('Grenadier', ['Veteran']), 3);
});
test('the rubric example: 6 guards, a bulky thug and a bodyguard fit a 12 point budget', () => {
  const p = plan({ when: 'start', foes: [{ block: 'Security Guard', q: 6 }, { block: 'Bulky Thug' }, { block: 'Bodyguard' }] }), w = weigh(R, p, 1, 4); assert.deepEqual([w.all, w.budget, w.like], [10, 12, 1]);
});
test('reinforcements count, and arrive on time', () => {
  const p = plan({ when: 'start', foes: [{ block: 'Thug', q: 2 }] }, { when: 'round', n: 4, foes: [{ block: 'Assaulter', q: 3 }] }, { when: 'alarm', n: 2, foes: [{ block: 'Special Operator', q: 4 }] }), w = weigh(R, p, 1, 4); assert.deepEqual([w.start, w.later, w.all, w.like], [2, 22, 24, 3]);
  const [s, r, a] = p.groups; assert.ok(due(s, 0, 0)); assert.deepEqual([due(r, 3, 3), due(r, 4, 0), due(a, 9, 1), due(a, 0, 2)], [false, true, false, true]); assert.equal(due({ when: 'call' }, 99, 3), false); assert.equal(weigh(R, plan({ foes: [{ block: 'Rogue Agent', q: 4 }] }), 3, 4).like, 4);
});
test('anything saved comes back safe', () => {
  for (const x of [null, 3, [], {}, { groups: 'x', notes: 7 }, { groups: [null, 4, { foes: [null, { block: 'Nobody' }] }] }]) { const p = cleanPlan(x, R); assert.ok(p.groups.length && p.groups.every(g => Array.isArray(g.foes) && !g.foes.length)); assert.equal(p.notes.setup, ''); }
  const p = plan({ foes: [{ block: 'Thug', q: 99, v: ['Bulky', 'Veteran', 'Lookout', 'x'], armor: 'Riot shield' }, { block: 'Bulky Thug', v: ['Bulky'] }] }); assert.deepEqual([p.groups[0].foes[0].q, p.groups[0].foes[0].v, p.groups[0].foes[0].armor, p.groups[0].foes[1].v], [12, ['Bulky', 'Veteran'], 'Kevlar vest', []]); assert.deepEqual(cleanPlan(p, R), p);
});
test('a planned rogue agent arrives armed', () => { const f = readyFoe(R, plan({ foes: [{ block: 'Rogue Agent', state: { sk: 'Bruiser', spec: '', arms: ['MP5', 'nope'] } }] }).groups[0].foes[0]); assert.equal(f.state.sk, 'Bruiser'); assert.deepEqual(foeStats(R, f).w.map(w => w.name), ['MP5']); });
