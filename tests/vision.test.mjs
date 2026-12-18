// node --test tests/*.mjs. Plain cases for sight and steps.
import test from 'node:test'; import assert from 'node:assert/strict';
import { prep, sees, step, route, light, view, coverOf } from '../site/vision.js';
const map = (f, o = {}, t) => prep({ w: 12, h: 12, doors: {}, floors: [].concat(f), ...o }, t), at = (x, y, f = 0, o) => ({ x, y, f, ...o });
const wall = (t, ...p) => ({ t, id: 'a', p }), open = (...c) => { const a = Array(144).fill(0); for (const [x, y] of c) a[y * 12 + x] = 1; return a.join(''); }, all = '1'.repeat(144);
test('walls and shut doors stop sight, open doors, windows and low cover don\'t', () => {
  for (const [t, see, go] of [['wall', 0, false], ['door', 0, false], ['window', 2, false], ['low', 2, true], ['mid', 2, false], ['box', 0, false]]) { const m = map({ walls: [wall(t, 5, 0, /box|mid/.test(t) ? 6 : 5, 12)] }); assert.equal(sees(m, at(2, 5), 9, 5, 0), see, t); assert.equal(step(m, 0, 4, 5, 5, 5), go, t); }
  const m = map({ walls: [wall('door', 5, 0, 5, 12)] }, { doors: { a: true } }); assert.equal(sees(m, at(2, 5), 9, 5, 0), 2); assert.ok(step(m, 0, 4, 5, 5, 5));
});
test('you see the near side of a crate but not behind it', () => { const m = map({ walls: [wall('box', 5, 5, 6, 6)] }); assert.ok(sees(m, at(2, 5), 5, 5, 0)); assert.ok(!sees(m, at(2, 5), 7, 5, 0)); assert.ok(sees(m, at(2, 5), 7, 9, 0)); });
test('darkness, lamps and night vision', () => {
  const f = { amb: 0, lights: [{ x: 9, y: 5, r: 1, d: 2 }] }, m = map(f); assert.equal(sees(m, at(1, 5), 4, 5, 0), 0); assert.equal(sees(m, at(1, 5), 2, 6, 0), 1, 'right beside you'); assert.equal(sees(m, at(1, 5), 9, 5, 0), 2); assert.equal(sees(m, at(1, 5), 7, 5, 0), 1); assert.equal(sees(m, at(1, 5, 0, { nv: true }), 4, 5, 0), 1);
  const w = map({ ...f, walls: [wall('wall', 8, 0, 8, 12)] }); assert.equal(light(w, 7, 5, 0), 0, 'light stops at walls'); const t = map({ amb: 0 }, {}, [{ x: 6, y: 6, f: 0, light: 2, lit: true }, { x: 1, y: 1, f: 0, light: 5, lit: true, hidden: true }]); assert.equal(light(t, 6, 8, 0), 2); assert.equal(light(t, 6, 10, 0), 1); assert.equal(light(t, 1, 1, 0), 0, 'a hidden lamp gives nothing away');
});
test('floors', () => {
  const solid = map([{}, {}]); assert.ok(!sees(solid, at(5, 5, 1), 5, 5, 0)); const roof = map([{}, { open: open(...[...Array(144).keys()].map(i => [i % 12, Math.floor(i / 12)]).filter(([x]) => x > 3)) }]); // a ledge 4 wide, open air beyond
  assert.ok(sees(roof, at(3, 5, 1), 9, 5, 0), 'from the edge you see the street'); assert.ok(!sees(roof, at(0, 5, 1), 4, 5, 0), 'from further back the ledge hides what is right below'); assert.ok(sees(roof, at(9, 5, 0), 3, 5, 1), 'and the street sees you'); assert.ok(!step(roof, 1, 3, 5, 4, 5), 'no walking off the edge');
  const st = map([{ stairs: [[5, 5]] }, { open: open([5, 5]) }]); assert.ok(step(st, 1, 4, 5, 5, 5), 'the top of the stairs can be stepped on'); const w = map([{ walls: [wall('wall', 6, 0, 6, 12)] }, { open: all }]); assert.ok(!sees(w, at(5, 5, 0), 7, 5, 0));
});
test('diagonals cost one yard but can\'t cut a corner', () => {
  const m = map({}); assert.equal(route(m, 0, 1, 1, 6, 6).length, 5); assert.equal(route(m, 0, 1, 1, 9, 4).length, 8); const c = map({ walls: [wall('wall', 5, 0, 5, 5)] }); assert.ok(!step(c, 0, 4, 4, 5, 5)); assert.ok(step(c, 0, 4, 5, 5, 5)); assert.equal(route(c, 0, 4, 4, 5, 4).length, 3);
  const shut = map({ walls: [wall('wall', 5, 0, 5, 12)] }); assert.equal(route(shut, 0, 4, 4, 5, 4), null); assert.equal(route(m, 0, 1, 1, 5, 1, i => i % 12 < 3), null, 'not through squares you don\'t know');
});
test('a big busy map is worked out quickly', () => { const walls = Array.from({ length: 300 }, (_, i) => wall('wall', (i * 7) % 100, (i * 13) % 100, (i * 7) % 100 + 4, (i * 13) % 100)), m = prep({ w: 100, h: 100, doors: {}, floors: [{ walls, amb: 0, lights: Array.from({ length: 20 }, (_, i) => ({ x: i * 5, y: (i * 31) % 100, r: 6, d: 12 })) }] }), t = performance.now(); view(m, at(50, 50), 0); const ms = performance.now() - t; assert.ok(ms < 1500, ms + ' ms'); console.log('big map', Math.round(ms), 'ms'); });
const lit = (l, walls = [], o = {}) => { const m = map([{ amb: 0, lights: [l], walls }], o); return (x, y, f = 0) => light(m, x, y, f); };
test('each kind of light has its own shape', () => {
  let g = lit({ k: 'lamp', x: 5, y: 5, z: 1, r: 0, d: 3 }); assert.deepEqual([g(5, 5), g(7, 5), g(8, 5), g(9, 5)], [2, 1, 1, 0]);
  g = lit({ k: 'ceiling', x: 5, y: 5, a: 0, z: 3, r: 2, d: 4 }); assert.deepEqual([g(3, 5), g(8, 5), g(9, 5), g(5, 4), g(5, 3), g(5, 2), g(3, 4)], [2, 2, 1, 2, 1, 0, 2], 'a rectangle twice as long as it is wide');
  g = lit({ k: 'ceiling', x: 5, y: 5, a: 90, z: 3, r: 2, d: 4 }); assert.deepEqual([g(5, 8), g(6, 8), g(5, 3), g(7, 5), g(8, 5)], [2, 2, 2, 1, 0]);
  g = lit({ k: 'flash', x: 1, y: 5, a: 0, z: 1, r: 3, d: 9, w: 30 }); assert.deepEqual([g(3, 5), g(8, 5), g(8, 6), g(8, 9), g(0, 5)], [2, 1, 1, 0, 0]);
  g = lit({ k: 'flood', x: 1, y: 5, a: 0, z: 2, r: 5, d: 9, w: 100 }); assert.deepEqual([g(3, 3), g(4, 8), g(1, 2)], [2, 2, 0]);
  g = lit({ k: 'spot', x: 1, y: 5, a: 0, z: 3, r: 30, d: 30, w: 14 }); assert.deepEqual([g(11, 5), g(11, 6), g(11, 8), g(11, 9)], [2, 2, 1, 0], 'a bright beam in a dimmer one');
  g = lit({ k: 'spot', x: 10, y: 10, a: 225, z: 3, r: 30, d: 30, w: 14 }); for (let i = 0; i < 10; i++) assert.equal(g(i, i), 2, 'no holes along the beam');
});
test('light goes over what isn\'t taller than it', () => {
  const at = (z, w, k = 'dome') => lit({ k, x: 2, y: 5, z, r: 9, d: 9 }, [w])(7, 5), box = (h, t = 'box') => ({ ...wall(t, 5, 5, 6, 6), ...(h ? { h } : {}) });
  assert.equal(at(3, box()), 2); assert.equal(at(2, box()), 2); assert.equal(at(1, box()), 0); assert.equal(at(3, box(3)), 0, 'a pillar up to the ceiling'); assert.equal(at(0, box(0, 'low')), 0); assert.equal(at(1, box(0, 'low')), 2); assert.equal(at(3, wall('wall', 5, 0, 5, 12)), 0);
  const on = t => lit({ k: 'glow', x: 5, y: 5, z: 0, r: 4, d: 4 }, [wall(t, 5, 5, 6, 6), { ...wall('box', 7, 5, 8, 6), h: 1 }]); assert.equal(on('low')(9, 5), 2, 'standing on a table'); assert.equal(on('window')(9, 5), 0, 'the same light on the floor');
  assert.equal(lit({ x: 2, y: 5, r: 9, d: 9 }, [box(0, 'low')])(7, 5), 2, 'older lights shine as they did'); assert.equal(lit({ x: 2, y: 5, r: 9, d: 9 }, [box()])(7, 5), 0);
});
test('a thing\'s height decides its cover', () => { assert.deepEqual([0.5, 1, 1.5, 2, 3].map(coverOf), ['low', 'low', 'mid', 'box', 'box']); const g = z => lit({ k: 'lamp', x: 2, y: 5, z, r: 9, d: 9 }, [wall('mid', 5, 5, 6, 6)])(7, 5); assert.equal(g(1), 0); assert.equal(g(1.5), 2); });
