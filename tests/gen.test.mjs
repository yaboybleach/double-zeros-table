import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeBuilding, encounterFor } from '../site/gen.js';
import { cleanPlan, rate } from '../site/rules.js';
const read = f => JSON.parse(readFileSync(new URL('../site/' + f, import.meta.url))), R = { ...read('rules.json'), foe: read('foes.json') };
const all = [];
for (const size of ['s', 'm', 'l']) for (let security = 0; security < 4; security++) for (const seed of ['DZ-48213', 'DZ-11111', 'DZ-90210', 'a']) all.push(makeBuilding({ seed, size, security, tags: security % 2 ? ['night', 'roof', 'cold', 'front'] : [] }));

test('the same seed and settings give the same building, and another seed a different one', () => {
  assert.deepEqual(makeBuilding({ seed: 'DZ-48213' }), makeBuilding({ seed: 'DZ-48213' }));
  assert.notDeepEqual(makeBuilding({ seed: 'DZ-48213' }).floor.walls, makeBuilding({ seed: 'DZ-48214' }).floor.walls);
  const a = makeBuilding({ seed: 'x', gs: 0 }), b = makeBuilding({ seed: 'x', gs: 1 }); assert.deepEqual(a.floor.walls, b.floor.walls); assert.notDeepEqual(a.foes, b.foes); // rerolling the guards keeps the building
});

test('everything fits on the map, and every wall, door and window is straight', () => {
  for (const b of all) {
    assert.ok(b.w <= 150 && b.h <= 150 && b.w >= 30, b.name);
    for (const q of b.floor.walls) { const [x1, y1, x2, y2] = q.p; for (const v of q.p) assert.ok(v >= 0 && v <= Math.max(b.w, b.h)); if (/wall|door|window/.test(q.t)) assert.ok(x1 === x2 || y1 === y2, JSON.stringify(q)); assert.ok(x2 <= b.w && y2 <= b.h); }
    assert.equal(new Set(b.floor.walls.map(q => q.id)).size, b.floor.walls.length, 'ids are unique');
  }
});

// Walks the building square by square, through doors but never through walls, windows or full cover.
function walk(b, from) {
  const { w, h } = b, block = new Set();
  for (const q of b.floor.walls) {
    if (q.t === 'door') continue; const [a, c, d, e] = q.p;
    if (q.t === 'wall' || q.t === 'window') { if (c === e) for (let x = Math.min(a, d); x < Math.max(a, d); x++) block.add(`h${x},${c}`); else for (let y = Math.min(c, e); y < Math.max(c, e); y++) block.add(`v${a},${y}`); }
    else if (q.t === 'box' || q.t === 'mid') for (let x = a; x < d; x++) for (let y = c; y < e; y++) block.add(`c${x},${y}`);
  }
  const seen = new Set([from.join()]), todo = [from];
  while (todo.length) {
    const [x, y] = todo.pop();
    for (const [dx, dy, edge] of [[1, 0, `v${x + 1},${y}`], [-1, 0, `v${x},${y}`], [0, 1, `h${x},${y + 1}`], [0, -1, `h${x},${y}`]]) {
      const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h || block.has(edge) || block.has(`c${X},${Y}`) || seen.has(`${X},${Y}`)) continue; seen.add(`${X},${Y}`); todo.push([X, Y]);
    }
  }
  return seen;
}

test('from the yard, every room and every guard can be reached on foot', () => {
  for (const b of all) {
    const seen = walk(b, [2, b.h - 4]);
    for (const q of b.rooms) { let n = 0; for (let x = q.x; x < q.x + q.w; x++) for (let y = q.y; y < q.y + q.h; y++) n += seen.has(`${x},${y}`); assert.ok(n > q.w * q.h * 0.4, `${b.name}: ${q.name} is cut off`); }
    for (const f of b.foes) assert.ok(seen.has(`${f.x},${f.y}`), `${b.name}: ${f.block} stands somewhere unreachable`);
  }
});

test('players get no spoilers: every label is a Spy Master note, and offices share the same floors', () => {
  for (const b of all) {
    for (const s of b.floor.shapes) if (s.k === 'text' || !s.fill) assert.equal(s.note, true, JSON.stringify(s));
    assert.deepEqual(Object.keys(b.floor).sort(), ['amb', 'lights', 'name', 'shapes', 'stairs', 'walls']);
  }
});

test('security sets the guards and the response team, and the encounter rates them', () => {
  const team = [['Faceman', 3], ['Handler', 3], ['Infiltrator', 3], ['Sharpshooter', 3]].map(([sk, cl]) => ({ sk, cl })), drs = [];
  for (let s = 0; s < 4; s++) {
    const b = makeBuilding({ seed: 'DZ-48213', security: s }), e = encounterFor(b, s), p = cleanPlan(e.data, R);
    assert.equal(p.groups[0].foes.length, b.foes.length); assert.ok(p.notes.setup.includes(b.rooms[0].name) && p.notes.tactics.includes('Yard gate'));
    assert.equal(p.groups.length, s ? 2 : 1); if (s) assert.deepEqual([p.groups[1].when, p.groups[1].n], ['alarm', 2]);
    drs.push(rate(p, team).start.dr);
  }
  for (let i = 1; i < 4; i++) assert.ok(drs[i] > drs[i - 1], `DR rises with security: ${drs}`);
});
