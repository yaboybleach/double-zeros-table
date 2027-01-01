import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { cleanPlan, rate, agentCF, foeCF, CF, readyFoe, due, foeStats } from '../site/rules.js';
const read = f => JSON.parse(readFileSync(new URL('../site/' + f, import.meta.url))), R = { ...read('rules.json'), foe: read('foes.json') };
const plan = (...gs) => cleanPlan({ groups: gs }, R), T4 = [['Faceman', 3], ['Handler', 3], ['Infiltrator', 3], ['Sharpshooter', 3]].map(([sk, cl]) => ({ sk, cl }));
test('combat factors: tougher skillsets and higher levels count for more', () => {
  assert.deepEqual([agentCF('Tech Operative', 1), agentCF('Sharpshooter', 3), agentCF('Bruiser', 10), agentCF('Nobody', 0)], [1.4, 2.0, 5.3, 1.4]);
  for (const k of ['Faceman', 'Sharpshooter', 'Bruiser']) for (let c = 2; c <= 10; c++) assert.ok(agentCF(k, c) >= agentCF(k, c - 1));
  assert.equal(foeCF('Security Guard'), 1); assert.ok(Math.abs(foeCF('Bodyguard', ['Armored', 'Veteran']) - 2.3 * 1.2 * 1.1) < 1e-9);
  for (const k of Object.keys(R.foe)) assert.ok(foeCF(k) > 0, k);
});
test('the DR example: 5 guards and a bodyguard are Hard for four CL3 agents', () => {
  const w = rate(plan({ when: 'start', foes: [{ block: 'Security Guard', q: 5 }, { block: 'Bodyguard' }] }), T4); assert.deepEqual([w.avg, w.all.cf, w.all.dr, w.all.band, w.all.many], [1.63, 7.3, 4.5, 2, false]);
  const e = rate(plan({ when: 'start', foes: [{ block: 'Security Guard', q: 2 }] }), T4).all, m = rate(plan({ when: 'start', foes: [{ block: 'Security Guard', q: 4 }] }), T4).all; assert.deepEqual([e.band, m.band], [0, 1]);
  const many = rate(plan({ when: 'start', foes: [{ block: 'Thug', q: 9 }] }), T4).all; assert.deepEqual([many.many, many.cf], [true, 4.7]);
  assert.equal(rate(plan({ foes: [] }), T4).all.band, -1); assert.equal(rate(plan({ when: 'start', foes: [{ block: 'Assaulter' }] }), []).n, 1);
});
test('a team set by hand is kept, and anything odd in it is dropped', () => {
  const p = cleanPlan({ team: [{ sk: 'Bruiser', cl: 99, name: 'Ox' }, { sk: 'Wizard', cl: 3 }, 5, { sk: 'Handler' }] }, R); assert.deepEqual(p.team, [{ sk: 'Bruiser', cl: 10, name: 'Ox' }, { sk: 'Handler', cl: 1, name: '' }]);
});
test('reinforcements count, and arrive on time', () => {
  const p = plan({ when: 'start', foes: [{ block: 'Thug', q: 2 }] }, { when: 'round', n: 4, foes: [{ block: 'Assaulter', q: 3 }] }, { when: 'alarm', n: 2, foes: [{ block: 'Special Operator', q: 4 }] }), w = rate(p, T4); assert.deepEqual([w.start.cf, w.all.cf, w.start.band, w.all.band], [0.8, 27.3, 0, 4]);
  const [s, r, a] = p.groups; assert.ok(due(s, 0, 0)); assert.deepEqual([due(r, 3, 3), due(r, 4, 0), due(a, 9, 1), due(a, 0, 2)], [false, true, false, true]); assert.equal(due({ when: 'call' }, 99, 3), false); assert.equal(rate(plan({ foes: [{ block: 'Rogue Agent', q: 4 }] }), T4).all.band, 4);
});
test('anything saved comes back safe', () => {
  for (const x of [null, 3, [], {}, { groups: 'x', notes: 7 }, { groups: [null, 4, { foes: [null, { block: 'Nobody' }] }] }]) { const p = cleanPlan(x, R); assert.ok(p.groups.length && p.groups.every(g => Array.isArray(g.foes) && !g.foes.length)); assert.equal(p.notes.setup, ''); }
  const p = plan({ foes: [{ block: 'Thug', q: 99, v: ['Bulky', 'Veteran', 'Lookout', 'x'], armor: 'Riot shield' }, { block: 'Bulky Thug', v: ['Bulky'] }] }); assert.deepEqual([p.groups[0].foes[0].q, p.groups[0].foes[0].v, p.groups[0].foes[0].armor, p.groups[0].foes[1].v], [12, ['Bulky', 'Veteran'], 'Kevlar vest', []]); assert.deepEqual(cleanPlan(p, R), p);
});
test('a planned rogue agent arrives armed', () => { const f = readyFoe(R, plan({ foes: [{ block: 'Rogue Agent', state: { sk: 'Bruiser', spec: '', arms: ['MP5', 'nope'] } }] }).groups[0].foes[0]); assert.equal(f.state.sk, 'Bruiser'); assert.deepEqual(foeStats(R, f).w.map(w => w.name), ['MP5']); });
test('the Danger Rating numbers match the Enemy Rubric note', async () => {
  const { readFileSync } = await import('node:fs'), J = JSON.parse(readFileSync(new URL('../site/rules.json', import.meta.url))).cf;
  assert.deepEqual(J.agent, CF.agent); assert.deepEqual(J.foe, CF.foe); assert.deepEqual(J.variant, CF.variant);
});
