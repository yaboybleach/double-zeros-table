// The station between missions, and the house that changes every night.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { world, perform, pack, unpack } from '../site/game/sync.js';
import { tonight, SAFES, CODES } from '../site/game/night.js';
import * as T from '../site/game/station.js';

const read = f => JSON.parse(readFileSync(new URL('../site/game/' + f, import.meta.url))), map = read('map.json'), ready = read('starters.json');
const crew = (s, ks = ['r']) => T.squadFor(s, ks, ready).map(a => a.sheet), rich = o => ({ ...T.fresh(), medals: 99, ...o });
const report = o => ({ goal: 'folder', result: 'Failed', went: true, been: true, safe: false, freed: false, out: false, clues: [], fates: [{ id: 'r', name: 'The Recruit', fate: 'home' }], ...o });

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
test('a recruit is bare, and gear changes what they carry', () => {
  const [r] = crew(T.fresh()); assert.deepEqual([r.hp, r.ac, r.stealth, r.spares, r.cls], [10, 11, 3, 1, 'Recruit']); const { m } = world(map, crew(rich({ got: ['Suppressed pistol', 'Kevlar vest'] })), Math.random, tonight('g')); m.scene = 'brief'; assert.equal(m.gun, 'glock'); assert.equal(m.armor(), 11);
  assert.ok(m.sceneDo('buy', 'Suppressed pistol')); assert.ok(!m.sceneDo('buy', 'EMP lighter')); m.deploy(); assert.equal(m.gun, 'quiet'); m.gear = { 'Kevlar vest': 0 }; assert.equal(m.armor(), 13);
});
test('levels cost what the Leveling Guide says and add their features', () => {
  let s = rich({ medals: 10 }); assert.equal(T.train(s, 'r', ''), null); s = T.train(s, 'r', 'i'); assert.equal(s.medals, 7); assert.ok(crew(s)[0].ghost && !crew(s)[0].quick); s = T.train(s, 'r'); assert.equal(s.medals, 4); assert.ok(crew(s)[0].quick && !crew(s)[0].silent); s = T.train(s, 'r'); assert.equal(s.medals, 0); assert.ok(crew(s)[0].silent); assert.equal(T.COST.reduce((a, b) => a + b) - 3, 67);
  assert.equal(T.hire(rich({ medals: 7 }), 'b'), null); const h = T.hire(rich({}), 'b'); assert.equal(h.crew.b.cl, 1); assert.equal(T.train(h, 'r', 'b'), null); assert.equal(T.hire(s, 'i'), null); assert.equal(T.buy(T.buy(rich({}), 'Glass cutter'), 'Glass cutter'), null);
  for (const k of Object.keys(T.SETS)) for (const cl of [1, 2, 3]) { const [q] = crew(rich({ crew: { r: { set: k, cl, away: null } } })); assert.ok(Object.values(q.bonus).every(Number.isFinite)); assert.ok(q.name.length > 4); }
});
test('attempts pay for what was done, and a clue pays once', () => {
  const pay = o => T.debrief(T.fresh(), report(o)).medals; assert.equal(pay({}), 1); assert.equal(pay({ been: false }), 0); assert.equal(pay({ safe: true }), 2); assert.equal(pay({ safe: true, out: true, result: 'Clean' }), 6); assert.equal(pay({ safe: true, out: true, result: 'Dirty' }), 5); assert.equal(pay({ goal: 'rescue', freed: true, out: true, result: 'Clean' }), 6);
  const s = T.debrief(T.fresh(), report({ clues: ['bill', 'slip'] })); assert.equal(s.medals, 3); assert.equal(T.debrief(s, report({ clues: ['bill', 'slip'] })).medals, 4);
});
test('dying means two missions off, counted by missions somebody else goes on', () => {
  let s = T.debrief(rich({ medals: 0 }), report({ fates: [{ id: 'r', fate: 'dead' }] })); assert.deepEqual(s.crew.r.away, { why: 'hurt', left: 2 }); assert.deepEqual(T.fit(s), []); const x = o => report({ fates: [{ id: 'x', fate: 'home' }], ...o }); s = T.debrief(s, x({ went: false })); assert.equal(s.crew.r.away.left, 2); s = T.debrief(s, x()); assert.equal(s.crew.r.away.left, 1); s = T.debrief(s, x()); assert.equal(s.crew.r.away, null);
});
test('a captured agent waits for a ransom or a rescue', () => {
  let s = T.debrief(rich({ medals: 0 }), report({ fates: [{ id: 'r', fate: 'captured' }] })); assert.deepEqual(T.held(s), ['r']); assert.equal(T.train({ ...s, medals: 50 }, 'r', 'i'), null); assert.equal(T.free({ ...s, medals: 1 }, 'r'), null); assert.equal(T.free({ ...s, medals: 2 }, 'r').crew.r.away, null);
  s = T.debrief(s, report({ goal: 'rescue', freed: true, out: true, result: 'Clean', fates: [{ id: 'x', fate: 'home' }, { id: 'r', fate: 'home' }] })); assert.equal(s.crew.r.away, null); assert.equal(T.ransom({ crew: { b: { cl: 3 } } }, 'b'), 8);
});
test('who comes home: caught inside when time runs out, dead from a headshot, left behind, or out', () => {
  const mk = n => { const s = rich({ crew: { r: { set: '', cl: 0, away: null }, b: { set: 'b', cl: 1, away: null } } }); const w = world(map, crew(s, ['r', 'b'].slice(0, n)), Math.random, tonight('f')); w.m.going = true; return w; }, at = (w, i, x, y) => w.p.run(i, () => { w.g.x = w.g.px = x; w.g.y = w.g.py = y; w.m.been = true; });
  let w = mk(2); at(w, 0, 25, 20); at(w, 1, 25, 37); w.m.end('Failed', ''); assert.deepEqual(w.m.over.report.fates.map(f => f.fate), ['captured', 'home']); w = mk(1); at(w, 0, 25, 20); w.m.fatal = w.m.down = true; w.m.end('Downed', ''); assert.equal(w.m.over.report.fates[0].fate, 'dead');
  w = mk(2); at(w, 0, 25, 37); at(w, 1, 25, 20); w.p.run(1, () => { w.m.down = true; }); w.m.end('Dirty', ''); assert.deepEqual(w.m.over.report.fates.map(f => f.fate), ['home', 'captured']); w = mk(1); w.m.going = false; w.m.giveUp(); assert.equal(w.m.over.report.went, false);
});
test('a rescue: the prisoner is out of sight, gives nothing away, and walks out with you', () => {
  const s = rich({}), [r] = crew(s, ['x']), [c] = crew(s, ['r']), night = tonight('r7', { goal: 'rescue', heat: 1 }), w = world(map, [r, { ...c, captive: true }], () => 0.5, night), { g, m, p } = w; assert.equal(m.agents.length, 2); assert.equal(m.watch.filter(q => q.kind === 'guard').length, night.start); const q = m.agents[1]; assert.ok(q.m.tied && q.m.down && q.g.f === 2); assert.ok(g.known[2].every(v => !v)); assert.equal(g.team[2].some(Boolean), false);
  const copy = world(map, [r, { ...c, captive: true }], () => 0.5, night); unpack(copy, pack(w, true), true); assert.equal(copy.m.agents[1].m.tied, true); assert.equal(m.freed(), false); q.m.tied = q.m.down = false; assert.ok(m.freed()); m.going = true; for (const i of [0, 1]) p.run(i, () => { m.been = true; g.f = 0; g.x = g.px = 25 + i; g.y = g.py = 37; }); m.watch.forEach(o => { o.away = true; }); m.tick(0.05); assert.equal(m.over.result, 'Clean'); assert.ok(m.over.report.freed && m.over.report.out);
});
test('a broken or old save still opens', () => { for (const bad of [null, 5, {}, { v: 1, medals: 'lots', crew: { zz: {}, r: { set: 'nope', cl: 99 } }, got: ['Death ray'] }]) { const s = T.tidy(bad); assert.ok(s.crew.r && s.medals >= 0 && !s.got.length && s.crew.r.set === ''); T.sheetOf(s, 'r', ready); } });
