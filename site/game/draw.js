// The picture side of the game. It reads the game state and never changes it.
const TW = 12, TH = 6, UP = 27; // half a tile, and how far apart the floors are drawn
const FLOOR = { '#8fa37a': 'grass', '#c9a878': 'wood', '#dcd6c6': 'tile', '#b9b4a8': 'stone', '#a8554d': 'carpet' }; // the map's floor colours pick the tiles
const PAPER = { tile: 'tiled', carpet: 'red', wood: 'plaster', stone: 'plaster' };
const THINGS = { w00n42: 'counter', w00n43: 'larder', w00n44: 'sofa', w00n45: 'dresser', w00n46: 'shelves', w00n47: 'hedge', w00n48: 'hedge', w01n29: 'books', w01n30: 'bath', w01n31: 'bedA', w01n32: 'bedB', w01n33: 'desk' };
const GLOW = [0.18, 0.28, 0.41, 0.53, 0.65, 0.78, 0.9, 1.04]; // eight brightness steps, so light moves in bands like an old game
const CW = 28, CH = 34;
export const OUTFITS = [
  { n: 'Navy suit' },
  { n: 'Black turtleneck', coat: [40, 40, 48], coatD: [28, 28, 36], coatL: [58, 58, 68], shirt: [40, 40, 48], tie: [40, 40, 48], hair: [30, 26, 30], hairL: [58, 50, 58] },
  { n: 'Wine red blazer', coat: [122, 38, 48], coatD: [84, 26, 38], coatL: [158, 58, 64], hair: [92, 52, 30], hairL: [140, 86, 50], skin: [150, 100, 72], skinD: [112, 70, 50], tie: [24, 22, 28] },
  { n: 'White dinner jacket', coat: [222, 216, 200], coatD: [172, 164, 152], coatL: [244, 240, 228], hair: [196, 150, 72], hairL: [230, 192, 110], skin: [240, 196, 164], skinD: [204, 150, 120], tie: [24, 22, 28] },
];
// A squad run by one player: each skillset has its own clothes, to match the portraits
const LOOKS = { Infiltrator: OUTFITS[1], Faceman: OUTFITS[3], 'Tech Operative': { hair: [42, 32, 38], hairL: [74, 58, 64], skin: [185, 130, 96], skinD: [138, 90, 66], coat: [58, 84, 120], coatD: [40, 59, 87], coatL: [86, 114, 153], shirt: [217, 178, 90], tie: [217, 178, 90] },
  Handler: { ...OUTFITS[2], hair: [107, 58, 38], hairL: [154, 90, 58], skin: [197, 138, 102], skinD: [148, 96, 70], shirt: [232, 224, 208], tie: [232, 224, 208] }, Bruiser: { coat: [76, 58, 44], coatD: [53, 40, 31], coatL: [107, 83, 62], shirt: [143, 138, 128], tie: [143, 138, 128], hair: [31, 26, 28], hairL: [55, 48, 47], skin: [138, 90, 64], skinD: [99, 61, 43] }, Sharpshooter: { coat: [74, 90, 72], coatD: [53, 66, 51], coatL: [101, 119, 95], shirt: [43, 48, 41], tie: [43, 48, 41], hair: [185, 138, 72], hairL: [220, 180, 110], skin: [216, 166, 132], skinD: [168, 120, 96] } };
const GUARD = { coat: [104, 96, 62], coatD: [72, 66, 42], coatL: [134, 124, 84], leg: [58, 52, 38], legD: [42, 38, 28], hair: [52, 60, 44], hairL: [86, 96, 68], shirt: [150, 140, 100], tie: [28, 26, 24] };
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const px = (img, swap) => { // one copy of a sheet for each brightness step: cool in the dark, warm in the light
  const base = cv(img.width, img.height), b = base.getContext('2d', { willReadFrequently: true }); b.drawImage(img, 0, 0); const src = b.getImageData(0, 0, img.width, img.height), s = src.data;
  if (swap) for (let i = 0; i < s.length; i += 4) { const to = swap.get(s[i] << 16 | s[i + 1] << 8 | s[i + 2]); if (to) { s[i] = to[0]; s[i + 1] = to[1]; s[i + 2] = to[2]; } }
  return GLOW.map((k, n) => { const c = cv(img.width, img.height), o = new ImageData(img.width, img.height), d = o.data, cool = 1 - n / 7, r = k * (1.05 - 0.3 * cool), g = k * (1 - 0.1 * cool), l = k * (0.9 + 0.5 * cool); for (let i = 0; i < s.length; i += 4) { d[i] = s[i] * r; d[i + 1] = s[i + 1] * g; d[i + 2] = s[i + 2] * l; d[i + 3] = s[i + 3]; } c.getContext('2d').putImageData(o, 0, 0); return c; });
};

export function painter(canvas, g, m, art, team) { // team: everyone in the mission, from party.js
  const { map } = g, W = map.w, H = map.h, ctx = canvas.getContext('2d'), P = (x, y) => [(x - y) * TW, (x + y) * TH], house = px(art.house);
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const mats = map.floors.map(f => { const m = new Array(W * H).fill('street'); for (const s of f.shapes) if (s.k === 'rect' && FLOOR[s.c]) for (let y = s.p[1]; y < s.p[3]; y++) for (let x = s.p[0]; x < s.p[2]; x++) m[y * W + x] = FLOOR[s.c]; return m; });
  const mat = (f, x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 'street' : mats[f][y * W + x]);
  const now = map.floors.map(() => new Float32Array(W * H)), lv = (f, x, y) => now[f][Math.max(0, Math.min(H - 1, y)) * W + Math.max(0, Math.min(W - 1, x))];
  const dye = o => { const swap = new Map(); for (const k in art.keys) if (o[k]) { const c = art.keys[k]; swap.set(c[0] << 16 | c[1] << 8 | c[2], o[k]); } return px(art.agent, swap); };
  const guards = dye(GUARD), turned = new Map();
  const dyed = OUTFITS.map(dye), others = () => team.agents.map((a, i) => ({ a, i, q: a.g, px: a.g.px, py: a.g.py })).filter(o => o.i !== team.cur && o.q.f === g.f), worn = {}, clothes = i => { const c = team.squad && team.agents[i]?.sheet.cls; return LOOKS[c] ? (worn[c] ||= dye(LOOKS[c])) : dyed[(outfit + i) % dyed.length]; }; let outfit = 0;
  let agent, cam = null, hover = null, fade = 0, refuse = 0, bad = null;
  const api = { w: 0, h: 0 };

  // Everything that stands up: pieces of wall, doors and furniture.
  function pieces(f, garden) {
    const out = [];
    for (const w of map.floors[f].walls) {
      const [a, b, c, d] = w.p;
      if (THINGS[w.id]) { const hedge = THINGS[w.id] === 'hedge'; if (garden === undefined || garden === hedge) { const near = []; for (let y = Math.floor(b); y <= Math.floor(d); y++) for (let x = Math.floor(a); x <= Math.floor(c); x++) if (!(x === Math.floor(c) && y === Math.floor(d))) near.push([x, y]); out.push({ id: w.id, s: THINGS[w.id], x1: a, y1: b, x2: c, y2: d, at: [a, b], near, thing: true }); } continue; }
      if (w.t !== 'wall' && w.t !== 'window' && w.t !== 'door') continue; const flat = b === d, len = flat ? c - a : d - b;
      for (let i = 0; i < len; i++) {
        const x = flat ? a + i : a, y = flat ? b : b + i, near = [x, y], far = flat ? [x, y - 1] : [x - 1, y], outer = !g.inside(...near) && !g.inside(...far); if (garden !== undefined && garden !== outer) continue;
        const low = g.inside(...far) || (outer && mat(f, ...near) === 'street'), paper = g.inside(...near) ? PAPER[mat(f, ...near)] : 'brick', dir = flat ? 'x' : 'y', o = { x1: x, y1: y, x2: flat ? x + 1 : x, y2: flat ? y : y + 1, at: [x, y], near: low || w.t === 'door' ? [near, far] : [near], low };
        if (w.t === 'window') { o.win = w; o.tail = `-${paper}-${dir}-${low ? 'low' : 'full'}`; } if (w.t === 'wall' && outer) o.wall = { near: [near], far };
        if (w.t === 'door') { const last = i > 0; o.door = w.id; o.s = `door-${dir}`; o.open = { s: `open-${dir}`, at: flat ? [last ? x + 1 : x, y - 1] : [x - 1, last ? y + 1 : y] }; } else o.s = `${w.t}-${paper}-${dir}-${low ? 'low' : 'full'}`;
        out.push(o);
      }
    }
    if (garden !== true) { const [x, y] = map.floors[0].stairs[0]; if (f === 0) out.push({ s: 'stairs', x1: x, y1: y, x2: x + 2, y2: y + 1, at: [x, y], near: [[x, y], [x + 1, y], [x, y + 1]] }); }
    return sort(out);
  }
  const box = o => { const q = art.pos[o.s], [x, y] = P(...o.at); return [x - q[4], y - q[5], x - q[4] + q[2], y - q[5] + q[3]]; };
  function sort(list) { // back to front: a piece waits for everything that stands behind it and overlaps it
    const e = 1e-6, back = (a, b) => a.x2 <= b.x1 + e || a.y2 <= b.y1 + e, bs = list.map(box), after = list.map((b, j) => list.flatMap((a, i) => (i !== j && bs[i][0] < bs[j][2] && bs[j][0] < bs[i][2] && back(a, b) && !back(b, a) ? [i] : [])));
    const done = new Uint8Array(list.length), out = [], visit = i => { if (done[i]) return; done[i] = 1; after[i].forEach(visit); out.push(list[i]); }; list.map((o, i) => [o.x1 + o.x2 + o.y1 + o.y2, i]).sort((a, b) => a[0] - b[0]).forEach(([, i]) => visit(i)); return out;
  }
  const sets = [pieces(0), pieces(1)], garden = pieces(0, true);
  const front = []; // the front of the house, seen from upstairs
  for (const w of map.floors[0].walls) { if (THINGS[w.id]) continue; const [a, b, c, d] = w.p, flat = b === d; if (!['wall', 'window', 'door'].includes(w.t)) continue; for (let i = 0; i < (flat ? c - a : d - b); i++) { const x = flat ? a + i : a, y = flat ? b : b + i; if (!g.inside(x, y) && g.inside(flat ? x : x - 1, flat ? y - 1 : y)) front.push({ s: `${w.t === 'window' ? 'window' : 'wall'}-brick-${flat ? 'x' : 'y'}-full`, at: [x, y], near: [[x, y]] }); } }

  const put = (s, x, y, n) => { const q = art.pos[s]; ctx.drawImage(house[n], q[0], q[1], q[2], q[3], Math.round(x) - q[4], Math.round(y) - q[5], q[2], q[3]); };
  const look = o => (o.door && g.open[o.door] ? o.open : o.win && m.windows[o.win.id] && m.windows[o.win.id] !== 'shut' ? { s: (m.windows[o.win.id] === 'open' ? 'winopen' : 'winbroke') + o.tail, at: o.at } : o);
  const level = (o, f) => Math.round(Math.max(...o.near.map(([x, y]) => lv(f, x, y))));
  function piece(o, f, ox, oy) { let n = level(o, f); if (o.thing && !n) return; const v = look(o), [x, y] = P(...v.at); put(v.s, x + ox, y + oy, n); }
  function ground(f, ox, oy, want) {
    const x0 = -9, x1 = W + 9, y0 = -9, y1 = H + 9;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const [a, b] = P(x, y), X = a + ox, Y = b + oy; if (X < -14 || Y < -14 || X > api.w + 14 || Y > api.h + 14 || !want(x, y)) continue; put(`${mat(f, x, y)}${x & 3}${y & 3}`, X, Y, Math.round(lv(f, x, y))); }
  }
  const diamond = (x, y, ox, oy, c) => { const [a, b] = P(x, y), X = Math.round(a + ox), Y = Math.round(b + oy); ctx.fillStyle = c; for (let i = 0; i < 12; i++) for (const s of [-1, 1]) { ctx.fillRect(X + (s > 0 ? i : -i - 1), Y + (i >> 1), 1, 1); ctx.fillRect(X + (s > 0 ? i : -i - 1), Y + 11 - (i >> 1), 1, 1); } };
  // Which way a body faces on screen: four directions, two of them drawn and the others mirrored.
  function facing(who, u, v) { const t = turned.get(who) || { left: false, back: false }, sx = u - v, sy = u + v; if (Math.abs(sx) > 0.3) t.left = sx < 0; if (Math.abs(sy) > 0.3) t.back = sy < 0; else if (Math.abs(sx) > 0.3) t.back = false; turned.set(who, t); return t; }
  function sprite(sheet, i, t, X, Y, alpha) {
    ctx.save(); ctx.globalAlpha = alpha; if (alpha === 1) { ctx.fillStyle = 'rgba(6,8,18,.5)'; ctx.fillRect(X - 6, Y - 1, 12, 3); ctx.fillRect(X - 4, Y - 2, 8, 5); }
    ctx.translate(X, Y); if (t.left) ctx.scale(-1, 1); ctx.drawImage(sheet, i * CW, t.back ? CH : 0, CW, CH, -14, -31, CW, CH); ctx.restore();
  }
  const foot = (w, ox, oy) => { const [a, b] = P(w.px + 0.5, w.py + 0.5); return [Math.round(a + ox), Math.round(b + oy)]; };
  // Someone on their back, and the name over a teammate's head
  function flat(sheet, w, ox, oy, alpha = 1) { const [X, Y] = foot(w, ox, oy); ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = 'rgba(6,8,18,.45)'; ctx.fillRect(X - 13, Y - 1, 27, 4); ctx.translate(X - 14, Y - 2); ctx.rotate(Math.PI / 2); ctx.drawImage(sheet, 0, 0, CW, CH, -14, -31, CW, CH); ctx.restore(); }
  function mate(o, ox, oy, alpha) {
    const { q, a, i } = o, sheet = clothes(i)[Math.max(3, Math.round(lv(q.f, q.x, q.y)))]; if (a.away) alpha *= 0.4; if (a.m.down) return flat(sheet, q, ox, oy, alpha); const going = q.moving || Math.hypot((a.tx ?? q.px) - q.px, (a.ty ?? q.py) - q.py) > 0.03;
    sprite(sheet, a.m.prone && !going ? 8 : q.job || q.reach > 0 ? 13 : going ? (q.sneak ? 9 + Math.floor(q.walked * 2.6) % 4 : 2 + Math.floor(q.walked * 3.4) % 6) : q.sneak ? 8 : (performance.now() + i * 900) % 3400 < 130 ? 1 : 0, facing('mate' + i, q.dx, q.dy), ...foot(q, ox, oy), alpha);
  }
  function tag(o, ox, oy) { const { q, a } = o, [X, Y] = foot(q, ox, oy), y = Y - (a.m.down ? 12 : 37), t = team.squad ? String(o.i + 1) : a.sheet.name.replace(/^The /, '').slice(0, 16); ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center'; const w = Math.ceil(ctx.measureText(t).width / 2) + 3; ctx.fillStyle = 'rgba(7,10,20,.78)'; ctx.fillRect(X - w, y - 8, w * 2, 11); ctx.fillStyle = a.m.dead ? '#8b8fa0' : a.m.down ? '#ff6a5a' : a.m.ask ? '#ffc24d' : '#cfe3ff'; ctx.fillText(t, X, y); if (q.job) { ctx.fillStyle = '#14131c'; ctx.fillRect(X - 12, y - 14, 24, 4); ctx.fillStyle = '#e9c46a'; ctx.fillRect(X - 11, y - 13, Math.round(22 * q.job.t / q.job.total), 2); } }
  function body(ox, oy, alpha) {
    if (m.down) return flat(agent[5], g, ox, oy, alpha); const t = performance.now(), i = m.prone && !g.moving ? 8 : g.job || g.reach > 0 ? 13 : g.moving ? (g.sneak ? 9 + Math.floor(g.walked * 2.6) % 4 : 2 + Math.floor(g.walked * 3.4) % 6) : g.sneak ? 8 : t % 3400 < 130 ? 1 : 0;
    sprite(agent[Math.max(3, Math.round(lv(g.f, g.x, g.y)))], i, facing('me', g.dx, g.dy), ...foot(g, ox, oy), alpha);
  }
  const visible = w => w.f === g.f && ((g.team || g.see)[g.f][g.id(w.x, w.y)] > 0 || m.reveal > 0 || (m.radio && !w.out));
  function guard(w, ox, oy) {
    if (w.grip) { const [X, Y] = foot(w, ox, oy); sprite(guards[Math.max(4, Math.round(lv(w.f, w.x, w.y)))], 8, facing(w, 1, 0), X + 6, Y + 2, 1); return; }
    if (w.out === 'gave up') { const [X, Y] = foot(w, ox, oy); sprite(guards[5], 8, facing(w, 1, 0), X, Y, 1); return; }
    if (w.out || w.trip > 0) { const [X, Y] = foot(w, ox, oy); ctx.save(); ctx.fillStyle = 'rgba(6,8,18,.45)'; ctx.fillRect(X - 13, Y - 1, 27, 4); ctx.translate(X - 14, Y - 2); ctx.rotate(Math.PI / 2); ctx.drawImage(guards[Math.max(3, Math.round(lv(w.f, w.x, w.y)))], 0, 0, CW, CH, -14, -31, CW, CH); ctx.restore(); return; }
    if (m.fight && w.aware && !w.moving) { w.gun = Math.max(0, w.gun || 0); sprite(guards[Math.max(4, Math.round(lv(w.f, w.x, w.y)))], 13, facing(w, Math.cos(w.ang), Math.sin(w.ang)), ...foot(w, ox, oy), 1); return; }
    sprite(guards[Math.max(4, Math.round(lv(w.f, w.x, w.y)))], w.moving ? 2 + Math.floor(w.walked * 3.4) % 6 : performance.now() % 2900 < 120 ? 1 : 0, facing(w, Math.cos(w.ang), Math.sin(w.ang)), ...foot(w, ox, oy), 1); }
  // The squares a watcher can see, tinted. You only get to see them while you can see the watcher.
  function cone(w, ox, oy) {
    if (m.fight && w.aware) return;
    const c = w.mode === 'hunt' ? 'rgba(235,40,30,.5)' : w.held === 'passed' ? 'rgba(110,200,140,.3)' : w.mode === 'check' || w.held === 'failed' ? 'rgba(240,150,40,.42)' : w.kind === 'camera' ? 'rgba(90,190,220,.36)' : 'rgba(214,70,52,.36)'; ctx.fillStyle = c;
    for (const i of w.cells) { const x = i % W, y = (i - x) / W, [a, b] = P(x, y), X = a + ox, Y = b + oy; for (let r = 0; r < 12; r++) { const q = r < 6 ? 2 * r + 1 : 2 * (11 - r) + 1; ctx.fillRect(X - q, Y + r, q * 2, 1); } }
  }
  const MARK = { '?': ['.##.', '#..#', '...#', '..#.', '....', '..#.'], '!': ['.##.', '.##.', '.##.', '.##.', '....', '.##.'] };
  function mark(w, ox, oy) { const k = w.out || w.fooled > 0 ? '' : w.mode === 'hunt' || w.aware ? '!' : w.mode === 'check' ? '?' : ''; if (!k) return; const [X, Y] = foot(w, ox, oy), y0 = Y - 42; ctx.fillStyle = '#14131c'; ctx.fillRect(X - 5, y0 - 2, 10, 10); ctx.fillStyle = k === '!' ? '#ff5a48' : '#ffc24d'; MARK[k].forEach((r, j) => [...r].forEach((q, i) => q === '#' && ctx.fillRect(X - 2 + i, y0 + j, 1, 1))); }
  function lens(w, ox, oy) { const [a, b] = P(w.x + 0.1, w.y + 0.5), X = Math.round(a + ox), Y = Math.round(b + oy) - 19; ctx.fillStyle = '#14131c'; ctx.fillRect(X - 1, Y - 3, 9, 7); ctx.fillStyle = '#9aa7b0'; ctx.fillRect(X, Y - 2, 6, 5); ctx.fillStyle = '#4b5862'; ctx.fillRect(X + 5, Y - 1, 2, 3); ctx.fillStyle = m.off.camera ? '#2a2c34' : performance.now() % 1000 < 600 ? '#ff4a3c' : '#5a1f1c'; ctx.fillRect(X + 1, Y - 1, 1, 1); }
  const drops = Array.from({ length: 170 }, () => ({ t: Math.random(), x: 0, y: 0 }));
  function rain(dt, ox, oy) {
    for (const d of drops) {
      d.t += dt * 2.6; if (d.t >= 1.25 || d.far) { const X = Math.random() * api.w - ox, Y = Math.random() * (api.h + 30) - oy, u = X / TW, v = Y / TH; d.x = (u + v) / 2; d.y = (v - u) / 2; d.t = d.far ? Math.random() : 0; d.far = false; }
      const cx = Math.floor(d.x), cy = Math.floor(d.y), [a, b] = P(d.x, d.y), X = Math.round(a + ox), Y = Math.round(b + oy); if (X < -9 || X > api.w + 9 || Y < -40 || Y > api.h + 50) { d.far = true; continue; } if (g.inside(cx, cy)) continue;
      const n = lv(0, cx, cy); ctx.fillStyle = n > 5 ? '#a9c0cf' : n > 2 ? '#6a8199' : '#34435c'; if (d.t < 1) { const z = Math.round((1 - d.t) * 46); ctx.fillRect(X + (z >> 3), Y - z, 1, 5); } else { ctx.fillRect(X - 2, Y, 1, 1); ctx.fillRect(X + 2, Y, 1, 1); }
    }
  }
  function lamps(f, ox, oy) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const l of map.floors[f].lights) { const lit = !g.dark.has(f + ':' + map.floors[f].lights.indexOf(l)); if (!lit) { if (g.known[f][g.id(l.x, l.y)]) { const [a, b] = bulb(l); ctx.fillStyle = '#5b5f70'; ctx.fillRect(a + ox - 1, b + oy - 1, 3, 2); } continue; } if (lv(f, l.x, l.y) < 5) continue; const [a, b] = P(l.x + 0.5, l.y + 0.5), X = Math.round(a + ox), Y = Math.round(b + oy) - (l.z || 1.5) * 9; ctx.fillStyle = 'rgba(255,190,90,.07)'; for (const r of [15, 9, 4]) for (let y = -r; y <= r; y++) { const q = Math.round(Math.sqrt(r * r - y * y)); ctx.fillRect(X - q, Y + y, q * 2, 1); } ctx.fillStyle = '#ffe6ae'; ctx.fillRect(X - 1, Y - 1, 3, 2); }
    ctx.restore();
  }

  api.dress = k => { outfit = k; agent = clothes(team.me); }; api.face = i => clothes(i)[7]; api.outfit = () => OUTFITS[(outfit + team.me) % OUTFITS.length].n;
  api.sheet = () => agent[7]; api.guards = () => guards[7];
  api.size = () => { const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1, across = r.width < 600 ? 260 : 460, s = Math.max(1, Math.round(r.width * dpr / across)); canvas.width = api.w = Math.ceil(r.width * dpr / s); canvas.height = api.h = Math.ceil(r.height * dpr / s); api.s = s / dpr; ctx.imageSmoothingEnabled = false; };
  api.square = (X, Y) => { const u = (X / api.s - cam.ox) / TW, v = (Y / api.s - cam.oy) / TH; return [Math.floor((u + v) / 2), Math.floor((v - u) / 2)]; };
  const solid = (() => { const c = cv(art.house.width, art.house.height), q = c.getContext('2d', { willReadFrequently: true }); q.drawImage(art.house, 0, 0); return q.getImageData(0, 0, c.width, c.height).data; })();
  const hits = (o, sx, sy) => { const v = look(o), q = art.pos[v.s], [a, b] = P(...v.at), x = Math.floor(sx - Math.round(a) + q[4]), y = Math.floor(sy - Math.round(b) + q[5]); return x >= 0 && y >= 0 && x < q[2] && y < q[3] && solid[((q[1] + y) * art.house.width + q[0] + x) * 4 + 3] > 0; };
  const bulb = l => { const [a, b] = P(l.x + 0.5, l.y + 0.5); return [Math.round(a), Math.round(b) - (l.z || 1.5) * 9]; };
  api.pick = (X, Y) => { // whatever is drawn under the pointer: a lamp, the camera, furniture, a window, a door, the garden wall, else a square of floor
    const sx = X / api.s - cam.ox, sy = Y / api.s - cam.oy, f = g.f, seen = (x, y) => g.known[f][g.id(x, y)];
    for (const w of m.watch) { if (w.kind !== 'guard' || w.stowed || !(visible(w) || w === m.load)) continue; const [a, b] = P(w.px + 0.5, w.py + 0.5); if (w.out ? Math.abs(a - sx) < 14 && Math.abs(b - 3 - sy) < 8 : Math.abs(a - sx) < 7 && sy > b - 29 && sy < b + 2) return { guard: w }; }
    for (const o of others()) { if (!(o.a.m.down || o.a.m.wounds.length || team.agents[team.me].sheet.cls === 'Handler')) continue; const [a, b] = P(o.px + 0.5, o.py + 0.5); if (o.a.m.down ? Math.abs(a - sx) < 14 && Math.abs(b - 3 - sy) < 8 : Math.abs(a - sx) < 7 && sy > b - 29 && sy < b + 2) return { mate: o.i }; }
    const i = map.floors[f].lights.findIndex(l => { const [a, b] = bulb(l); return seen(l.x, l.y) && Math.hypot(a - sx, b - sy) < 5; }); if (i >= 0) return { lamp: i };
    const w = m.watch.find(w => w.kind === 'camera' && w.f === f && seen(w.x, w.y)); if (w && !m.off.camera) { const [a, b] = P(w.x + 0.1, w.y + 0.5); if (Math.hypot(a + 3 - sx, b - 19 - sy) < 7) return { camera: true }; }
    for (let k = sets[f].length - 1; k >= 0; k--) { const o = sets[f][k]; if (!(o.thing || o.door || o.win || o.wall) || !hits(o, sx, sy)) continue; if (o.thing) { if (level(o, f)) return { thing: m.things.find(t => t.id === o.id) }; } else if (o.door) return { door: g.doors.find(d => d.id === o.door) }; else if (o.win) return { win: o.win }; else return { wall: o.wall, at0: o.at }; }
    return { at: api.square(X, Y) };
  };
  // Where to point at something, in screen pixels of the game
  const tip = h => { if (h.mate !== undefined) { const q = team.agents[h.mate].g, [a, b] = P(q.px + 0.5, q.py + 0.5); return [a, b - 26]; } if (h.guard) { const [a, b] = P(h.guard.px + 0.5, h.guard.py + 0.5); return [a, b - (h.guard.out ? 16 : 50)]; } if (h.lamp !== undefined) { const [a, b] = bulb(map.floors[g.f].lights[h.lamp]); return [a, b - 9]; } if (h.camera) { const w = m.watch.find(w => w.kind === 'camera'), [a, b] = P(w.x + 0.1, w.y + 0.5); return [a + 3, b - 31]; } if (h.thing) { const o = sets[g.f].find(o => o.id === h.thing.id), q = art.pos[o.s], [a, b] = P(h.thing.cx, h.thing.cy); return [a, b - q[5] - 9]; } const p = h.win ? h.win.p : h.door ? [h.door.a, h.door.b, h.door.c, h.door.d] : null; if (p) { const [a, b] = P((p[0] + p[2]) / 2, (p[1] + p[3]) / 2); return [a, b - (h.door ? 27 : sets[g.f].find(o => o.win === h.win)?.low ? 16 : 37)]; } if (h.wall) { const [a, b] = P(...h.at0); return [a, b - 14]; } return null; };
  const arrow = (h, ox, oy, c) => { const t = tip(h); if (!t) return; const X = Math.round(t[0] + ox), Y = Math.round(t[1] + oy); ctx.fillStyle = '#14131c'; for (let i = 0; i < 5; i++) ctx.fillRect(X - 5 + i, Y - 1 + i, 11 - 2 * i, 2); ctx.fillStyle = c; for (let i = 0; i < 4; i++) ctx.fillRect(X - 3 + i, Y + i, 7 - 2 * i, 1); };
  api.all = () => { const f = g.f, k = g.known[f], on = (x, y) => k[g.id(x, y)]; return [...m.things.filter(t => t.f === f && (t.spots.some(q => on(...q)) || on(Math.floor(t.cx), Math.floor(t.cy)))).map(thing => ({ thing })), ...g.doors.filter(d => d.f === f && (on(d.a, d.b) || on(d.flat ? d.a : d.a - 1, d.flat ? d.b - 1 : d.b))).map(door => ({ door })), ...map.floors[f].walls.filter(w => w.t === 'window' && (on(w.p[0], w.p[1]) || on(w.p[1] === w.p[3] ? w.p[0] : w.p[0] - 1, w.p[1] === w.p[3] ? w.p[1] - 1 : w.p[1]))).map(win => ({ win })), ...map.floors[f].lights.map((l, i) => ({ l, i })).filter(q => on(q.l.x, q.l.y)).map(q => ({ lamp: q.i })), ...(f === 0 && !m.off.camera && on(19, 12) ? [{ camera: true }] : [])]; };
  api.hover = h => { hover = h; };
  api.no = at => { bad = at; refuse = 0.35; };
  api.where = (x, y) => { const [a, b] = P(x + 0.5, y + 0.5); return [(a + cam.ox) * api.s, (b + cam.oy) * api.s]; };
  api.frame = dt => {
    const quick = still.matches;
    map.floors.forEach((_, k) => { const v = now[k], see = (g.team || g.see)[k], known = g.known[k], by = quick ? 9 : dt * 22; for (let i = 0; i < v.length; i++) { const to = see[i] === 2 ? 7 : see[i] ? 4 : known[i] ? 2 : 0; v[i] = v[i] < to ? Math.min(to, v[i] + by) : Math.max(to, v[i] - by * 0.6); } });
    const [a, b] = P(g.px + 0.5, g.py + 0.5), cx = api.w / 2 - a, cy = api.h / 2 - b + 12; if (!cam || g.flipped) { cam = { x: cx, y: cy }; if (g.flipped) { fade = 1; g.flipped = 0; } } const k = quick ? 1 : 1 - Math.exp(-dt * 6); cam.x += (cx - cam.x) * k; cam.y += (cy - cam.y) * k; cam.ox = Math.round(cam.x); cam.oy = Math.round(cam.y);
    const { ox, oy } = cam; ctx.fillStyle = '#070a14'; ctx.fillRect(0, 0, api.w, api.h);
    if (g.f === 0) ground(0, ox, oy, () => true);
    else { ground(0, ox, oy + UP, (x, y) => !g.inside(x, y)); garden.filter(o => o.x1 + o.y1 < 25).forEach(o => piece(o, 0, ox, oy + UP)); front.forEach(o => piece(o, 0, ox, oy + UP)); garden.filter(o => o.x1 + o.y1 >= 25).forEach(o => piece(o, 0, ox, oy + UP)); ground(1, ox, oy, (x, y) => g.inside(x, y) && !g.stairs.has(g.id(x, y))); const [x, y] = map.floors[0].stairs[0], [p, q] = P(x, y); put('well', p + ox, q + oy, Math.round(Math.max(lv(1, x, y), lv(1, x, y + 1)))); }
    const end = g.goal(); if (end && g.path.length) diamond(end[0], end[1], ox, oy, '#e9c46a'); if (refuse > 0) { refuse -= dt; diamond(bad[0], bad[1], ox, oy, '#d6453d'); }
    if (hover?.at) diamond(hover.at[0], hover.at[1], ox, oy, 'rgba(240,232,205,.75)');
    if (m.fight && m.myTurn()) { const near = m.reachable(); if (near) { ctx.fillStyle = 'rgba(120,180,235,.2)'; for (const i of near.keys()) { const x = i % W, y = (i - x) / W, [a, b] = P(x, y), X = a + ox, Y = b + oy; for (let r = 1; r < 11; r++) { const q = r < 6 ? 2 * r - 1 : 2 * (11 - r) - 1; ctx.fillRect(X - q, Y + r, q * 2, 1); } } } }
    for (const t of m.traps) if (t.f === g.f) diamond(t.x, t.y, ox, oy, '#b07ad0');
    const shown = m.watch.filter(w => !w.stowed && (w.kind === 'camera' ? w.f === g.f && (g.team || g.see)[w.f][g.id(w.x, w.y)] : visible(w) || w === m.load)); shown.forEach(w => cone(w, ox, oy));
    if (g.f && !g.inside(g.x, g.y)) { const [X, Y] = foot(g, ox, oy); ctx.fillStyle = '#8f7c5e'; ctx.fillRect(X - 9, Y + 1, 18, 2); ctx.fillStyle = '#3a3140'; ctx.fillRect(X - 9, Y + 3, 18, 1); } // the ledge
    const mates = others(); let rest = sets[g.f]; const r = 0.3, e = 1e-6, cast = [{ px: g.px, py: g.py, me: true }, ...mates.filter(o => !o.q.hid).map(o => ({ px: o.px, py: o.py, mate: o })), ...shown.filter(w => w.kind === 'guard')].sort((a, b) => a.px + a.py - b.px - b.py);
    for (const w of cast) { // furniture and walls behind each body, then the body
      const X = w.px + 0.5, Y = w.py + 0.5, later = []; for (const o of rest) { const behind = o.x2 <= X - r + e || o.y2 <= Y - r + e, ahead = X + r <= o.x1 + e || Y + r <= o.y1 + e; if (ahead === behind ? (o.x1 + o.x2 + o.y1 + o.y2) / 2 > X + Y : ahead) later.push(o); else piece(o, g.f, ox, oy); }
      if (w.me) { if (!g.hid) body(ox, oy, 1); } else if (w.mate) mate(w.mate, ox, oy, 1); else guard(w, ox, oy); rest = later;
    }
    rest.forEach(o => piece(o, g.f, ox, oy)); mates.forEach(o => mate(o, ox, oy, o.q.hid ? 0.4 : 0.22)); body(ox, oy, g.hid ? 0.4 : 0.22); if (g.hid) { const [X, Y] = foot(g, ox, oy); ctx.fillStyle = '#14131c'; ctx.fillRect(X - 7, Y - 42, 14, 8); ctx.fillStyle = g.hid.seen ? '#ff5a48' : '#9fe0a8'; ctx.fillRect(X - 5, Y - 39, 4, 2); ctx.fillRect(X + 1, Y - 39, 4, 2); } shown.forEach(w => (w.kind === 'camera' ? lens(w, ox, oy) : mark(w, ox, oy)));
    mates.forEach(o => tag(o, ox, oy)); if (team.squad && !g.hid && !g.job) { const [X, Y] = foot(g, ox, oy), y = Y - (m.down ? 20 : 45); ctx.fillStyle = '#14131c'; for (let i = 0; i < 6; i++) ctx.fillRect(X - 6 + i, y + i, 13 - 2 * i, 2); ctx.fillStyle = '#ffd97a'; for (let i = 0; i < 5; i++) ctx.fillRect(X - 4 + i, y + 1 + i, 9 - 2 * i, 1); } if (g.job) { const [X, Y] = foot(g, ox, oy); ctx.fillStyle = '#14131c'; ctx.fillRect(X - 12, Y - 40, 24, 5); ctx.fillStyle = '#e9c46a'; ctx.fillRect(X - 11, Y - 39, Math.round(22 * g.job.t / g.job.total), 3); }
    if (api.show) api.all().forEach(h => arrow(h, ox, oy, h.thing ? '#e9c46a' : h.win ? '#8fd0ea' : h.door ? '#e0a06a' : '#fff2c4'));
    else if (!m.bug) { const t = m.things.find(t => t.safe); if (g.f === 1 && t.spots.some(q => g.known[1][g.id(...q)])) arrow({ thing: t }, ox, oy, '#e9c46a'); }
    if (hover && !hover.at) arrow(hover, ox, oy, '#ffffff');
    m.fx = m.fx.filter(q => (q.t -= dt) > 0); for (const q of m.fx) {
      if (q.k === 'ping') { // stays on screen: at the edge if the spot is out of view
        const same = q.f === g.f, [a, b] = P(q.x + 0.5, q.y + 0.5), X = Math.round(Math.max(26, Math.min(api.w - 26, a + ox))), Y = Math.round(Math.max(40, Math.min(api.h - 50, b + oy + (same ? 0 : q.f > g.f ? -UP : UP)))), up = Math.round(Math.abs(Math.sin(q.t * 4)) * 4); if (same) diamond(q.x, q.y, ox, oy, '#7fd4ff');
        ctx.fillStyle = '#14131c'; for (let i = 0; i < 6; i++) ctx.fillRect(X - 6 + i, Y - 14 - up + i, 13 - 2 * i, 2); ctx.fillStyle = '#7fd4ff'; for (let i = 0; i < 5; i++) ctx.fillRect(X - 4 + i, Y - 13 - up + i, 9 - 2 * i, 1); const t = q.s.replace(/^The /, '').slice(0, 16) + (same ? '' : q.f ? ', upstairs' : ', downstairs'); ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center'; const w = Math.ceil(ctx.measureText(t).width / 2) + 3; ctx.fillStyle = 'rgba(7,10,20,.8)'; ctx.fillRect(X - w, Y - 27 - up, w * 2, 11); ctx.fillStyle = '#7fd4ff'; ctx.fillText(t, X, Y - 19 - up); continue;
      }
      if (q.f !== g.f) continue;
      if (q.k === 'shot') { const [a, b] = P(q.a.x + 0.5, q.a.y + 0.5), [c, d] = P(q.b.x + 0.5, q.b.y + 0.5), miss = q.hit ? 0 : 7; ctx.strokeStyle = '#ffeeb0'; ctx.beginPath(); ctx.moveTo(a + ox, b + oy - 17); ctx.lineTo(c + ox + miss, d + oy - 17 - miss); ctx.stroke(); ctx.fillStyle = '#fff6d0'; ctx.fillRect(Math.round(a + ox) - 2, Math.round(b + oy) - 19, 4, 4); }
      else { const [a, b] = P(q.x + 0.5, q.y + 0.5); ctx.font = 'bold 11px monospace'; ctx.textAlign = 'center'; const X = Math.round(a + ox), Y = Math.round(b + oy - 36 - (1.3 - q.t) * 12); ctx.fillStyle = '#14131c'; for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) ctx.fillText(q.s, X + u, Y + v); ctx.fillStyle = q.c; ctx.fillText(q.s, X, Y); } }
    if (m.flash) { m.flash.t -= dt; if (m.flash.t <= 0) m.flash = null; else if (m.flash.f === g.f) { const [a, b] = P(m.flash.x + 0.5, m.flash.y + 0.5), R0 = Math.round((1 - m.flash.t) * 22); ctx.strokeStyle = `rgba(255,236,170,${m.flash.t})`; ctx.beginPath(); ctx.ellipse(a + ox, b + oy, R0 + 1, R0 / 2 + 1, 0, 0, 7); ctx.stroke(); } }
    lamps(g.f, ox, oy); if (!quick) rain(dt, ox, oy + (g.f ? UP : 0));
    if (fade > 0) { fade -= dt * 3; ctx.fillStyle = `rgba(7,10,20,${Math.max(0, Math.ceil(fade * 5) / 5)})`; ctx.fillRect(0, 0, api.w, api.h); }
  };
  api.dress(0); api.size(); return api;
}
