// What a token can see and where it can step. No page or database in here, so it can be tested on its own.
// The database has its own copy of this (private.map_* in the maps migration) and decides which tokens players are sent. tests/ check that both always agree: change one, change the other.
export const H = 3, EYE = 1.5, BODY = 1, OX = 0.507, OY = 0.511; // Floors are 3 yards apart. The odd offsets keep sight lines from running exactly through wall corners.
export const PTS = [[0, 0], [0.35, 0], [-0.35, 0], [0, 0.35], [0, -0.35]]; // A square is seen if any of these five points in it is.
const cross = (ox, oy, px, py, rx, ry) => (px - ox) * (ry - oy) - (py - oy) * (rx - ox);
const hit = (w, ax, ay, bx, by) => { for (let i = 0; i < w.length; i += 4) { const a = w[i], b = w[i + 1], c = w[i + 2], d = w[i + 3]; if ((cross(ax, ay, bx, by, a, b) > 0) !== (cross(ax, ay, bx, by, c, d) > 0) && (cross(a, b, c, d, ax, ay) > 0) !== (cross(a, b, c, d, bx, by) > 0)) return true; } return false; };
// Walls stop sight and steps. Closed doors do too. Windows stop only steps. Cover is a box. Half cover stops neither, three-quarter cover only steps, since you see over anything up to eye level, and full cover stops both: its diagonals stop sight, so you see its near side but not past it, and its edges stop steps.
// Light goes over anything that isn't taller than the light. Walls and shut doors reach the ceiling, and so does anything 3 yards tall.
export const COVER = { low: { n: 'Half cover', m: '½', ac: 2, h: 1 }, mid: { n: '¾ cover', m: '¾', ac: 5, h: 1.5 }, box: { n: 'Full cover', h: 2 } }, coverOf = h => (h <= 1 ? 'low' : h <= 1.5 ? 'mid' : 'box'); // how tall a thing is decides what cover it gives
export const tall = q => (COVER[q.t] ? q.h ?? COVER[q.t].h : 0);
const shades = (f, k, doors) => (f.walls || []).flatMap(q => { const [a, b, c, d] = q.p, h = tall(q); return q.t === 'wall' || (q.t === 'door' && !doors[q.id]) ? [{ p: [a, b, c, d], top: 1e6 }] : h ? [{ p: [a, b, c, d, a, d, c, b], top: h >= H ? 1e6 : k * H + h }] : []; });
// What a light stands on lifts it, up to the ceiling.
export const under = (f, l) => Math.max(0, ...(f.walls || []).filter(q => tall(q)).map(q => { const [a, b, c, d] = q.p, x = l.x + 0.5, y = l.y + 0.5; return x >= Math.min(a, c) && x <= Math.max(a, c) && y >= Math.min(b, d) && y <= Math.max(b, d) ? Math.min(H, tall(q)) : 0; }));
export const height = (f, l) => Math.min(H, (l.z ?? EYE) + (l.k ? under(f, l) : 0));
// Every kind of light: its shape, how high it hangs, how far it reaches and how wide its beam is. Lights from before there were kinds have none, and shine as plain circles.
export const LIGHTS = {
  flood: { n: 'Flood', s: 2, z: 2, r: 8, d: 14, w: 100 }, lamp: { n: 'Lamp', s: 0, z: 1, r: 0, d: 5 }, ceiling: { n: 'Ceiling', s: 1, z: 3, r: 4, d: 6 }, dome: { n: 'Dome', s: 0, z: 3, r: 6, d: 8 },
  flash: { n: 'Flashlight', s: 2, z: 1, r: 4, d: 12, w: 30 }, glow: { n: 'Glowstick', s: 0, z: 0, r: 1, d: 3 }, spot: { n: 'Spotlight', s: 2, z: 3, r: 40, d: 40, w: 14 },
};
export const outer = l => (l.k === 'spot' ? Math.min(180, l.w * 3) : l.w); // a spotlight's dim cone is three times as wide as its bright one
const six = n => Math.round(n * 1e6) / 1e6, cosd = a => six(Math.cos(a * Math.PI / 180)), sind = a => six(Math.sin(a * Math.PI / 180));
const aim = (l, k, f) => { const s = LIGHTS[l.k]?.s || 0, a = l.a || 0, o = { x: l.x, y: l.y, f: k, r: l.r, d: l.d, s, z: k * H + height(f, l) }; if (s === 1) { o.u = a % 180 ? 0 : 1; o.v = 1 - o.u; } if (s === 2) { o.u = cosd(a); o.v = sind(a); o.c = cosd(l.w / 2); o.e = cosd(outer(l) / 2); } return o; };
// How bright a light would make a square with nothing in the way: 0, 1 or 2.
function reach(l, x, y) {
  const p = x - l.x, q = y - l.y;
  if (l.s === 1) { const a = Math.max(0, -p, p - l.u), b = Math.max(0, -q, q - l.v), i = l.u ? a : b, j = l.u ? b : a; return i <= l.r && 2 * j <= l.r ? 2 : i <= l.d && 2 * j <= l.d ? 1 : 0; } // a ceiling light is 2 by 1, and so is the rectangle it lights
  const n = p * p + q * q; if (n > l.d * l.d) return 0; const near = n <= l.r * l.r; if (!l.s || !n) return near ? 2 : 1;
  const t = p * l.u + q * l.v, off = Math.abs(p * l.v - q * l.u), on = c => t > 0 && (off <= 0.5 || t * t >= c * c * n * 0.9999); return near && on(l.c) ? 2 : on(l.e) ? 1 : 0; // a beam is never thinner than a square
}
const lines = (f, doors, step) => new Float64Array((f.walls || []).flatMap(({ t, id, p: [a, b, c, d] }) => t === 'wall' || (t === 'door' && !doors[id]) || (t === 'window' && step) ? [a, b, c, d] : t === 'box' || (t === 'mid' && step) ? (step ? [a, b, c, b, c, b, c, d, c, d, a, d, a, d, a, b] : [a, b, c, d, a, d, c, b]) : []));
export function prep(map, tokens = []) {
  const { w, h } = map, doors = map.doors || {}, floors = map.floors.map((f, k) => ({ sight: lines(f, doors, false), shade: shades(f, k, doors), step: lines(f, doors, true), open: f.open || '', amb: f.amb ?? 2, stairs: new Set((f.stairs || []).map(([x, y]) => y * w + x)) }));
  const lamps = [...map.floors.flatMap((f, k) => (f.lights || []).map(l => aim(l, k, f))), ...tokens.filter(t => t.lit && t.light > 0 && !t.hidden).map(t => ({ x: t.x, y: t.y, f: t.f, r: t.light, d: t.light * 2, s: 0, z: t.f * H + EYE }))];
  for (const l of lamps) l.over = floors.map(f => new Float64Array(f.shade.flatMap(q => (q.top > l.z ? q.p : [])))); // what's too tall for this light
  return { w, h, floors, lamps, memo: new Map() };
}
const inside = (m, x, y) => x >= 0 && y >= 0 && x < m.w && y < m.h, isOpen = (m, f, x, y) => inside(m, x, y) && m.floors[f].open[y * m.w + x] === '1';
function ray(m, ax, ay, af, bx, by, bf, za = af * H + EYE, stop = k => m.floors[k].sight) {
  if (af === bf) return !hit(stop(af), ax, ay, bx, by);
  const dz = bf * H + BODY - za, up = bf > af ? 1 : -1; let px = ax, py = ay;
  for (let k = af; k !== bf; k += up) { // through each floor in between, which has to be open where the line crosses it
    const slab = up > 0 ? k + 1 : k, t = (slab * H - za) / dz, qx = ax + (bx - ax) * t, qy = ay + (by - ay) * t;
    if (!isOpen(m, slab, Math.floor(qx), Math.floor(qy)) || hit(stop(k), px, py, qx, qy)) return false; px = qx; py = qy;
  }
  return !hit(stop(bf), px, py, bx, by);
}
export const clear = (m, ax, ay, af, bx, by, bf) => (ax === bx && ay === by && af === bf) || PTS.some(([u, v]) => ray(m, ax + OX, ay + OY, af, bx + OX + u, by + OY + v, bf));
const shines = (m, l, x, y, f) => { const stop = k => l.over[k], at = (a, b) => (a === x && b === y && l.f === f) || PTS.some(([u, v]) => ray(m, a + OX, b + OY, l.f, x + OX + u, y + OY + v, f, l.z, stop)); return at(l.x, l.y) || (l.s === 1 && at(l.x + l.u, l.y + l.v)); };
// 0 dark, 1 dim, 2 bright
export function light(m, x, y, f) {
  let n = m.floors[f].amb; if (n >= 2) return 2; const key = (f * m.h + y) * m.w + x, was = m.memo.get(key); if (was !== undefined) return was;
  for (const l of m.lamps) { const v = reach(l, x, y); if (v > n && shines(m, l, x, y, f)) { n = v; if (n === 2) break; } }
  m.memo.set(key, n); return n;
}
// In the dark you make out only what's right beside you, unless you have night vision.
export function sees(m, e, x, y, f) { const n = light(m, x, y, f), near = e.f === f && Math.max(Math.abs(e.x - x), Math.abs(e.y - y)) <= 1; return (n > 0 || e.nv || near) && clear(m, e.x, e.y, e.f, x, y, f) ? Math.max(1, n) : 0; }
export function view(m, e, f) { const out = new Uint8Array(m.w * m.h); for (let y = 0, i = 0; y < m.h; y++) for (let x = 0; x < m.w; x++, i++) out[i] = sees(m, e, x, y, f); return out; }
// One step to a neighbouring square. A diagonal needs both ways around the corner to be free, so nobody squeezes past the end of a wall.
const gap = (m, f, x, y) => isOpen(m, f, x, y) && !(f > 0 && m.floors[f - 1].stairs.has(y * m.w + x));
export function step(m, f, x, y, u, v) {
  if (!inside(m, u, v) || Math.max(Math.abs(u - x), Math.abs(v - y)) !== 1 || gap(m, f, u, v)) return false; const free = (a, b, c, d) => !hit(m.floors[f].step, a + OX, b + OY, c + OX, d + OY);
  return u === x || v === y ? free(x, y, u, v) : free(x, y, u, y) && free(u, y, u, v) && free(x, y, x, v) && free(x, v, u, v);
}
// The shortest way there, one yard a square in any direction. Straight steps win ties. ok(i) limits it to squares the player knows.
export function route(m, f, x, y, u, v, ok = () => true, far = 80) {
  if (!inside(m, u, v)) return null; const n = m.w * m.h, cost = new Float64Array(n).fill(Infinity), from = new Int32Array(n).fill(-1), a = y * m.w + x, z = v * m.w + u, rows = [[a]]; cost[a] = 0;
  for (let d = 0; d <= far && d < rows.length; d++) {
    const row = (rows[d] || []).sort((p, q) => cost[p] - cost[q]); if (cost[z] <= d + 0.5 && z !== a) break;
    for (const i of row) { if (Math.round(cost[i]) !== d) continue; const cx = i % m.w, cy = (i - cx) / m.w; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const nx = cx + dx, ny = cy + dy, j = ny * m.w + nx, c = cost[i] + (dx && dy ? 1.001 : 1); if (nx < 0 || ny < 0 || nx >= m.w || ny >= m.h || c >= cost[j] || (!ok(j) && j !== z) || !step(m, f, cx, cy, nx, ny)) continue; cost[j] = c; from[j] = i; (rows[d + 1] ||= []).push(j); } }
  }
  if (z === a || from[z] < 0) return null; const path = []; for (let i = z; i !== a; i = from[i]) path.unshift([i % m.w, Math.floor(i / m.w)]); return path;
}
