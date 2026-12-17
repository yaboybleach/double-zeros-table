import fs from 'node:fs'; import test from 'node:test'; import assert from 'node:assert/strict';
import { beat, choices, parts, edge, carStats, stamina, canPush, ready } from '../site/chase.js';
const R = JSON.parse(fs.readFileSync(new URL('../site/rules.json', import.meta.url))), car = n => carStats(n, R.vehicle[n]);
const run = (id, side, o = {}) => ({ id, side, after: side === 'pursuer' ? 'q' : null, name: id.toUpperCase(), character_id: null, gap: 3, stam: 5, dry: 0, fails: 0, bleeding: false, hobbled: false, dur: 30, edge: 0, man: null, push: false, total: null, out: '', ...o, stats: { all: 2, per: 1, dex: 1, con: 1, speed: 20, ...o.stats } });
const mk = (kind, n, ...l) => ({ kind, beat: n, runners: l.map(r => ({ ...r, moved: r.man !== null })) }), ones = () => 1, at = (r, id) => r.rows.find(x => x.id === id);
const one = (kind, q, p, d = ones, n = 1) => beat(mk(kind, n, run('q', 'quarry', q), run('p', 'pursuer', p)), d);
test('a contest moves the Gap 1, or 2 by 10, and Parkour 2 by 5', () => {
  const g = (a, b, qm = 'sprint', pm = 'sprint') => at(one('foot', { man: qm, total: a }, { man: pm, total: b }), 'p').gap;
  assert.deepEqual([g(15, 14), g(14, 15), g(15, 15), g(20, 10), g(10, 20), g(19, 10)], [4, 2, 3, 5, 1, 4]); assert.equal(g(15, 10, 'parkour'), 5); assert.equal(g(10, 15, 'sprint', 'parkour'), 1); assert.equal(g(10, 15, 'parkour'), 2);
});
test('stopping costs 1, and two who stop cancel out', () => {
  const g = (qm, pm) => at(one('foot', { man: qm, total: qm === 'sprint' ? 12 : null }, { man: pm, total: pm === 'sprint' ? 12 : null }), 'p').gap; assert.deepEqual([g('stop', 'sprint'), g('sprint', 'stop'), g('stop', 'stop'), g(null, 'sprint')], [2, 4, 3, 2]);
  const r = one('foot', { man: 'stop' }, { man: 'sprint', total: 5 }); assert.deepEqual([at(r, 'q').stam, at(r, 'p').stam], [5, 4]);
});
test('the opening shifts by 0, 1 or 2, with 2 for the faster runner, and costs no Stamina', () => {
  const g = (a, b, qs = 20, ps = 20) => at(one('foot', { man: 'open', total: a, stats: { speed: qs } }, { man: 'open', total: b, stats: { speed: ps } }, ones, 0), 'p'); assert.deepEqual([g(14, 10).gap, g(15, 10).gap, g(10, 20).gap, g(13, 10, 25).gap, g(13, 10, 20, 25).gap], [3, 4, 1, 4, 3]); assert.equal(g(1, 2).stam, 5);
});
test('catching, losing and breaking line of sight end it', () => {
  let r = one('foot', { man: 'sprint', total: 1 }, { gap: 1, man: 'sprint', total: 9 }); assert.equal(at(r, 'p').gap, 0); assert.equal(at(r, 'q').out, 'caught');
  r = one('foot', { man: 'sprint', total: 9 }, { gap: 5, man: 'sprint', total: 1 }); assert.deepEqual([at(r, 'p').out, at(r, 'q').out], ['lost', 'away']);
  r = one('foot', { man: 'break', total: 9 }, { gap: 4, man: 'spot', total: 8 }); assert.deepEqual([at(r, 'p').out, at(r, 'q').out], ['lost', 'away']); assert.equal(at(one('foot', { man: 'break', total: 8 }, { gap: 4, man: 'spot', total: 9 }), 'p').gap, 3);
});
test('Stamina drains, then Endurance decides', () => {
  const r = one('foot', { man: 'sprint', total: 10, push: true, bleeding: true, hobbled: true, stam: 5 }, { man: 'sprint', total: 10 }); assert.equal(at(r, 'q').stam, 1); assert.equal(stamina(-4), 1); assert.equal(stamina(3), 6);
  const e = (o, d) => at(one('foot', { man: 'sprint', total: 10, stam: 1, ...o }, { man: 'sprint', total: 10 }, d), 'q'); // Endurance is +2
  assert.deepEqual([e({}, () => 8).fails, e({}, () => 7).fails, e({ stam: 0, dry: 2 }, () => 12).fails, e({ stam: 0, dry: 2 }, () => 11).fails], [0, 1, 0, 1]); assert.equal(e({ stam: 0, fails: 1 }, () => 1).out, 'caught'); assert.equal(at(one('foot', { man: 'sprint', total: 10 }, { man: 'sprint', total: 10, stam: 0, fails: 1 }), 'p').out, 'spent');
});
test('several pursuers each have their own Gap, and the quarry rolls once', () => {
  const r = beat(mk('foot', 1, run('q', 'quarry', { man: 'sprint', total: 12 }), run('a', 'pursuer', { man: 'sprint', total: 15, gap: 2 }), run('b', 'pursuer', { man: 'sprint', total: 2, gap: 4 })), ones); assert.deepEqual([at(r, 'a').gap, at(r, 'b').gap, at(r, 'b').out, at(r, 'q').out], [1, 6, 'lost', '']);
});
test('cars: ramming, collisions, redlining and wrecks', () => {
  const v = (n, o) => ({ ...o, stats: car(n), dur: o.dur ?? R.vehicle[n].dur }), six = f => f;
  let r = one('wheels', v('Economy car', { man: 'floor', total: 10 }), v('Cargo van', { man: 'ram', total: 15, gap: 1 }), six); assert.deepEqual([at(r, 'q').dur, at(r, 'p').dur, at(r, 'p').gap], [25 - 18 - 6, 35 - 6, 1]);
  r = one('wheels', v('Agency car', { man: 'floor', total: 10 }), v('Economy car', { man: 'ram', total: 15, gap: 1 }), six); assert.equal(at(r, 'q').dur, 50 - 7 - 1);
  r = one('wheels', v('Economy car', { man: 'cut', total: 10 }), v('Sports car', { man: 'floor', total: 15 }), six); assert.deepEqual([at(r, 'q').dur, at(r, 'p').gap], [5, 2]); assert.equal(at(one('wheels', v('Economy car', { man: 'cut', total: 10 }), v('Sports car', { man: 'floor', total: 14 }), six), 'q').dur, 25);
  r = one('wheels', v('Economy car', { man: 'floor', total: 10, push: true, dur: 4 }), v('Sports car', { man: 'floor', total: 10 }), six); assert.equal(at(r, 'q').out, 'wrecked');
});
test('what each side may pick', () => {
  const c = (kind, q, p, n = 1) => mk(kind, n, run('q', 'quarry', q), run('p', 'pursuer', p)), ch = (c, i) => choices(c, c.runners[i]); assert.deepEqual(ch(c('foot', {}, {}, 0), 1), ['open']); assert.deepEqual(ch(c('foot', {}, {}), 1), []); assert.ok(!ch(c('foot', {}, { gap: 3 }), 0).includes('break')); assert.ok(ch(c('foot', {}, { gap: 4 }), 0).includes('break'));
  assert.deepEqual(ch(c('foot', { man: 'break', total: 9 }, { gap: 4 }), 1), ['spot', 'stop']); assert.ok(!ch(c('foot', { man: 'sprint', total: 9 }, {}), 1).includes('weave')); assert.ok(!ch(c('wheels', { stats: car('Box truck') }, {}), 0).includes('cut')); assert.ok(ch(c('wheels', {}, { gap: 1 }), 0).includes('ram'));
  assert.equal(ready(c('foot', { man: 'stop' }, {})).length, 1);
});
test('bonuses and advantage', () => {
  const c = mk('wheels', 1, run('q', 'quarry', { stats: { ...car('Sport motorcycle'), sk: { Driving: 6 } } }), run('p', 'pursuer', {})), q = c.runners[0]; assert.deepEqual(parts(c, q, 'cut'), [['Driving', 6], ['Handling', 3]]); assert.equal(edge(c, q, 'cut').adv, 1); assert.equal(edge(c, { ...q, dur: 6 }, 'cut').adv, 0); assert.equal(edge(c, { ...q, dur: 6 }, 'floor').adv, -1); assert.equal(edge(c, q, 'floor', true).adv, 1);
  const f = mk('foot', 1, run('q', 'quarry', { fails: 1, stats: { sk: { Stealth: 3, Deception: 7 } } }), run('p', 'pursuer')); assert.deepEqual(parts(f, f.runners[0], 'weave'), [['Deception', 7]]); assert.equal(edge(f, f.runners[0], 'sprint').adv, -1); assert.equal(edge(f, f.runners[0], 'sprint', true).adv, 0); assert.equal(canPush(f, { ...f.runners[0], stam: 1 }, 'sprint'), false); assert.equal(Object.keys(R.vehicle).length, 9); assert.equal(R.comp.foot.length, 6);
});
