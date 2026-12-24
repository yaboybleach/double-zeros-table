// The station between missions, and the house that changes every night.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { world, perform, pack, unpack } from '../site/game/sync.js';
import { tonight, SAFES, CODES } from '../site/game/night.js';
import * as T from '../site/game/station.js';
import { ITEMS } from '../site/game/kit.js';

const read = f => JSON.parse(readFileSync(new URL('../site/game/' + f, import.meta.url))), map = read('map.json'), ready = read('starters.json');
const crew = (s, ks = ['a']) => T.squadFor(s, ks, ready).map(a => a.sheet), rich = o => ({ ...T.fresh(), medals: 99, cash: 99999, ...o });
const report = o => ({ goal: 'folder', result: 'Failed', went: true, been: true, safe: false, freed: false, out: false, clues: [], fates: [{ id: 'a', name: 'Sparrow', fate: 'home' }], ...o });

test('the same seed is the same night, and different seeds differ', () => {
  assert.deepEqual(tonight('abc'), tonight('abc')); const all = Array.from({ length: 60 }, (_, i) => tonight('s' + i));
  assert.equal(new Set(all.map(n => n.safe)).size, Object.keys(SAFES).length); assert.equal(new Set(all.map(n => n.code)).size, Object.keys(CODES).length);
  assert.deepEqual([...new Set(all.map(n => n.start))].sort(), [1, 2, 3]); assert.ok(new Set(all.map(n => n.guards[0].n + n.guards[0].beat.length + n.guards[0].x)).size > 20); assert.ok(all.every(n => n.guards.length === 9 && new Set(n.guards.map(q => q.n)).size === 9));
});
test('every night can be played: all stops, the safe, the code and the cell can be reached, and nobody watches the street', () => {
  for (let i = 0; i < 120; i++) {
    const night = tonight('n' + i, i % 3 ? {} : { goal: 'rescue', heat: 1 }), s = rich({}), team = crew(s); if (i % 3 === 0) team.push({ ...team[0], captive: true }); const { g, m, p } = world(map, team, Math.random, night);
    assert.equal(m.watch.filter(w => w.kind === 'guard').length, Math.max(1, night.start)); assert.equal(m.watch.filter(w => w.key).length, 1);
    for (const w of m.watch) if (w.beat) for (const b of w.beat) assert.ok(g.isFree(b.f, b.x, b.y), `${w.n} can stand at ${b.x},${b.y},${b.f}`);
    if (night.goal === 'folder') { assert.ok(m.safeSpots.length && m.codeThing.spots.length); const names = t => p.run(0, () => { g.f = t.f; return m.menu({ thing: t }).list.map(o => o.n); }); assert.ok(names(m.safeThing).includes('Look for a safe')); assert.ok(names(m.codeThing).includes('Look for the safe’s code')); } else assert.ok(g.isFree(2, night.cell[1], night.cell[2]));
    g.f = 0; for (const w of m.watch) { m.aim(w); assert.ok(!w.cells.has(37 * map.w + 25) || w.f !== 0, `${w.n} can see the start`); }
  }
});
test('asking Harker gives the true answer, and it can be found without asking', () => {
  const night = tonight('x1'), { g, m, p } = world(map, crew(rich({})), () => 0.99, night); m.scene = 'brief'; assert.equal(m.safeSeen(), false); perform({ g, m, p }, 0, { k: 'scene', d: 'ask', v: 'safe' }); assert.ok(m.safeSeen()); assert.ok(m.harker('safe').t.toLowerCase().includes(SAFES[night.safe][0]));
  const b = world(map, crew(rich({})), () => 0.99, night), t = b.m.safeThing; b.g.f = t.f; [b.g.x, b.g.y] = t.spots[0]; b.m.lookFor(t); for (let i = 0; i < 80; i++) { b.p.agents[0]; b.g.tick(0.05); if (b.g.job) { b.g.job.t += 0.05; if (b.g.job.t >= b.g.job.total) { const { done } = b.g.job; b.g.job = null; done(); } } } assert.ok(b.m.safeSeen());
});
test('a recruit starts at ten in everything, with a Glock', () => {
  const [r] = crew(T.fresh()); assert.deepEqual([r.hp, r.ac, r.stealth, r.picks, r.climb, r.cls, r.name], [10, 10, 2, 2, 0, 'Recruit', 'Sparrow']); assert.deepEqual(r.st, [10, 10, 10, 10, 10, 10]); assert.deepEqual(r.kit.guns, ['Glock 17']);
});
test('levels add abilities, stats are trained on their own, and a skillset only buffs two of them', () => {
  let s = rich({ medals: 10 }); assert.equal(T.train(s, 'a', ''), null); s = T.train(s, 'a', 'i'); assert.equal(s.medals, 7); let [q] = crew(s); assert.ok(q.ghost && !q.quick); assert.deepEqual(q.st, [10, 12, 10, 10, 10, 11]); s = T.train(s, 'a'); assert.ok(crew(s)[0].quick && !crew(s)[0].silent); s = T.train(s, 'a'); assert.equal(s.medals, 0); assert.ok(crew(s)[0].silent); assert.deepEqual(crew(s)[0].st, q.st); assert.equal(T.train(rich({ crew: s.crew }), 'a'), null);
  s = rich({}); for (let i = 0; i < 6; i++) s = T.raise(s, 'a', 2); assert.equal(99 - s.medals, 12); assert.equal(T.raise(s, 'a', 2), null); assert.equal(crew(s)[0].hp, 19); s = T.train(s, 'a', 'b'); assert.equal(crew(s)[0].st[2], 18); assert.equal(crew(s)[0].hp, 22);
  assert.equal(T.hire(rich({ medals: 4 }), 'b'), null); const h = T.hire(rich({}), 'b'); assert.equal(h.medals, 94); assert.equal(h.crew.b.set, ''); assert.ok(T.train(T.train(h, 'a', 'b'), 'b', 'b'), 'two of the same skillset are fine');
  for (const k of Object.keys(T.SETS)) for (const cl of [1, 2, 3]) { const [q] = crew(rich({ crew: { a: { ...T.fresh().crew.a, set: k, cl } } })); assert.ok(Object.values(q.bonus).every(Number.isFinite)); assert.equal(q.st.reduce((a, b) => a + b), 63); }
});
test('cash buys what is on the shelves, once, and it goes in the bag', () => {
  let s = rich({}); assert.equal(T.buy(s, 'MP5', 'a'), null); assert.equal(T.buy({ ...s, cash: 699 }, 'Suppressed pistol', 'a'), null); s = T.buy(s, 'Suppressed pistol', 'a'); assert.equal(s.cash, 99299); assert.equal(s.crew.a.load.side, 'Glock 17'); assert.equal(T.buy(s, 'Suppressed pistol', 'a'), null); s = T.equip(s, 'a', 'side', 'Suppressed pistol'); assert.deepEqual(crew(s)[0].kit.guns, ['Suppressed pistol']);
  s = T.buy(T.buy(s, 'Lockpick set', 'a'), 'Glass cutter', 'a'); assert.deepEqual([s.crew.a.load.g1, s.crew.a.load.g2], ['Lockpick set', 'Glass cutter']); s = T.equip(s, 'a', 'g3', 'Lockpick set'); assert.equal(s.crew.a.load.g1, ''); assert.equal(T.equip(s, 'a', 'armor', 'Lockpick set'), null); assert.equal(T.equip(s, 'a', 'main', 'M4'), null);
  const open = o => T.shelves(rich(o)); assert.deepEqual(open({}), [0]); assert.deepEqual(open({ done: { folder: true, clean: true } }), [0, 1, 2]); assert.deepEqual(open({ links: ['a', 'b', 'c', 'd'] }), [0, 3]); assert.equal(Object.values(ITEMS).filter(q => q.sh <= 2).length, 32);
  assert.deepEqual(T.tidy(JSON.parse(JSON.stringify(s))), { ...s, last: null });
});
test('attempts pay for what was done, and a clue pays once', () => {
  const pay = o => T.debrief(T.fresh(), report(o)).medals; assert.equal(pay({}), 1); assert.equal(pay({ been: false }), 0); assert.equal(pay({ safe: true }), 2); assert.equal(pay({ safe: true, out: true, result: 'Clean' }), 6); assert.equal(pay({ safe: true, out: true, result: 'Dirty' }), 5); assert.equal(pay({ goal: 'rescue', freed: true, out: true, result: 'Clean' }), 6);
  const s = T.debrief(T.fresh(), report({ clues: ['bill', 'slip'] })); assert.equal(s.medals, 3); assert.equal(T.debrief(s, report({ clues: ['bill', 'slip'] })).medals, 4);
});
test('dying means two missions off, counted by missions somebody else goes on', () => {
  let s = T.debrief(rich({ medals: 0 }), report({ fates: [{ id: 'a', fate: 'dead' }] })); assert.deepEqual(s.crew.a.away, { why: 'hurt', left: 2 }); assert.deepEqual(T.fit(s), []); const x = o => report({ fates: [{ id: 'x', fate: 'home' }], ...o }); s = T.debrief(s, x({ went: false })); assert.equal(s.crew.a.away.left, 2); s = T.debrief(s, x()); assert.equal(s.crew.a.away.left, 1); s = T.debrief(s, x()); assert.equal(s.crew.a.away, null);
});
test('a captured agent waits for a ransom in cash, or a rescue', () => {
  let s = T.debrief(rich({ medals: 0, cash: 0 }), report({ fates: [{ id: 'a', fate: 'captured', loot: [['Pearl necklace', 400]] }] })); assert.deepEqual(T.held(s), ['a']); assert.equal(s.cash, 200); assert.deepEqual(s.last.cash.at(-1), ['Pearl necklace', 400, true]); assert.equal(T.train({ ...s, medals: 50 }, 'a', 'i'), null); assert.equal(T.raise({ ...s, medals: 50 }, 'a', 1), null); assert.equal(T.free({ ...s, cash: 499 }, 'a'), null); const f = T.free({ ...s, cash: 500 }, 'a'); assert.ok(!f.crew.a.away && f.cash === 0);
  s = T.debrief(s, report({ goal: 'rescue', freed: true, out: true, result: 'Clean', fates: [{ id: 'x', fate: 'home' }, { id: 'a', fate: 'home' }] })); assert.equal(s.crew.a.away, null); assert.equal(s.cash, 1500); assert.deepEqual(s.done, { folder: false, clean: false }); assert.equal(T.ransom({ crew: { b: { cl: 3 } } }, 'b'), 2000);
});
test('cash for the job, and for what came home in a pocket', () => {
  const pay = o => T.debrief(T.fresh(), report(o)); assert.equal(pay({}).cash, 200); assert.equal(pay({ been: false }).cash, 0); const s = pay({ safe: true, out: true, result: 'Clean', fates: [{ id: 'a', fate: 'home', loot: [['Silver cufflinks', 150]] }] }); assert.equal(s.cash, 1650); assert.deepEqual(s.done, { folder: true, clean: true }); assert.equal(pay({ out: true, result: 'Dirty' }).cash, 1000);
  assert.equal(T.debrief(T.fresh(), report({ fates: [{ id: 'a', fate: 'home' }, { id: null, fate: 'home', loot: [['Jade figure', 350]] }] }), ['a']).cash, 200, 'a friend keeps their own');
});
test('who comes home: caught inside when time runs out, dead from a headshot, left behind, or out', () => {
  const mk = n => { const s = rich({ crew: { a: T.fresh().crew.a, b: { ...T.fresh().crew.a, set: 'b', cl: 1 } } }); const w = world(map, crew(s, ['a', 'b'].slice(0, n)), Math.random, tonight('f')); w.m.going = true; return w; }, at = (w, i, x, y) => w.p.run(i, () => { w.g.x = w.g.px = x; w.g.y = w.g.py = y; w.m.been = true; });
  let w = mk(2); at(w, 0, 25, 20); at(w, 1, 25, 37); w.m.end('Failed', ''); assert.deepEqual(w.m.over.report.fates.map(f => f.fate), ['captured', 'home']); w = mk(1); at(w, 0, 25, 20); w.m.fatal = w.m.down = true; w.m.end('Downed', ''); assert.equal(w.m.over.report.fates[0].fate, 'dead');
  w = mk(2); at(w, 0, 25, 37); at(w, 1, 25, 20); w.p.run(1, () => { w.m.down = true; }); w.m.end('Dirty', ''); assert.deepEqual(w.m.over.report.fates.map(f => f.fate), ['home', 'captured']); w = mk(1); w.m.going = false; w.m.giveUp(); assert.equal(w.m.over.report.went, false);
});
test('a rescue: the prisoner is out of sight, gives nothing away, and walks out with you', () => {
  const s = rich({}), [r] = crew(s, ['x']), [c] = crew(s, ['a']), night = tonight('r7', { goal: 'rescue', heat: 1 }), w = world(map, [r, { ...c, captive: true }], () => 0.5, night), { g, m, p } = w; assert.equal(m.agents.length, 2); assert.equal(m.watch.filter(q => q.kind === 'guard').length, night.start); const q = m.agents[1]; assert.ok(q.m.tied && q.m.down && q.g.f === 2); assert.ok(g.known[2].every(v => !v)); assert.equal(g.team[2].some(Boolean), false);
  const copy = world(map, [r, { ...c, captive: true }], () => 0.5, night); unpack(copy, pack(w, true), true); assert.equal(copy.m.agents[1].m.tied, true); assert.equal(m.freed(), false); q.m.tied = q.m.down = false; assert.ok(m.freed()); m.going = true; for (const i of [0, 1]) p.run(i, () => { m.been = true; g.f = 0; g.x = g.px = 25 + i; g.y = g.py = 37; }); m.watch.forEach(o => { o.away = true; }); m.tick(0.05); assert.equal(m.over.result, 'Clean'); assert.ok(m.over.report.freed && m.over.report.out);
});
test('a broken save still opens, and an old one keeps its people and its kit', () => {
  for (const bad of [null, 5, {}, { v: 1, medals: 'lots', crew: { zz: {}, r: { set: 'nope', cl: 99 } }, got: ['Death ray'] }, { v: 2, cash: 'NaN', own: ['Death ray'], crew: { a: { p: [99, -4, 'x'], load: { main: 'M4', side: 'Death ray' } } } }]) { const s = T.tidy(bad); assert.ok(s.crew.a && s.medals >= 0 && s.cash === 0 && s.own.join() === 'Glock 17' && s.crew.a.set === ''); assert.ok(Number.isFinite(T.sheetOf(s, 'a').hp)); }
  const s = T.tidy({ v: 1, medals: 4, tries: 9, crew: { r: { set: 'i', cl: 2, away: null }, b: { set: 'b', cl: 1, away: { why: 'held', left: 1 } } }, got: ['EMP lighter'], links: ['bill-slip'], clues: ['bill'], marks: {}, intel: {} }); assert.deepEqual([s.crew.a.set, s.crew.a.cl, s.crew.b.set, s.crew.b.away.why, s.medals, s.tries], ['i', 2, 'b', 'held', 16, 9]); assert.ok(s.own.includes('EMP lighter') && s.done.folder);
});