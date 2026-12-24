// Every weapon, armor and gadget the station can hand out, used in the house.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { world, perform, pack, unpack } from '../site/game/sync.js';
import { tonight } from '../site/game/night.js';
import * as T from '../site/game/station.js';
import { ITEMS, SLOTS, fits, LOOT } from '../site/game/kit.js';

const map = JSON.parse(readFileSync(new URL('../site/game/map.json', import.meta.url))), built = Object.keys(ITEMS).filter(n => ITEMS[n].sh <= 3);
// An agent with these things in their bag, one guard placed near them in the entrance hall, everyone else gone
const put = (items, { roll = 0.99, away = 3, p = [0, 0, 0, 0, 0, 0], n = 1 } = {}) => {
  let s = { ...T.fresh(), own: [...new Set(['Glock 17', ...items])] }; s.crew.a.p = p; for (const i of items) s = T.equip(s, 'a', Object.keys(SLOTS).find(z => fits(z, i) && (z === 'side' || !s.crew.a.load[z])), i);
  const sheet = T.sheetOf(s, 'a'), w = world(map, Array.from({ length: n }, () => sheet), () => roll, tonight('arm')), { g, m } = w; m.deploy(); m.going = true; Object.assign(g, { x: 25, y: 20, px: 25, py: 20, f: 0, dx: 0, dy: 1 }); const [k, ...rest] = m.watch.filter(q => q.kind === 'guard'); m.watch.forEach(q => { if (q !== k) { q.x = q.px = 2; q.y = q.py = 2; q.f = 1; q.cells.clear(); } }); Object.assign(k, { x: 25, y: 20 + away, px: 25, py: 20 + away, f: 0, ang: Math.PI / 2, want: Math.PI / 2, path: [], moving: false }); g.look(); m.aim(k); return { ...w, k, rest, menu: q => m.menu({ guard: k }).list.find(o => o.n === q), use: q => m.abilities().find(o => o.n === q) };
};
const spot = (() => { const { g, m, k } = put([]); return g.isFree(0, 25, 20) && g.isFree(0, 25, 23) && m.mineSee(k); })();
test('the test spot is a real one', () => assert.ok(spot));

test('every gun on the shelves fires in each of its modes, with its own damage and noise', () => {
  for (const n of built.filter(n => ITEMS[n].mag)) for (const [i, mode] of ITEMS[n].modes.entries()) {
    const w = put([n], { p: [2, 2, 0, 0, 0, 0] }), { m, k } = w; if (m.gun !== n) m.swap(); assert.equal(m.gun, n); assert.equal(m.rounds[n], ITEMS[n].mag); const o = w.menu(i ? `Shoot him, ${{ Burst: 'burst', Full: 'full auto' }[mode]}` : 'Shoot him'); assert.ok(o, n + ' ' + mode); o.go();
    assert.equal(ITEMS[n].mag - m.rounds[n], { Bolt: 1, Semi: 2, Burst: 3, Full: 5 }[mode], n); assert.ok(k.out, `${n}: a natural 20 to the head drops him`); assert.equal(m.alarm.alarm, ITEMS[n].quiet ? 0 : 2, n + ' noise');
  }
});
test('blades, fists and thrown knives are silent', () => {
  for (const n of ['', 'Throwing knives', 'Brass knuckles', 'Printed knife']) { const w = put(n ? [n] : [], { away: 1 }), o = w.menu(['', 'Brass knuckles'].includes(n) ? 'Hit him' : 'Use the knife'); assert.ok(o && o.how.includes('silent'), n); o.go(); assert.ok(w.k.out, n); assert.equal(w.m.alarm.alarm, 0); }
  const w = put(['Throwing knives'], { away: 5 }); w.menu('Throw a knife').go(); assert.equal(w.m.knives, 2); assert.ok(w.k.out); assert.equal(w.k.stuck, 1); assert.equal(w.m.alarm.alarm, 0); const g = put(['Garrote'], { away: 1, p: [2, 0, 0, 0, 0, 0] }); g.menu('Use the garrote').go(); assert.equal(g.k.out, 'dead'); assert.equal(g.m.alarm.alarm, 0);
});
test('armor sets the Armor Class, and a big gun is hard to talk your way past', () => {
  const ac = (l, p) => put(l, { p }).m.armor(); assert.equal(ac([]), 10); assert.equal(ac(['Armored suit lining'], [0, 4, 0, 0, 0, 0]), 13); assert.equal(ac(['Kevlar vest'], [0, 4, 0, 0, 0, 0]), 14); assert.equal(ac(['Plate carrier'], [0, 6, 0, 0, 0, 0]), 16); assert.equal(ac(['Tactical vest']), 13); assert.equal(ac(['Kevlar vest', 'Riot shield']), 14);
  assert.equal(put(['M4']).m.tweak('Deception').edge, -1); assert.equal(put(['MP5']).m.tweak('Deception').edge, 0);
});
test('no gun at all still works', () => { const s = T.equip(T.fresh(), 'a', 'side', ''), { m } = world(map, [T.sheetOf(s, 'a')], () => 0.5, tonight('z')); m.deploy(); assert.equal(m.gunNow().n, 'No gun'); m.swap(); m.reload(); assert.ok(!m.guardMenu(m.watch[0]).list.some(o => /Shoot|Reload/.test(o.n))); });
test('smoke hides you for three rounds, both ways', () => {
  const { g, m, k, use } = put(['Smoke pellet pack']); assert.ok(m.line(k)); assert.ok(use('Smoke pellet pack').aim); m.throwGear('Smoke pellet pack', 26, 21); assert.equal(m.gear['Smoke pellet pack'], 2); assert.ok(!m.line(k) && !m.mineSee(k)); m.aim(k); assert.ok(!m.inView(k)); m.wane(5); assert.ok(!m.line(k)); m.wane(2); assert.ok(m.line(k)); const r = put(['Smoke pellet pack', 'Rebreather']); r.m.throwGear('Smoke pellet pack', 26, 21); assert.ok(r.m.mineSee(r.k) && !r.m.line(r.k)); assert.ok(g);
});
test('the taser drops him for a turn, and twice is all you get', () => { const w = put(['Taser']); w.menu('Use the taser').go(); assert.ok(w.k.trip > 0); assert.equal(w.m.gear.Taser, 1); assert.equal(w.m.alarm.alarm, 0); });
test('a sensor buzzes when a guard walks by, not when you do', () => { const w = put(['Motion sensor pack']); w.use('Motion sensor pack').go(); assert.equal(w.m.sensors.length, 1); w.m.log.length = 0; w.m.onStep(w.k); assert.ok(w.m.log.some(l => /buzzes/.test(l.t))); w.m.log.length = 0; w.m.onStep(w.k); assert.equal(w.m.log.length, 0); });
test('the jammer keeps their radios quiet, and yours', () => { const w = put(['Signal jammer']); w.use('Signal jammer').go(); assert.equal(w.m.hush, 300); const r = w.m.radioIn; w.m.homeTick(1); assert.equal(w.m.radioIn, r); w.m.wane(301); assert.equal(w.m.hush, 0); });
test('a deafened guard doesn’t come to a noise', () => { const w = put(['Sonic emitter']); w.use('Sonic emitter').go(); assert.ok(w.k.deaf > 0); assert.equal(w.m.noise(25, 22, 0, 10), false); w.m.wane(61); assert.equal(w.m.noise(25, 22, 0, 10), true); });
test('the cloner copies the safe key without a roll', () => { const w = put(['Card cloner'], { away: 1, roll: 0 }); w.k.key = true; w.menu('Copy the key on his belt').go(); assert.equal(w.m.story.key, true); assert.equal(w.k.aware ?? false, false); assert.equal(w.m.gear['Card cloner'], 2); });
test('goggles see in the dark, and nobody sees you any better', () => { const dark = l => { const w = put(l, { away: 12 }); w.g.map.floors[0].lights.forEach((_, i) => w.g.dark.add('0:' + i)); w.g.look(); return [w.g.see[0].filter(v => v === 2).length, w.g.lit]; }, [a, la] = dark([]), [b, lb] = dark(['Night-vision goggles']); assert.ok(b > a + 20, `${a} ${b}`); assert.equal(la, lb); });
test('the door ram helps with doors only', () => { const { m } = put(['Door ram']); assert.equal(m.tweak('Breaching').edge, 1); assert.equal(m.tweak('Athletics').edge, 0); });
test('the drone shows the floor, and a friend’s screen too', () => { const w = put(['Recon drone'], { n: 2 }), seen = q => q.g.known[0].filter(Boolean).length, was = seen(w); w.use('Recon drone').go(); assert.ok(seen(w) > was + 100 && w.m.reveal >= 12); const c = put(['Recon drone'], { n: 2 }), had = seen(c); unpack(c, pack(w), true); assert.ok(seen(c) > had + 100); });
test('gas puts the room to sleep, you included unless you brought air', () => { const w = put(['Knockout gas capsule'], { roll: 0.05 }); w.m.throwGear('Knockout gas capsule', 26, 22); assert.equal(w.k.out, 'out cold'); assert.ok(w.m.hp < 10); const r = put(['Knockout gas capsule', 'Rebreather'], { roll: 0.05 }); r.m.throwGear('Knockout gas capsule', 26, 22); assert.ok(r.k.out && r.m.hp === 10); });
test('the zipline goes from an upstairs window to the street', () => { const w = put(['Belt zipline']), win = map.floors[1].walls.find(q => q.t === 'window'); w.g.f = 1; assert.ok(w.m.menu({ win }).list.some(o => o.n === 'Zipline to the street')); w.g.f = 0; });
test('every gadget says something about itself in the abilities list', () => { for (const n of built.filter(n => ITEMS[n].k === 'Gadgets' && n !== 'Lockpick set')) { const o = put([n]).use(n); assert.ok(o?.how, n); } });

test('four valuables a night, in places you can reach, and they come out in your pocket', () => {
  for (let i = 0; i < 40; i++) { const { m } = world(map, [T.sheetOf(T.fresh(), 'a')], () => 0.5, tonight('L' + i)); assert.equal(Object.keys(m.night.loot).length, 4); for (const [id, n] of Object.entries(m.night.loot)) { assert.ok(LOOT[n][1].includes(id)); const t = m.things.find(q => q.id === id); assert.ok(t.spots.length, id); } }
  const w = put([]), [id, n] = Object.entries(w.m.night.loot)[0], t = w.m.things.find(q => q.id === id); w.g.f = t.f; [w.g.x, w.g.y] = t.spots[0]; w.m.menu({ thing: t }).list.find(o => o.n === 'Look for valuables').go(); if (!w.g.job) w.g.tick(0.05); const { done } = w.g.job; w.g.job = null; done(); assert.deepEqual(w.m.pocket, [n]); assert.ok(!w.m.menu({ thing: t }).list.some(o => o.n === 'Look for valuables')); w.m.been = true; w.m.end('Failed', ''); assert.deepEqual(w.m.over.report.fates[0].loot, [[n, LOOT[n][0]]]);
});
test('kit survives the trip to another browser', () => { const items = ['MP5', 'Suppressed pistol', 'Throwing knives', 'Kevlar vest', 'Taser'], a = put(items), b = put(items); a.m.knives = 1; a.m.rounds.MP5 = 12; a.m.pocket = ['Pearl necklace']; a.m.smoke = [{ x: 25, y: 21, f: 0, t: 4 }]; unpack(b, pack(a, true), true); assert.deepEqual([b.m.knives, b.m.rounds.MP5, b.m.pocket, b.m.smoke.length], [1, 12, ['Pearl necklace'], 1]); assert.ok(perform); });
test('semi-auto pistols and SMGs roll 2d4, a single round rolls 1d6, and guards’ Glocks hit like yours', () => {
  for (const [n, q] of Object.entries(ITEMS)) if (q.mag && ['Pistol', 'SMG'].includes(q.c)) { assert.deepEqual(q.dice, n === 'Suppressed pistol' ? [1, 6] : [2, 4], n); assert.equal(q.r[0][1], q.dice.join('d'), n); }
  assert.match(readFileSync(new URL('../site/game/fight.js', import.meta.url), 'utf8'), /foe: w, label: 'Glock 17'[^}]*dice: GUNS\['Glock 17'\]\.dice/);
});
test('cards say what the rules do: openly carried kit, and what never runs out', () => {
  for (const [n, q] of Object.entries(ITEMS)) { assert.equal(q.r.some(r => r[0] === 'Talking'), !!q.overt, n); if (q.uses === 0) assert.equal(q.r[0][1], 'Unlimited', n); }
});
test('a prisoner has nothing left in their pockets', () => {
  const src = readFileSync(new URL('../site/game/base.js', import.meta.url), 'utf8'); assert.match(src, /c\.sheet\.captive = true; c\.sheet\.kit = \{ guns: \[\]/); const a = T.sheetOf(T.fresh(), 'a'), c = { ...a, id: 'b', captive: true, kit: { guns: [], melee: '', armor: '', shield: false, gear: {} } }, { m, p } = world(map, [a, c], () => 0.5, tonight('q', { goal: 'rescue', heat: 1 })); p.run(1, () => { assert.equal(m.gunNow().n, 'No gun'); assert.deepEqual(m.gear, {}); assert.equal(m.armor(), 10); m.swap(); m.reload(); assert.ok(m.abilities()); });
});
test('a mission saved before the armory starts over instead of loading agents that no longer exist', async () => {
  const { session } = await import('../site/game/net.js'), go = old => { let t = 0; const net = { on: null, send() {}, save() {}, load: () => old }, s = session({ map, id: 'me', sheet: T.sheetOf(T.fresh(), 'a'), net, first: false, brief: true, ui: {}, now: () => t, rand: () => 0.5, nightly: { goal: 'folder', heat: 0 } }); for (; t < 5000; t += 100) s.step(0.1); return s; };
  let kept = null; const a = go(null); assert.equal(a.role, 'host'); a.w.m.going = true; a.w.m.time = 400; { let t = 0; const net = { on: null, send() {}, save: q => { kept = q; }, load: () => null }, s = session({ map, id: 'me', sheet: T.sheetOf(T.fresh(), 'a'), net, first: true, brief: true, ui: {}, now: () => t, rand: () => 0.5, nightly: { goal: 'folder', heat: 0 } }); s.step(0.1); s.w.m.time = 400; t = 20000; s.step(0.1); s.bye(); }
  kept = JSON.parse(JSON.stringify(kept)); assert.equal(go(kept).run, kept.run); const { v, ...old } = kept; assert.ok(v); assert.notEqual(go(old).run, kept.run); assert.equal(go(old).w.m.gun, 'Glock 17');
});
