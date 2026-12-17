// What a token can see and where it can step. No page or database in here, so it can be tested on its own.
// The database has its own copy of this (private.map_* in the maps migration) and decides which tokens players are sent. tests/ check that both always agree: change one, change the other.
export const H = 3, EYE = 1.5, BODY = 1, OX = 0.507, OY = 0.511; // Floors are 3 yards apart. The odd offsets keep sight lines from running exactly through wall corners.
export const PTS = [[0, 0], [0.35, 0], [-0.35, 0], [0, 0.35], [0, -0.35]]; // A square is seen if any of these five points in it is.
const cross = (ox, oy, px, py, rx, ry) => (px - ox) * (ry - oy) - (py - oy) * (rx - ox);
const hit = (w, ax, ay, bx, by) => { for (let i = 0; i < w.length; i += 4) { const a = w[i], b = w[i + 1], c = w[i + 2], d = w[i + 3]; if ((cross(ax, ay, bx, by, a, b) > 0) !== (cross(ax, ay, bx, by, c, d) > 0) && (cross(a, b, c, d, ax, ay) > 0) !== (cross(a, b, c, d, bx, by) > 0)) return true; } return false; };
// Walls stop sight and steps. Closed doors do too. Windows stop only steps. Low cover stops neither. An obstacle is a box: its diagonals stop sight, so you see its near side but not past it, and its edges stop steps.
const lines = (f, doors, step) => new Float64Array((f.walls || []).flatMap(({ t, id, p: [a, b, c, d] }) => t === 'wall' || (t === 'door' && !doors[id]) || (t === 'window' && step) ? [a, b, c, d] : t === 'box' ? (step ? [a, b, c, b, c, b, c, d, c, d, a, d, a, d, a, b] : [a, b, c, d, a, d, c, b]) : []));
export function prep(map, tokens = []) {
  const { w, h } = map, doors = map.doors || {}, floors = map.floors.map(f => ({ sight: lines(f, doors, false), step: lines(f, doors, true), open: f.open || '', amb: f.amb ?? 2, stairs: new Set((f.stairs || []).map(([x, y]) => y * w + x)) }));
  const lamps = [...map.floors.flatMap((f, k) => (f.lights || []).map(l => ({ x: l.x, y: l.y, f: k, r: l.r, d: l.d }))), ...tokens.filter(t => t.lit && t.light > 0 && !t.hidden).map(t => ({ x: t.x, y: t.y, f: t.f, r: t.light, d: t.light * 2 }))];
  return { w, h, floors, lamps, memo: new Map() };
}
const inside = (m, x, y) => x >= 0 && y >= 0 && x < m.w && y < m.h, isOpen = (m, f, x, y) => inside(m, x, y) && m.floors[f].open[y * m.w + x] === '1';
function ray(m, ax, ay, af, bx, by, bf) {
  if (af === bf) return !hit(m.floors[af].sight, ax, ay, bx, by);
  const za = af * H + EYE, dz = bf * H + BODY - za, up = bf > af ? 1 : -1; let px = ax, py = ay;
  for (let k = af; k !== bf; k += up) { // through each floor in between, which has to be open where the line crosses it
    const slab = up > 0 ? k + 1 : k, t = (slab * H - za) / dz, qx = ax + (bx - ax) * t, qy = ay + (by - ay) * t;
    if (!isOpen(m, slab, Math.floor(qx), Math.floor(qy)) || hit(m.floors[k].sight, px, py, qx, qy)) return false; px = qx; py = qy;
  }
  return !hit(m.floors[bf].sight, px, py, bx, by);
}
export const clear = (m, ax, ay, af, bx, by, bf) => (ax === bx && ay === by && af === bf) || PTS.some(([u, v]) => ray(m, ax + OX, ay + OY, af, bx + OX + u, by + OY + v, bf));
// 0 dark, 1 dim, 2 bright
export function light(m, x, y, f) {
  let n = m.floors[f].amb; if (n >= 2) return 2; const key = (f * m.h + y) * m.w + x, was = m.memo.get(key); if (was !== undefined) return was;
  for (const l of m.lamps) { const q = (x - l.x) ** 2 + (y - l.y) ** 2; if (q > l.d * l.d) continue; const v = q <= l.r * l.r ? 2 : 1; if (v > n && clear(m, l.x, l.y, l.f, x, y, f)) { n = v; if (n === 2) break; } }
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
