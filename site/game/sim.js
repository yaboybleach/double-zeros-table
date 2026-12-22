// The rules side of the game: where the agent is, where they can go, what they see. No drawing in here.
// Sight, light and paths come from vision.js, the same file the Double Zeros table uses.
import { prep, view, light, route, step } from '../vision.js';

export const PACE = { walk: 3.2, sneak: 1.6 }; // yards a second, the same for every agent outside a fight
const START = { x: 16, y: 23, f: 0 };

export function newGame(map) {
  const W = map.w, H = map.h, n = W * H, id = (x, y) => y * W + x;
  const doors = [], blocked = map.floors.map(() => new Uint8Array(n)), stairs = new Set(map.floors[0].stairs.map(([x, y]) => id(x, y)));
  map.floors.forEach((f, k) => f.walls.forEach(w => {
    const [a, b, c, d] = w.p;
    if (w.t === 'door') doors.push({ id: w.id, f: k, a, b, c, d, flat: b === d });
    if (w.t === 'low') for (let y = Math.floor(b); y < Math.ceil(d); y++) for (let x = Math.floor(a); x < Math.ceil(c); x++) blocked[k][id(x, y)] = 1;
  }));
  // Paths are planned as if every door were open. The agent opens the shut ones on the way.
  const ajar = prep({ ...map, doors: Object.fromEntries(doors.map(d => [d.id, true])) }), shut = prep({ ...map, doors: {} });
  const g = { map, doors, open: {}, x: START.x, y: START.y, f: 0, px: START.x, py: START.y, dx: 0, dy: -1, path: [], then: null, moving: false, sneak: false, lamp: false, wait: 0, walked: 0, lock: {}, job: null,
    see: map.floors.map(() => new Uint8Array(n)), known: map.floors.map(() => new Uint8Array(n)), changed: 0, steps: 0 };

  // Rooms are the areas the walls close off, named by the labels already on the map.
  const rooms = map.floors.map((f, k) => {
    const at = new Array(n).fill('');
    for (const s of f.shapes.filter(s => s.k === 'text' && !s.note && !/^Stairs/.test(s.txt))) {
      const todo = [id(Math.floor(s.p[0]), Math.floor(s.p[1]))]; if (at[todo[0]]) continue; at[todo[0]] = s.txt;
      while (todo.length) { const i = todo.pop(), x = i % W, y = (i - x) / W; for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const j = id(x + u, y + v); if (step(shut, k, x, y, x + u, y + v) && !at[j]) { at[j] = s.txt; todo.push(j); } } }
    }
    return at;
  });
  g.room = () => rooms[g.f][id(g.x, g.y)] || (stairs.has(id(g.x, g.y)) ? 'Stairs' : g.f ? 'Window ledge' : 'Street');

  let eye;
  g.look = () => {
    const me = { x: g.x, y: g.y, f: g.f }; eye = prep({ ...map, doors: g.open, floors: g.dark ? map.floors.map((f, k) => ({ ...f, lights: f.lights.filter((_, i) => !g.dark.has(k + ':' + i)) })) : map.floors }, (g.lamps ? g.lamps() : g.lamp ? [me] : []).map(t => ({ ...t, lit: true, light: 4 })));
    map.floors.forEach((_, k) => { const v = view(eye, me, k); for (let i = 0; i < n; i++) { g.see[k][i] = v[i] ? Math.max(1, light(eye, i % W, Math.floor(i / W), k)) : 0; if (v[i]) g.known[k][i] = 1; } });
    g.lit = light(eye, g.x, g.y, g.f); g.changed++;
  };
  g.roomAt = (f, x, y) => rooms[f][id(x, y)] || '';
  g.isFree = (f, x, y) => x >= 0 && y >= 0 && x < W && y < H && !blocked[f][id(x, y)] && !stairs.has(id(x, y));
  // Every square within n steps, for a turn in a fight
  g.within = n => { const out = new Map([[id(g.x, g.y), 0]]); let ring = [[g.x, g.y]]; for (let k = 1; k <= n && ring.length; k++) { const next = []; for (const [x, y] of ring) for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const a = x + u, b = y + v, i = id(a, b); if ((!u && !v) || a < 0 || b < 0 || a >= W || b >= H || out.has(i) || blocked[g.f][i] || !step(ajar, g.f, x, y, a, b)) continue; out.set(i, k); if (!stairs.has(i)) next.push([a, b]); } ring = next; } return out; };
  const free = (f, i, goal) => !blocked[f][i] && (!stairs.has(i) || i === goal);
  g.eye = () => eye;
  g.path2 = (f, a, b, x, y) => { const z = id(x, y); return x < 0 || y < 0 || x >= W || y >= H || !free(f, z, z) ? null : route(ajar, f, a, b, x, y, i => free(f, i, z)); };
  const plan = (x, y) => g.path2(g.f, g.x, g.y, x, y);
  g.doorAt = (f, x, y, u, v) => doors.find(d => d.f === f && (d.flat ? Math.max(y, v) === d.b && y !== v && [x, u].some(q => q >= d.a && q < d.c) : Math.max(x, u) === d.a && x !== u && [y, v].some(q => q >= d.b && q < d.d)));

  // Walk somewhere and then do something there: work a lock, open a safe, search a desk.
  g.goDo = (spots, then) => { if (spots.some(([x, y]) => x === g.x && y === g.y)) { g.path = []; g.then = then; return true; } const ways = spots.map(([x, y]) => plan(x, y)).filter(Boolean).sort((a, b) => a.length - b.length); if (!ways.length) return false; g.path = ways[0]; g.then = then; return true; };
  g.walk = (x, y) => { if (x === g.x && y === g.y) { if (stairs.has(id(x, y))) flip(); return true; } const p = plan(x, y); if (!p) return false; g.path = p; g.then = null; return true; };
  g.useDoor = d => {
    const sides = []; for (let q = d.flat ? d.a : d.b; q < (d.flat ? d.c : d.d); q++) for (const s of [-1, 0]) sides.push(d.flat ? [q, d.b + s] : [d.a + s, q]);
    if (sides.some(([x, y]) => x === g.x && y === g.y)) { g.path = []; g.then = d; return true; }
    // Only sides that can be reached without going through this door count, if there are any.
    const ways = sides.map(([x, y]) => plan(x, y)).filter(Boolean).sort((a, b) => a.length - b.length); if (!ways.length) return false; g.path = ways[0]; g.then = d; return true;
  };
  g.nudge = (dx, dy) => { // one step from the keyboard; slides along a wall if the diagonal is blocked
    if (g.moving || g.wait > 0) return; g.then = null; g.hid = null; g.onOrder?.();
    for (const [u, v] of [[dx, dy], [dx, 0], [0, dy]]) { if (!u && !v) continue; const x = g.x + u, y = g.y + v; if (x >= 0 && y >= 0 && x < W && y < H && !blocked[g.f][id(x, y)] && step(ajar, g.f, g.x, g.y, x, y)) { g.path = [[x, y]]; return; } }
    g.dx = dx; g.dy = dy;
  };
  const face = (u, v) => { g.dx = u; g.dy = v; };
  const flip = () => { g.next = null; g.f = 1 - g.f; g.flipped = 1; g.path = [[g.x, g.y + 1]]; g.then = null; g.look(); };
  const swing = (d, to) => { g.onDoor?.(d, to); if (to) g.open[d.id] = true; else delete g.open[d.id]; g.wait = 0.26; g.reach = 0.26; g.look(); };

  g.tick = dt => {
    if (g.reach > 0) g.reach -= dt;
    if (g.wait > 0) { g.wait -= dt; return; }
    if (g.moving && !g.path.length) { g.moving = false; g.px = g.x; g.py = g.y; }
    let left = dt * (g.pace || (g.sneak ? PACE.sneak : PACE.walk)) * (g.load ? 0.5 : 1);
    while (left > 0) {
      if (!g.moving) {
        if (!g.path.length) { if (typeof g.then === 'function') { const f = g.then; g.then = null; f(); } else if (g.then) { const d = g.then; g.then = null; if (g.lock[d.id]?.(d)) return; face(d.flat ? 0 : g.x < d.a ? 1 : -1, d.flat ? (g.y < d.b ? 1 : -1) : 0); swing(d, !g.open[d.id]); } return; }
        const [u, v] = g.path[0], d = g.doorAt(g.f, g.x, g.y, u, v); face(u - g.x, v - g.y);
        if (d && !g.open[d.id] && g.lock[d.id]?.(d)) { g.path = []; g.then = null; return; }
        if (d && !g.open[d.id]) { swing(d, true); if (g.then === d) { g.then = null; g.path = []; } return; }
        g.moving = true; g.part = 0;
      }
      const [u, v] = g.path[0], long = Math.hypot(u - g.x, v - g.y), go = Math.min(left, (1 - g.part) * long); left -= go; g.part += go / long; g.walked += go;
      g.px = g.x + (u - g.x) * g.part; g.py = g.y + (v - g.y) * g.part;
      if (g.part >= 0.9999) { g.moving = false; g.x = g.px = u; g.y = g.py = v; g.path.shift(); g.steps++; if (stairs.has(id(u, v))) { flip(); return; } g.look(); if (g.next) { const f = g.next; g.next = null; if (!f()) g.refused = true; } }
    }
  };
  // Orders given mid-step wait until the agent reaches the next square, so nobody jumps or loses their footing.
  for (const k of ['walk', 'useDoor', 'goDo']) { const now = g[k]; g[k] = (...a) => { g.hid = null; g.onOrder?.(); if (!g.moving) { g.next = null; return now(...a); } g.next = () => now(...a); g.path = g.path.slice(0, 1); g.then = null; return true; }; }
  // Stop on the nearest square, for when something can't wait until the end of the step
  g.halt = () => { if (g.moving && g.path.length) { const [u, v] = g.path[0]; if (g.part >= 0.5 && !stairs.has(id(u, v))) { g.x = u; g.y = v; g.steps++; } } g.moving = false; g.px = g.x; g.py = g.y; g.path = []; g.next = null; g.then = null; g.wait = 0; g.look(); };
  g.goal = () => g.path[g.path.length - 1];
  g.inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H && (map.floors[1].open[id(x, y)] === '0' || stairs.has(id(x, y)));
  g.stairs = stairs; g.id = id; g.face = face; g.look(); return g;
}
