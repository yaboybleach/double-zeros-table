// The building generator. It lays out a building from a seed, so the same seed and settings always give the same building.
// The result is ready for the map screen: walls, doors, windows, cover, floors and lights, plus labels only the Spy Master sees,
// enemy tokens for the guards, and an encounter with a room key and checkpoints. Ideas from watabou's generators: seeds,
// tags that steer the result, rooms first and their purpose second, and loops so there's more than one way through.
// Only the warehouse exists so far; the other types are listed so the menu shows what's coming.

export const TYPES = { warehouse: 'Warehouse', office: 'Office tower', embassy: 'Embassy', villa: 'Villa', club: 'Nightclub', safehouse: 'Safehouse' };
export const READY = ['warehouse'];
export const SIZES = { s: 'Small', m: 'Medium', l: 'Large' };
export const TAGS = { night: 'Night shift', cold: 'Cold storage', front: 'Smuggling front', roof: 'Roof access' };
export const GOALS = { docs: 'Documents in a safe', person: 'A person', cargo: 'A shipment', server: 'A server' };
const NAMES = ['Kessler Freight', 'Orsova Logistics', 'Baltica Cargo', 'Marten & Sohn', 'Danubia Shipping', 'Halvard Storage', 'Nordlicht Haulage', 'Vistula Forwarding', 'Brandt Cold Chain', 'Adler Transport'];
const C = { concrete: '#9a968c', paper: '#e4dcc6', wood: '#8a6a3f', carpet: '#a8554d', white: '#f5f2ea', ink: '#1d1c1a', red: '#a8261f' };

// A small seeded random number generator (mulberry32), started from a hash of the seed text.
function rng(seed) {
  let h = 1779033703 ^ String(seed).length; for (const ch of String(seed)) { h = Math.imul(h ^ ch.charCodeAt(0), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0; const r = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { r, int: (lo, hi) => lo + Math.floor(r() * (hi - lo + 1)), pick: l => l[Math.floor(r() * l.length)], chance: p => r() < p, shuffle: l => { const o = [...l]; for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; } };
}
export const newSeed = () => 'DZ-' + String(Math.floor(10000 + Math.random() * 90000));

// Who guards it, by security level (0 Low to 3 Extreme): [block, variants, where]. "where" is a room's job, or "yard".
const GUARDS = [
  [['Security Guard', [], 'loading'], ['Security Guard', [], 'main'], ['Security Guard', [], 'security']],
  [['Security Guard', [], 'loading'], ['Security Guard', [], 'main'], ['Security Guard', [], 'security'], ['Security Guard', [], 'dispatch'], ['Bodyguard', [], 'goal'], ['Security Guard', ['Lookout'], 'yard']],
  [['Security Guard', [], 'loading'], ['Assaulter', [], 'main'], ['Assaulter', [], 'main'], ['Counter-spy', [], 'security'], ['Security Guard', [], 'dispatch'], ['Bodyguard', ['Veteran'], 'goal'], ['Security Guard', ['Lookout'], 'yard']],
  [['Assaulter', [], 'loading'], ['Assaulter', [], 'main'], ['Machine Gunner', [], 'main'], ['Counter-spy', [], 'security'], ['Assaulter', [], 'dispatch'], ['Special Operator', [], 'goal'], ['Sniper', ['Lookout'], 'yard'], ['Assaulter', [], 'yard']],
];
const RESPONSE = [[], [['Assaulter', 2]], [['Assaulter', 3], ['Breacher', 1]], [['Special Operator', 2], ['Breacher', 1], ['Assaulter', 2]]];
const CAMERAS = [1, 3, 4, 5];

export function makeBuilding(o = {}) {
  const opt = { type: 'warehouse', size: 'm', security: 1, tags: [], goal: 'docs', seed: 'DZ-00000', ...o }, R = rng(`${opt.seed}|${opt.size}`), G = rng(`${opt.seed}|${opt.size}|guards|${opt.security}|${opt.gs || 0}`), tags = new Set(opt.tags), sec = Math.max(0, Math.min(3, opt.security | 0));
  const [bw, bh] = { s: [40, 26], m: [56, 36], l: [72, 46] }[opt.size] || [56, 36], W = bw + 2 * R.int(-2, 2), H = bh + 2 * R.int(-2, 1), OX = 2, OY = 2, YARD = 8, w = W + 4, h = H + YARD + 4;
  const flip = R.chance(0.5), X = (x, len = 0) => (flip ? W - x - len : x); // mirror left to right half the time

  // 1. Rooms first: a main floor, a loading bay and back rooms along the south, and an office wing down one side.
  const ew = Math.round(W * (0.26 + R.r() * 0.08)), mw = W - ew, mh = Math.round(H * (0.55 + R.r() * 0.1)), lb = Math.round(mw * (0.45 + R.r() * 0.15)), rooms = [];
  const room = (job, name, x, y, rw, rh) => rooms.push({ job, name, x: OX + X(x, rw), y: OY + y, w: rw, h: rh });
  room('main', 'Main floor', 0, 0, mw, mh); room('loading', 'Loading bay', 0, mh, lb, H - mh);
  const back = mw - lb; if (back >= 16) { const s = Math.round(back * (0.4 + R.r() * 0.2)); room('lockers', 'Lockers', lb, mh, s, H - mh); room('workshop', 'Workshop', lb + s, mh, back - s, H - mh); } else room('lockers', 'Lockers', lb, mh, back, H - mh);
  const wingJobs = ['security', 'dispatch', 'goal', ...(tags.has('cold') ? ['cold'] : []), ...R.shuffle(['break', 'restrooms', 'server']).slice(0, opt.size === 'l' ? 2 : opt.size === 'm' ? 1 : 0)], n = wingJobs.length, cuts = [0];
  for (let i = 1; i < n; i++) cuts.push(Math.round((H * i) / n + R.int(-2, 2))); cuts.push(H);
  const order = R.shuffle(wingJobs.filter(j => j !== 'goal')), gi = R.chance(0.5) ? n - 1 : R.int(Math.floor(n / 2), n - 1); order.splice(gi, 0, 'goal'); // the objective sits deeper in the wing
  const WING = { security: 'Security', dispatch: 'Dispatch', goal: { docs: 'Manifest office', person: 'Holding room', cargo: 'Bonded store', server: 'Server room' }[opt.goal] || 'Manifest office', cold: 'Cold store', break: 'Break room', restrooms: 'Restrooms', server: 'Records room' };
  order.forEach((j, i) => room(j, WING[j], mw, cuts[i], ew, cuts[i + 1] - cuts[i]));
  rooms.forEach((q, i) => { q.n = i + 1; });
  const job = j => rooms.find(q => q.job === j);

  // 2. Walls: every room's edge, on the grid lines. Openings are cut out of them afterwards.
  const E = new Set(), ek = (t, x, y) => `${t},${x},${y}`;
  for (const q of rooms) { for (let x = q.x; x < q.x + q.w; x++) { E.add(ek('h', x, q.y)); E.add(ek('h', x, q.y + q.h)); } for (let y = q.y; y < q.y + q.h; y++) { E.add(ek('v', q.x, y)); E.add(ek('v', q.x + q.w, y)); } }
  const openings = [], uid = (() => { let i = 0; return () => `g${(++i).toString(36)}${R.int(100, 999)}`; })();
  const cut = (t, x, y, len, kind, extra = {}) => { for (let i = 0; i < len; i++) E.delete(t === 'h' ? ek('h', x + i, y) : ek('v', x, y + i)); if (kind) openings.push({ t: kind, id: uid(), p: t === 'h' ? [x, y, x + len, y] : [x, y, x, y + len], ...extra }); };
  // Where two rooms share a wall, and how long that stretch is.
  const shared = (a, b) => {
    if (a.x + a.w === b.x || b.x + b.w === a.x) { const x = a.x + a.w === b.x ? b.x : a.x, y0 = Math.max(a.y, b.y), y1 = Math.min(a.y + a.h, b.y + b.h); return y1 - y0 >= 3 ? { t: 'v', x, y0, y1 } : null; }
    if (a.y + a.h === b.y || b.y + b.h === a.y) { const y = a.y + a.h === b.y ? b.y : a.y, x0 = Math.max(a.x, b.x), x1 = Math.min(a.x + a.w, b.x + b.w); return x1 - x0 >= 3 ? { t: 'h', y, x0, x1 } : null; }
    return null;
  };
  const door = (s, len = 1) => { const lo = (s.t === 'v' ? s.y0 : s.x0) + 1, hi = (s.t === 'v' ? s.y1 : s.x1) - 1 - len, at = R.int(lo, Math.max(lo, hi)); s.t === 'v' ? cut('v', s.x, at, len, 'door') : cut('h', at, s.y, len, 'door'); };
  // The main floor opens straight onto the loading bay.
  const mainBay = shared(job('main'), job('loading')), wide = Math.min(12, mainBay.x1 - mainBay.x0 - 4), wx = R.int(mainBay.x0 + 2, mainBay.x1 - 2 - wide); cut('h', wx, mainBay.y, wide);
  // Doors: a spanning tree from the main floor so every room can be reached, then a few extra doors so there are loops.
  const links = []; for (let i = 0; i < rooms.length; i++) for (let j = i + 1; j < rooms.length; j++) { const s = shared(rooms[i], rooms[j]); if (s && !(rooms[i].job === 'main' && rooms[j].job === 'loading')) links.push([rooms[i], rooms[j], s]); }
  const reach = new Set(['main', 'loading']), adj = new Map(rooms.map(q => [q.job, new Set()])), link = (a, b) => { adj.get(a.job).add(b.job); adj.get(b.job).add(a.job); }; link(job('main'), job('loading'));
  for (let grew = true; grew;) { grew = false; for (const [a, b, s] of R.shuffle(links)) { if (reach.has(a.job) !== reach.has(b.job)) { door(s, a.job === 'main' || b.job === 'main' ? 2 : 1); link(a, b); reach.add(a.job); reach.add(b.job); s.used = true; grew = true; } } }
  for (const [a, b, s] of links) if (!s.used && a.job !== 'goal' && b.job !== 'goal' && R.chance(0.3)) { door(s); link(a, b); s.used = true; }
  // Ways in from outside: roll-up doors on the loading bay, a staff door, a fire exit off the main floor.
  const ext = []; const L = job('loading'), K = job('lockers'), M = job('main'), yb = OY + H;
  const ups = opt.size === 's' ? 2 : 3, span = Math.floor((L.w - 2) / ups); for (let i = 0; i < ups; i++) { const x = L.x + 1 + i * span + Math.floor((span - 3) / 2); cut('h', x, yb, 3, 'door'); ext.push(['Roll-up door', x + 1.5, yb + 1.2]); }
  const sx = R.int(K.x + 1, K.x + K.w - 3); cut('h', sx, yb, 1, 'door'); ext.push(['Staff door', sx + 0.5, yb + 1.2]);
  const fx = R.int(M.x + 3, M.x + M.w - 4); cut('h', fx, OY, 1, 'door'); ext.push(['Fire exit', fx + 0.5, OY + 1.2]);
  // Windows on the office wing's outside wall, and none where the objective or the cold store is.
  const outX = flip ? OX : OX + W; for (const q of rooms.filter(q => q.x <= outX && q.x + q.w >= outX && q.h >= 5 && !['goal', 'cold', 'server', 'restrooms'].includes(q.job))) cut('v', outX, R.int(q.y + 1, q.y + q.h - 3), 2, 'window');
  const walls = merge(E);

  // 3. Furniture as cover, kept a square clear of every doorway so nobody is walled in.
  const used = new Set(), key = (x, y) => `${x},${y}`;
  for (const d of openings) { const [a, b, c, e] = d.p; for (let x = Math.min(a, c) - 1; x <= Math.max(a, c); x++) for (let y = Math.min(b, e) - 1; y <= Math.max(b, e); y++) { used.add(key(x, y)); used.add(key(x, y - 1)); used.add(key(x - 1, y)); } }
  for (let x = wx - 1; x <= wx + wide; x++) for (let y = mainBay.y - 2; y <= mainBay.y + 1; y++) used.add(key(x, y));
  const cover = [], free = (x, y, cw, ch) => { for (let i = x; i < x + cw; i++) for (let j = y; j < y + ch; j++) if (used.has(key(i, j))) return false; return true; };
  const put = (t, x, y, cw, ch) => { if (!free(x, y, cw, ch)) return false; for (let i = x - (t === 'low' ? 0 : 1); i < x + cw + (t === 'low' ? 0 : 1); i++) for (let j = y; j < y + ch; j++) used.add(key(i, j)); for (let i = x; i < x + cw; i++) for (let j = y - 1; j <= y + ch; j++) used.add(key(i, j)); cover.push({ t, id: uid(), p: [x, y, x + cw, y + ch] }); return true; };
  const scatter = (q, t, cw, ch, count, pad = 1) => { let n2 = 0; for (let k = 0; k < count * 12 && n2 < count; k++) { const x = R.int(q.x + pad, q.x + q.w - pad - cw), y = R.int(q.y + pad, q.y + q.h - pad - ch); if (put(t, x, y, cw, ch)) n2++; } };
  { const aisle = R.int(Math.floor(M.w * 0.35), Math.floor(M.w * 0.6)); for (let y = M.y + 3; y + 1 <= M.y + M.h - 3; y += 4) { put('box', M.x + 2, y, aisle - 3, 1); put('box', M.x + aisle + 2, y, M.w - aisle - 4, 1); } } // racks in rows, with a cross aisle
  scatter(L, 'mid', 2, 2, opt.size === 's' ? 2 : 4, 2); if (tags.has('front')) scatter(L, 'box', 2, 2, 2, 2);
  for (const q of rooms) {
    if (q.job === 'security') { scatter(q, 'low', 3, 1, 1); } else if (q.job === 'dispatch' || q.job === 'break') scatter(q, 'low', 2, 1, 2); else if (q.job === 'goal') scatter(q, 'low', 2, 1, 1);
    else if (q.job === 'cold') { for (let x = q.x + 1; x + 2 <= q.x + q.w - 1; x += 4) put('box', x, q.y + 1, 2, 1); } else if (q.job === 'lockers') { for (let x = q.x + 1; x + 1 <= q.x + q.w - 1; x += 1) put('box', x, q.y + 1, 1, 1); }
    else if (q.job === 'server') { for (let x = q.x + 2; x + 1 <= q.x + q.w - 2; x += 3) put('box', x, q.y + Math.floor(q.h / 2), 1, 1); } else if (q.job === 'workshop') scatter(q, 'low', 2, 1, 2);
  }
  const goal = job('goal'), safe = [goal.x + (R.chance(0.5) ? 1 : goal.w - 2), goal.y + (R.chance(0.5) ? 1 : goal.h - 2)]; if (opt.goal === 'docs' || opt.goal === 'cargo') put('box', safe[0], safe[1], 1, 1);

  // 4. Floors and lights. Night shift makes the building dark, so the lights matter.
  const fill = { main: C.concrete, loading: C.concrete, workshop: C.concrete, cold: C.white, lockers: C.white, restrooms: C.white }; // offices get a floor at random, so the objective's carpet doesn't give it away
  const shapes = [{ k: 'rect', c: C.concrete, fill: true, lw: 0.12, p: [1, OY + H, w - 1, h - 2] }, ...rooms.map(q => ({ k: 'rect', c: fill[q.job] || R.pick([C.wood, C.paper, C.carpet]), fill: true, lw: 0.12, p: [q.x, q.y, q.x + q.w, q.y + q.h] }))];
  const lights = [];
  for (const q of rooms) { const nx = Math.max(1, Math.round(q.w / 9)), ny = Math.max(1, Math.round(q.h / 8)); for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) lights.push({ k: 'ceiling', x: Math.floor(q.x + ((i + 0.5) * q.w) / nx) - 1, y: Math.floor(q.y + ((j + 0.5) * q.h) / ny), z: 3, r: 4, d: 6, a: 0 }); }
  for (const x of [OX + 1, OX + W - 2]) lights.push({ k: 'flood', x, y: yb, z: 2, r: 8, d: 14, a: 90, w: 100 });

  // 5. The yard: a chain-link fence you can see through, with a gate.
  const F = h - 2, gx = R.int(Math.floor(w / 2) - 6, Math.floor(w / 2) + 3);
  const fence = [{ t: 'window', id: uid(), p: [1, yb, 1, F] }, { t: 'window', id: uid(), p: [w - 1, yb, w - 1, F] }, { t: 'window', id: uid(), p: [1, F, gx, F] }, { t: 'window', id: uid(), p: [gx + 3, F, w - 1, F] }, { t: 'door', id: uid(), p: [gx, F, gx + 3, F] }];
  ext.push(['Yard gate', gx + 1.5, F + 0.9]);

  // 6. Guards, placed on free squares in the rooms they watch.
  const spot = (q, tries = 60) => { for (let k = 0; k < tries; k++) { const x = G.int(q.x + 1, q.x + q.w - 2), y = G.int(q.y + 1, q.y + q.h - 2); if (!used.has(key(x, y)) && !taken.has(key(x, y))) { taken.add(key(x, y)); return [x, y]; } } return null; };
  const taken = new Set(), yardBox = { x: 2, y: yb + 2, w: w - 4, h: F - yb - 3 }, foes = [];
  for (const [block, v, where] of GUARDS[sec]) { const q = where === 'yard' ? yardBox : job(where) || M, at = spot(q); if (at) foes.push({ block, v, x: at[0], y: at[1], room: where }); }
  const cams = R.shuffle([M, L, job('dispatch'), job('goal'), job('security'), K].filter(Boolean)).slice(0, CAMERAS[sec]).map(q => ({ room: q.job, x: q.x + 0.7, y: q.y + 0.7 }));

  // 7. Labels only the Spy Master sees: room names, ways in, cameras, the skylight and the checkpoints.
  const label = (txt, x, y, s = 0.75, c = C.ink) => ({ k: 'text', txt, p: [Math.round(x * 10) / 10, Math.round(y * 10) / 10], s, c, note: true });
  const notes = [...rooms.map(q => label(`${q.n} ${q.name}`, q.x + q.w / 2, q.y + Math.min(2, q.h / 2), q.w > 10 ? 0.9 : 0.7)), ...ext.map(([t, x, y]) => label(t, x, y, 0.6)), ...cams.map(q => label('CAM', q.x + 0.6, q.y + 0.3, 0.5, '#23305e'))];
  if (tags.has('roof')) { const sk = [M.x + Math.floor(M.w / 2) - 2, M.y + Math.floor(M.h / 2) - 2]; notes.push(label('Skylight (from the roof)', sk[0] + 2, sk[1] - 0.6, 0.6, '#23305e')); notes.push({ k: 'rect', c: '#23305e', fill: false, lw: 0.1, note: true, p: [sk[0], sk[1], sk[0] + 4, sk[1] + 4] }); }

  // 8. The room key and checkpoints, with DCs that rise with security.
  const d = n2 => Math.min(30, n2 + [-2, 0, 2, 4][sec]), spare = R.pick(rooms.filter(q => !['goal', 'main', 'loading'].includes(q.job))), name = `${R.pick(NAMES)}, Depot ${R.int(2, 19)}`;
  const guardsIn = j => foes.filter(f => f.room === j).map(f => (f.v.length ? `${f.v.join(' ')} ` : '') + f.block), camIn = j => (cams.some(c => c.room === j) ? 'camera' : '');
  const WHAT = { main: `Rows of racking, 12 ft high.${tags.has('roof') ? ' A skylight over the middle aisle.' : ''}`, loading: `${ups} roll-up doors and pallets of freight.${tags.has('front') ? ' Some crates hold more than their labels say.' : ''}`, lockers: 'Staff lockers. One holds a night-shift uniform and a valid key card.', workshop: 'Tools, a forklift on charge, a welding rig.', security: 'Camera monitors, the alarm panel, and a log of guard rounds every 20 minutes.', dispatch: 'Desks, a radio base station, tonight\'s schedule pinned up.', cold: 'Freezer units humming along one wall.', break: 'A kettle, a card table, a noticeboard with staff names.', restrooms: 'Stalls, sinks, a window that doesn\'t open.', server: 'Filing cabinets of old paperwork.', goal: { docs: 'The foreman\'s desk and a floor safe holding the real manifests.', person: 'A locked room with a cot. Whoever is held here is the objective.', cargo: 'A caged store holding the shipment, sealed with a customs tag.', server: 'A server rack and a terminal logged in as the site manager.' }[opt.goal] };
  const roomKey = rooms.map(q => `${q.n}. ${q.name}: ${WHAT[q.job]}${q === spare && opt.goal !== 'person' ? ' The spare key to the objective is hidden here.' : ''} Guarded by: ${[guardsIn(q.job).join(', '), camIn(q.job)].filter(Boolean).join(', ') || 'nobody'}.`);
  const entry = R.chance(0.5) ? K : L, mid = M;
  const checkpoints = [
    `Yard gate. Quiet: Stealth DC ${d(13)} past the lookout and the floodlights. Loud: bolt cutters, and the lookout radios in.`,
    `${entry === K ? 'Staff door' : 'Roll-up doors'}. Quiet: the key card from the lockers, or Tech DC ${d(15)} on the reader. Loud: breach it.`,
    `${mid.name}. Quiet: time the guard's rounds, Stealth DC ${d(15)}, or loop the cameras from Security. Loud: a straight fight.`,
    `${goal.name}. Quiet: ${opt.goal === 'person' ? `pick the door, Lockpicking DC ${d(18)}` : `the spare key hidden in ${spare.name}, or Lockpicking DC ${d(20)}`}. Loud: cut it open, 3 rounds.`,
  ];
  const cpAt = [[gx + 1.5, F - 0.8], entry === K ? [sx + 0.5, yb - 1.2] : [L.x + L.w / 2, yb - 2], [M.x + M.w / 2, M.y + M.h - 2], [goal.x + goal.w / 2, goal.y + goal.h - 1.2]];
  cpAt.forEach(([x, y], i) => notes.push(label(`◆${i + 1}`, x, y, 0.7, C.red)));

  const floor = { name: 'Ground floor', walls: [...walls, ...openings, ...cover, ...fence], shapes: [...shapes, ...notes], lights, stairs: [], amb: tags.has('night') ? 0 : 2 }; // nothing here may give the plan away: players get this floor, minus the notes
  const response = RESPONSE[sec].map(([block, q]) => ({ block, q }));
  return { name, w, h, floor, rooms, foes, cams, roomKey, checkpoints, response };
}

// Turns the set of unit wall edges into as few straight walls as possible.
function merge(E) {
  const out = [], seen = new Set(), has = k => E.has(k) && !seen.has(k);
  for (const k of [...E].sort()) { if (seen.has(k)) continue; const [t, x0, y0] = k.split(','); let x = +x0, y = +y0; if (t === 'h') { let a = x; while (has(`h,${a - 1},${y}`)) a--; let b = x; while (has(`h,${b},${y}`)) { seen.add(`h,${b},${y}`); b++; } for (let i = a; i < x; i++) seen.add(`h,${i},${y}`); out.push({ t: 'wall', id: `w${out.length}`, p: [a, y, b, y] }); } else { let a = y; while (has(`v,${x},${a - 1}`)) a--; let b = y; while (has(`v,${x},${b}`)) { seen.add(`v,${x},${b}`); b++; } for (let i = a; i < y; i++) seen.add(`v,${x},${i}`); out.push({ t: 'wall', id: `w${out.length}`, p: [x, a, x, b] }); } }
  return out;
}

// The encounter that goes with it: the guards where they stand, and the response team when the alarm reaches Alert.
export function encounterFor(b, threat) {
  const g = (list, i) => list.map((f, j) => ({ id: `f${i}-${j}`, block: f.block, q: f.q || 1, v: f.v || [], name: '', armor: 'Kevlar vest', hidden: false }));
  return { name: `${b.name}: guards`, threat, data: { groups: [{ id: 'g0', name: 'On site', when: 'start', n: 1, foes: g(b.foes, 0) }, ...(b.response.length ? [{ id: 'g1', name: 'Response team', when: 'alarm', n: 2, foes: g(b.response, 1) }] : [])], notes: { setup: b.roomKey.join('\n').slice(0, 2000), tactics: b.checkpoints.map((c, i) => `${i + 1}. ${c}`).join('\n').slice(0, 2000), ends: '', loot: '' } } };
}
