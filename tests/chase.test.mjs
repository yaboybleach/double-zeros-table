import fs from 'node:fs'; import test from 'node:test'; import assert from 'node:assert/strict';
import { beat, costs, dcAt, choices, parts, edge, carStats, stamina, canPush, ready } from '../site/chase.js';
const R = JSON.parse(fs.readFileSync(new URL('../site/rules.json', import.meta.url))), car = n => carStats(n, R.vehicle[n]);
const run = (id, side, o = {}) => ({ id, side, after: side === 'pursuer' ? 'q' : null, name: id.toUpperCase(), character_id: null, gap: 3, stam: 5, dry: 0, fails: 0, bleeding: false, hobbled: false, dur: 30, edge: 0, man: null, push: false, total: null, nat: null, dc: 10, out: '', ...o, stats: { all: 2, per: 1, dex: 1, con: 1, speed: 20, ...o.stats } });
const mk = (kind, n, ...l) => ({ kind, beat: n, runners: l.map(r => ({ ...r, moved: r.man !== null })) }), ones = () => 1, at = (r, id) => r.rows.find(x => x.id === id);
const one = (kind, q, p, d = ones, n = 1) => beat(mk(kind, n, run('q', 'quarry', q), run('p', 'pursuer', p)), d);
const gap = (q, p) => at(one('foot', { man: 'sprint', nat: 10, dc: 10, ...q }, { man: 'sprint', nat: 10, gap: 2, ...p }), 'p').gap;
test('call and response: one pass and one fail moves the Gap 1, anything else leaves it', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(dcAt), [10, 15, 20, 25, 30]);
  assert.deepEqual([gap({ total: 10 }, { total: 15 }), gap({ total: 10 }, { total: 14 }), gap({ total: 9 }, { total: 15 }), gap({ total: 9 }, { total: 14 })], [2, 3, 1, 2]); // the Gap of 2 asks for 15
  assert.equal(gap({ total: 14, dc: 15 }, { total: 15 }), 1); assert.equal(gap({ total: 30 }, { total: 1 }), 3); // no margins
});
test('a natural 20 always passes and a natural 1 always fails, and each moves the Gap 1 extra', () => {
  assert.equal(gap({ total: 12 }, { total: 22, nat: 20, gap: 5 }), 4); assert.equal(gap({ total: 5, nat: 20, dc: 25 }, { total: 3 }), 4); assert.equal(gap({ total: 12, nat: 1 }, { total: 3, gap: 3 }), 2); assert.equal(gap({ total: 12, nat: 1 }, { total: 22, nat: 20, gap: 5 }), 2); assert.equal(gap({ total: 20, nat: 20 }, { total: 20, nat: 20 }), 2); assert.equal(gap({ total: 12 }, { total: 20, nat: 1, gap: 1 }), 3);
});
test('stopping is a failed check', () => {
  assert.deepEqual([gap({ man: 'stop', nat: null }, { total: 15 }), gap({ total: 12 }, { man: 'stop', nat: null }), gap({ man: 'stop', nat: null }, { man: 'stop', nat: null }), gap({ man: null, nat: null }, { total: 15 })], [1, 3, 2, 1]);
  const r = one('foot', { man: 'stop' }, { man: 'sprint', total: 5, nat: 5 }); assert.deepEqual([at(r, 'q').stam, at(r, 'p').stam], [5, 3]);
});
test('the opening: lose and they can grab you, win or tie and the Gap is your DEX', () => {
  const g = (a, b, dex = 1) => { const r = one('foot', { man: 'open', total: a, stats: { dex } }, { man: 'open', total: b }, ones, 0); return [at(r, 'p').gap, at(r, 'q').out]; }; assert.deepEqual([g(10, 11, 4), g(11, 11, 4), g(15, 2, 3), g(15, 2, -1), g(15, 2, 7), g(null, 2, 3)], [[0, 'caught'], [4, ''], [3, ''], [1, ''], [5, ''], [0, 'caught']]);
  assert.equal(at(one('foot', { man: 'open', total: 9 }, { man: 'open', total: 1 }, ones, 0), 'q').stam, 5); assert.deepEqual(parts(mk('wheels', 0, run('q', 'quarry')), run('q', 'quarry', { stats: { ...car('Sports car'), dex: 3 } }), 'open'), [['DEX', 3], ['Speed', 4]]);
});
test('catching, losing and breaking line of sight end it', () => {
  let r = one('foot', { man: 'sprint', total: 1, nat: 2 }, { gap: 1, man: 'sprint', total: 10, nat: 9 }); assert.equal(at(r, 'p').gap, 0); assert.equal(at(r, 'q').out, 'caught');
  r = one('foot', { man: 'sprint', total: 10, nat: 9 }, { gap: 5, man: 'sprint', total: 11, nat: 9 }); assert.deepEqual([at(r, 'p').out, at(r, 'q').out], ['lost', 'away']);
  const b = (a, t) => one('foot', { man: 'break', total: a, nat: 9 }, { gap: 4, man: 'spot', total: t, nat: 12 }); assert.deepEqual([at(b(10, 24), 'p').out, at(b(10, 24), 'q').out], ['lost', 'away']); assert.equal(at(b(10, 25), 'p').gap, 4); assert.equal(at(b(9, 25), 'p').gap, 3); assert.equal(at(b(9, 24), 'p').gap, 4);
});
test('Stamina drains, then Endurance decides', () => {
  const r = one('foot', { man: 'sprint', total: 10, push: true, bleeding: true, hobbled: true, stam: 6 }, { man: 'sprint', total: 10 }); assert.equal(at(r, 'q').stam, 1); assert.equal(stamina(-4), 3); assert.equal(stamina(3), 8); assert.deepEqual(['sprint', 'parkour', 'weave', 'shortcut', 'break', 'spot'].map(costs), [2, 2, 1, 1, 1, 1]);
  const e = (o, d) => at(one('foot', { man: 'sprint', total: 10, stam: 1, ...o }, { man: 'sprint', total: 10 }, d), 'q'); // Endurance is +2
  assert.deepEqual([e({}, () => 8).fails, e({}, () => 7).fails, e({ stam: 0, dry: 2 }, () => 12).fails, e({ stam: 0, dry: 2 }, () => 11).fails], [0, 1, 0, 1]); assert.equal(e({ stam: 0, fails: 1 }, () => 1).out, 'caught'); assert.equal(at(one('foot', { man: 'sprint', total: 10 }, { man: 'sprint', total: 10, stam: 0, fails: 1 }), 'p').out, 'spent');
});
test('several pursuers each have their own Gap, and the quarry rolls once', () => {
  const r = beat(mk('foot', 1, run('q', 'quarry', { man: 'sprint', total: 9 }), run('a', 'pursuer', { man: 'sprint', total: 15, gap: 2 }), run('b', 'pursuer', { man: 'sprint', total: 15, nat: 1, gap: 5 })), ones); assert.deepEqual([at(r, 'a').gap, at(r, 'b').gap, at(r, 'b').out, at(r, 'q').out], [1, 6, 'lost', '']);
});
test('cars: ramming, collisions, redlining and wrecks', () => {
  const v = (n, o) => ({ ...o, stats: car(n), dur: o.dur ?? R.vehicle[n].dur }), six = f => f;
  let r = one('wheels', v('Economy car', { man: 'floor', total: 10 }), v('Cargo van', { man: 'ram', total: 15, gap: 1 }), six); assert.deepEqual([at(r, 'q').dur, at(r, 'p').dur, at(r, 'p').gap], [25 - 18 - 6, 35 - 6, 1]);
  r = one('wheels', v('Agency car', { man: 'floor', total: 10 }), v('Economy car', { man: 'ram', total: 15, gap: 1 }), six); assert.equal(at(r, 'q').dur, 50 - 7 - 1);
  r = one('wheels', v('Economy car', { man: 'cut', total: 10, nat: 1 }), v('Sports car', { man: 'floor', total: 2, nat: 3 }), six); assert.deepEqual([at(r, 'q').dur, at(r, 'p').gap], [5, 2]); assert.equal(at(one('wheels', v('Economy car', { man: 'cut', total: 2, nat: 2 }), v('Sports car', { man: 'floor', total: 24 }), six), 'q').dur, 25);
  r = one('wheels', v('Economy car', { man: 'floor', total: 10, push: true, dur: 4 }), v('Sports car', { man: 'floor', total: 10 }), six); assert.equal(at(r, 'q').out, 'wrecked');
});
test('what each side may pick', () => {
  const c = (kind, q, p, n = 1) => mk(kind, n, run('q', 'quarry', q), run('p', 'pursuer', p)), ch = (c, i) => choices(c, c.runners[i]); assert.deepEqual(ch(c('foot', {}, {}, 0), 1), ['open']); assert.deepEqual(ch(c('foot', {}, {}), 1), []); assert.ok(!ch(c('foot', {}, { gap: 3 }), 0).includes('break')); assert.ok(ch(c('foot', {}, { gap: 4 }), 0).includes('break'));
  assert.deepEqual(ch(c('foot', { man: 'break', total: 9 }, { gap: 4 }), 1), ['spot', 'stop']); assert.ok(ch(c('foot', { man: 'sprint', total: 9 }, {}), 1).includes('weave')); assert.ok(!ch(c('foot', { man: 'sprint', total: 9 }, { gap: 5 }), 1).includes('break')); assert.ok(!ch(c('wheels', { stats: car('Box truck') }, {}), 0).includes('cut')); assert.ok(ch(c('wheels', {}, { gap: 1 }), 0).includes('ram'));
  assert.equal(ready(c('foot', { man: 'stop' }, {})).length, 1);
});
test('bonuses and advantage', () => {
  const c = mk('wheels', 1, run('q', 'quarry', { stats: { ...car('Sport motorcycle'), sk: { Driving: 6 } } }), run('p', 'pursuer', {})), q = c.runners[0]; assert.deepEqual(parts(c, q, 'cut'), [['Driving', 6], ['Handling', 3]]); assert.equal(edge(c, q, 'cut').adv, 1); assert.equal(edge(c, { ...q, dur: 6 }, 'cut').adv, 0); assert.equal(edge(c, { ...q, dur: 6 }, 'floor').adv, -1); assert.equal(edge(c, q, 'floor', true).adv, 1);
  const f = mk('foot', 1, run('q', 'quarry', { fails: 1, stats: { sk: { Stealth: 3, Deception: 7 } } }), run('p', 'pursuer')); assert.deepEqual(parts(f, f.runners[0], 'weave'), [['Deception', 7]]); assert.equal(edge(f, f.runners[0], 'sprint').adv, -1); assert.equal(edge(f, f.runners[0], 'sprint', true).adv, 0); assert.equal(canPush(f, { ...f.runners[0], stam: 2 }, 'sprint'), false); assert.equal(canPush(f, { ...f.runners[0], stam: 2 }, 'weave'), true); assert.equal(Object.keys(R.vehicle).length, 9); assert.equal(R.comp.foot.length, 6);
});
