// Sharing one mission between browsers. One player's browser (the host) runs the rules. Everyone else sends orders,
// and gets back whatever changed about six times a second. Nothing here draws or decides rules.
import { newGame } from './sim.js';
import { brief } from './mission.js';
import { party } from './party.js';

export const world = (map, sheets, rand, night) => { const g = newGame(map), m = brief(g, rand, night), p = party(g, m, sheets); return { g, m, p }; };
const r2 = n => Math.round(n * 100) / 100;

// ---- naming things so another browser can find them
export const refer = (m, h) => (h.mate !== undefined ? { mate: h.mate } : h.guard ? { guard: m.watch.indexOf(h.guard) } : h.thing ? { thing: h.thing.id } : h.win ? { win: h.win.id } : h.door ? { door: h.door.id } : h.wall ? { wall: h.wall } : h.lamp !== undefined ? { lamp: h.lamp } : h.camera ? { camera: true } : { at: h.at });
const cell = q => Array.isArray(q) && q.length === 2 && q.every(Number.isInteger);
export function find({ g, m, p }, r) {
  if (!r) return null; if (r.mate !== undefined) return p.agents[r.mate] ? { mate: r.mate } : null; if (r.guard !== undefined) return ['guard', 'civ'].includes(m.watch[r.guard]?.kind) ? { guard: m.watch[r.guard] } : null; if (r.thing) { const thing = m.things.find(t => t.id === r.thing && t.f === g.f); return thing ? { thing } : null; }
  if (r.win) { const win = g.map.floors[g.f].walls.find(w => w.id === r.win && w.t === 'window'); return win ? { win } : null; } if (r.door) { const door = g.doors.find(d => d.id === r.door && d.f === g.f); return door ? { door } : null; }
  if (r.wall) return cell(r.wall.far) && cell(r.wall.near?.[0]) ? { wall: r.wall } : null; if (r.lamp !== undefined) return g.map.floors[g.f].lights[r.lamp] ? { lamp: r.lamp } : null; return r.camera ? { camera: true } : cell(r.at) ? { at: r.at } : null;
}
const spot = ({ g, m, p }, h) => { if (h.guard) return { x: h.guard.x, y: h.guard.y, f: h.guard.f }; if (h.mate !== undefined) { const q = p.agents[h.mate].g; return { x: q.x, y: q.y, f: q.f }; } if (h.thing) return { x: Math.floor(h.thing.cx), y: Math.floor(h.thing.cy), f: g.f }; if (h.door) return { x: h.door.a, y: h.door.b, f: g.f }; if (h.win) return { x: h.win.p[0], y: h.win.p[1], f: g.f }; if (h.lamp !== undefined) { const l = g.map.floors[g.f].lights[h.lamp]; return { x: l.x, y: l.y, f: g.f }; } if (h.wall) return { x: h.wall.near[0][0], y: h.wall.near[0][1], f: g.f }; if (h.camera) { const c = m.watch.find(q => q.kind === 'camera'); return { x: c.x, y: c.y, f: c.f }; } return { x: h.at[0], y: h.at[1], f: g.f }; };
// ---- everything a player can ask for. Returns false if it can't be done.
const BUTTONS = new Set(['swap', 'reload', 'dash', 'vanish', 'duck', 'heal', 'burst', 'endTurn']);
export function perform(w, i, o) {
  const { g, m, p } = w, a = p.agents[i]; if (!a || a.away || m.over) return false;
  // Anyone can pause the whole mission, and anyone can start it again
  if (o.k === 'ping') { const t = performance.now(), n = a.sheet.name; if (t - (a.pinged ?? -1e9) < 700) return true; a.pinged = t; return p.run(i, () => { const h = find(w, o.h); if (!h) return false; const s = spot(w, h); if (!s) return false; m.fx.push({ k: 'ping', ...s, t: 5, s: n, by: i }); m.say(`${n} marks ${h.at ? `a spot ${['on the ground floor', 'upstairs', 'in the cellar'][g.f]}` : (h.guard ? h.guard.n : `the ${m.menu(h)?.n.toLowerCase()}`)}.`); return true; }); }
  if (o.k === 'pause') { m.paused = o.on ? i : null; m.news++; return true; }
  if (o.k === 'giveup') { m.paused = null; m.scene = null; m.giveUp(); return true; }
  if (o.k === 'scene') return m.scene ? p.run(i, () => m.sceneDo(o.d, o.v)) : false; if (m.scene && o.k !== 'hold') return false;
  if (m.paused != null && o.k !== 'hold') return false;
  return p.run(i, () => {
    if (m.down) return false; if (o.k === 'answer') { if (m.ask && m.choices().some(q => q.k === o.v)) m.answer(o.v); return true; }
    if (o.k === 'hold') { a.hold = o.u || o.v ? [Math.sign(o.u), Math.sign(o.v)] : null; return true; } if (o.k === 'sneak') { m.setSneak(!!o.on); return true; } if (o.k === 'lamp') { g.lamp = !!o.on; g.look(); return true; } if (m.ask || p.frozen()) return false;
    if (m.fight && !m.myTurn()) { m.say('Wait for your side’s turn.'); return true; }
    if (o.k === 'walk') { if (!cell([o.x, o.y]) || (m.fight && !m.reachable()?.has(g.id(o.x, o.y)))) return false; return g.walk(o.x, o.y); }
    if (o.k === 'button') { if (!BUTTONS.has(o.v) || (!m.fight && ['dash', 'vanish', 'endTurn'].includes(o.v))) return false; m[o.v](); return true; } if (o.k === 'ability') { const q = m.abilities().find(q => q.n === o.n); if (!q?.go || q.aim) return false; q.go(); return true; } if (o.k === 'flashback') { const q = m.flashbacks().find(q => q.n === o.n); if (!q?.go) return false; q.go(); m.news++; return true; } if (o.k === 'toss') { if (cell([o.x, o.y])) (o.item ? m.throwGear(o.item, o.x, o.y) : m.toss(o.x, o.y)); return true; }
    const h = find(w, o.h); if (!h) return false; if (o.k === 'door') return h.door ? g.useDoor(h.door) : false;
    if (o.k === 'menu') { const q = h.at ? null : m.menu(h)?.list.find(q => q.n === o.n); if (!q) return false; q.go(); return true; }
    if (o.k === 'idea' && m.goals(h).includes(o.goal)) { m.improvise(h, o.goal, String(o.skill), String(o.idea || '').slice(0, 90)); return true; } return false;
  });
}

// ---- packing the world up, in sections, so only what changed is sent
const hidOut = q => q && { t: q.t.id || { cx: q.t.cx, cy: q.t.cy, n: q.t.n, hide: q.t.hide }, seen: q.seen };
export const bits = a => { let s = ''; for (let i = 0; i < a.length; i += 6) { let v = 0; for (let j = 0; j < 6; j++) v = v * 2 + (a[i + j] ? 1 : 0); s += 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+-'[v]; } return s; };
export const unbits = (s, a) => { for (let i = 0; i < a.length; i++) { const v = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+-'.indexOf(s[Math.floor(i / 6)]); if ((v >> (5 - i % 6)) & 1) a[i] = 1; } };
const strip = (o, ...no) => Object.fromEntries(Object.entries(o).filter(([k]) => !no.includes(k)));
export function pack({ g, m, p }, full) {
  const d = {}, back = p.cur, idx = w => m.watch.indexOf(w);
  m.all(i => { const q = m.fight?.mine; d['a' + i] = { g: [g.x, g.y, g.f, r2(g.px), r2(g.py), g.dx, g.dy, +g.moving, +g.sneak, +g.lamp, +(g.reach > 0), +g.load], goal: g.path.length ? g.path.at(-1) : null, job: g.job ? [g.job.label, r2(g.job.t), g.job.total] : null, hid: hidOut(g.hid),
    m: { hp: m.hp, wounds: m.wounds, gun: m.gun, rounds: m.rounds, spare: m.spare, aid: m.aid, spy: m.spy, prone: m.prone, stun: m.stun, patch: m.patch || 0, coins: m.coins, picks: m.picks, down: m.down, temp: m.temp, dead: m.dead, uses: m.uses, thp: m.thp, surge: m.surge, watching: m.watching, aimed: m.aimed, nest: m.nest, boost: m.boost, intel: m.intel, sooty: m.sooty, dressed: m.dressed, been: m.been, tied: !!m.tied, fatal: !!m.fatal, gear: m.gear, points: m.points, lent: m.lent, knives: m.knives, pocket: m.pocket }, load: m.load ? (m.load.mate !== undefined ? { mate: m.load.mate } : { w: idx(m.load) }) : null,
    ask: m.ask ? { w: idx(m.ask.w), risk: m.ask.risk ? strip(m.ask.risk, 'undo') : null } : null, mine: q ? { ...q, steps: 0 } : null, hidden: !!m.fight?.hidden, held: m.watch.map(w => [w.held, +!!w.low]), away: !!p.agents[i].away }; });
  m.watch.forEach((w, i) => { d['w' + i] = [w.x, w.y, w.f, r2(w.px), r2(w.py), r2(w.ang), r2(w.want), w.mode, w.out || 0, +!!w.aware, +!!w.moving, r2(Math.max(0, w.trip || 0)), w.hp, w.wounds || 0, +(w.fooled > 0), +!!w.stowed, +!!w.bare, +!!w.away, w.grip ? w.grip.by : -1, w.charm ? w.charm.by : -1]; });
  const f = m.fight; d.f = f ? { quiet: f.quiet, first: f.first, side: f.side, round: f.round, blind: f.blind, seen: f.seen, best: f.best } : null; d.t = Math.ceil(m.time);
  d.s = { open: Object.keys(g.open).filter(k => g.open[k]), dark: [...g.dark], wedged: Object.keys(g.wedged), windows: m.windows, side: m.side, story: m.story, safe: m.safe, code: m.code, folder: m.folder, bug: m.bug, alarm: m.alarm, slips: m.slips, radio: !!m.radio, paused: m.paused ?? null, reveal: Math.ceil(Math.max(0, m.reveal)), traps: m.traps, off: m.off, car: m.car, tech: m.tech, scene: m.scene, plan: m.plan, asked: m.asked, questions: m.questions, pool: m.pool, conts: m.conts, used: m.used || [], okay: m.okay, talk: m.talk, tried: m.tried, found: m.found, jam: m.jam, emp: m.emp && { ...m.emp, t: Math.ceil(m.emp.t) }, smoke: m.smoke.map(s => ({ ...s, t: Math.ceil(s.t) })), sensors: m.sensors, flown: m.flown, hush: Math.ceil(m.hush), searched: [...m.searched], ringing: m.sounds.map(q => q.n), over: m.over }; 
  if (full) d.h = { time: m.time, house: [m.clock, m.leaves, m.comes || 0, m.radioIn, m.sent || 0], going: m.going, known: g.known.map(bits), sounds: m.sounds, odd: [...m.odd].map(([k, o]) => [k, !!o.known]), watch: m.watch.map(w => ({ at: w.at, there: !!w.there, gaze: w.gaze || 0, was: w.was ?? null, dir: w.dir || 0, goal: w.goal || null, next: w.next || null, fix: w.fix || null, stay: w.stay || 0, hold: w.hold || 0, tested: !!w.tested, mute: !!w.mute, missed: !!w.missed, checked: !!w.checked, saw: w.saw || null, taser: w.taser ?? 0, wait: w.wait || 0, fooled: w.fooled || 0 })) };
  p.use(back); return d;
}
// Writing it into another copy of the world. `now` puts everyone exactly in place; otherwise they glide there.
export function unpack(w, d, now) {
  const { g, m, p } = w, back = p.cur, was = JSON.stringify; if ('f' in d) { if (!d.f) m.fight = null; else { m.fight ||= { wait: 0.3, ons: [], mine: null, map: null, hidden: false }; Object.assign(m.fight, d.f); } }
  if (d.s) { const s = d.s; g.open = Object.fromEntries(s.open.map(k => [k, true])); g.dark.clear(); s.dark.forEach(k => g.dark.add(k)); g.wedged = Object.fromEntries(s.wedged.map(k => [k, true])); if (was(m.windows) !== was(s.windows)) g.changed++; Object.assign(m, { windows: s.windows, side: s.side, story: s.story || m.story, safe: s.safe, code: s.code, folder: s.folder, bug: s.bug, alarm: s.alarm, slips: s.slips, radio: s.radio, paused: s.paused ?? null, reveal: s.reveal, traps: s.traps, off: s.off, car: !!s.car, tech: s.tech || null, scene: s.scene || null, plan: s.plan || m.plan, asked: s.asked || [], questions: s.questions ?? 0, pool: s.pool ?? 0, conts: s.conts ?? 0, used: s.used || [], okay: s.okay || [], talk: s.talk || m.talk, tried: s.tried || [], found: s.found || m.found, jam: s.jam || 0, emp: s.emp || null, smoke: s.smoke || [], sensors: s.sensors || [], flown: s.flown || [], hush: s.hush || 0, over: s.over }); m.searched.clear(); s.searched.forEach(k => m.searched.add(k)); if (!d.h) m.sounds = s.ringing.map(n => ({ n, wait: 99, left: 0 })); m.study(); }
  if ('t' in d) m.time = d.t;
  m.watch.forEach((q, i) => { const v = d['w' + i]; if (!v) return; const [x, y, f, px, py, ang, want, mode, out, aware, moving, trip, hp, wounds, fooled, stowed, bare, away, grip, charm] = v, jump = now || f !== q.f; Object.assign(q, { x, y, f, tx: px, ty: py, ta: ang, want, mode, out: out || undefined, aware: !!aware, moving: !!moving, trip, hp, wounds: wounds || (q.kind === 'camera' ? undefined : []), fooled: fooled ? 1 : 0, stowed: !!stowed, bare: !!bare, away: !!away, grip: grip >= 0 ? { by: grip, t: 0 } : null, charm: charm >= 0 ? { by: charm, t: 6 } : null }); if (jump) { q.px = px; q.py = py; q.ang = ang; } if (q.out || q.grip) q.cells.clear(); });
  let looked = false;
  p.agents.forEach((a, i) => { const v = d['a' + i]; if (!v) return; p.use(i); const [x, y, f, px, py, dx, dy, moving, sneak, lamp, reach, slow] = v.g, moved = x !== g.x || y !== g.y || f !== g.f, jump = now || f !== g.f; if (f !== g.f) g.flipped = 1; if (moved) g.steps++;
    Object.assign(g, { x, y, f, dx, dy, moving: !!moving, sneak: !!sneak, lamp: !!lamp, reach: reach ? 0.3 : 0, load: !!slow, path: v.goal ? [v.goal] : [], job: v.job ? { label: v.job[0], t: v.job[1], total: v.job[2] } : null, hid: v.hid ? { t: typeof v.hid.t === 'string' ? m.things.find(t => t.id === v.hid.t) : v.hid.t, seen: v.hid.seen } : null }); a.tx = px; a.ty = py; if (jump) { g.px = px; g.py = py; }
    Object.assign(m, v.m); m.load = v.load ? (v.load.mate !== undefined ? v.load : m.watch[v.load.w]) : null; const ask = v.ask ? was(v.ask) : ''; if (ask !== (a.asked || '')) { a.asked = ask; m.ask = v.ask ? { w: m.watch[v.ask.w], risk: v.ask.risk } : null; } v.held.forEach(([h, low], j) => { m.watch[j].held = h; m.watch[j].low = !!low; }); a.away = v.away;
    if (m.fight) { m.fight.mine = v.mine ? { ...v.mine, steps: g.steps } : null; m.fight.map = null; m.fight.hidden = v.hidden; } if (moved && !v.away) { g.look(); looked = true; } });
  if (d.f === null || d.f) p.agents.forEach((a, i) => { if (!d['a' + i] && m.fight) { p.use(i); m.fight.map = null; } });
  if (d.h) d.h.known.forEach((s, k) => unbits(s, g.known[k])); p.use(back); m.news++; p.sight(); return looked;
}
// A browser that was only watching takes over running the mission
export function adopt({ g, m, p }, h) {
  m.all(() => { g.job = null; g.then = null; g.next = null; m.stalk = null; g.px = g.x; g.py = g.y; g.moving = false; g.path = []; g.pace = m.fight ? (m.fight.quiet ? (g.sneak ? 3.6 : 5) : 7) : 0; if (m.ask?.risk) m.ask = null; if (m.fight?.mine) m.fight.mine.steps = g.steps; }); m.off ||= {};
  m.watch.forEach((w, i) => { const q = h.watch[i]; Object.assign(w, { ...q, was: q.was ?? undefined, path: [], moving: false, px: w.x, py: w.y, shut: null, drawn: NaN, mute: q.mute }); if (w.mode !== 'post' && !w.goal) w.mode = 'post'; });
  if (h.house) [m.clock, m.leaves, m.comes, m.radioIn, m.sent] = h.house; m.time = h.time; m.going = h.going; m.sounds = h.sounds; m.odd.clear(); const known = new Map(h.odd);
  for (const d of g.doors) if (g.open[d.id] && known.has('door ' + d.id)) g.onDoor(d, true); g.map.floors.forEach((fl, f) => fl.walls.forEach(w => { if (w.t === 'window' && m.windows[w.id] && m.windows[w.id] !== 'shut' && known.has('window ' + w.id)) m.setWindow(w, f, m.windows[w.id]); })); m.watch.forEach(w => { if (w.out && w.out !== 'gave up' && known.has('body ' + w.n)) m.lay(w); }); for (const k of known.keys()) { const q = /^lamp (\d):(\d+)$/.exec(k); if (q) m.lampOut(+q[1], +q[2]); }
  for (const [k, v] of known) if (v && m.odd.has(k)) m.odd.get(k).known = true; m.rewire?.(); if (m.fight) { m.fight.ons = []; m.fight.wait = 0.3; m.fight.side ||= m.fight.first; } p.sight(true);
}
// Between updates, everyone keeps walking at a steady speed instead of hopping
export function glide({ g, m, p }, dt) {
  p.sync(); const go = (q, tx, ty) => { const u = tx - q.px, v = ty - q.py, far = Math.hypot(u, v); if (far > 3) { q.px = tx; q.py = ty; } else if (far > 0.004) { const k = Math.min(1, dt / 0.12); q.px += u * k; q.py += v * k; q.walked += far * k; } return far; };
  p.agents.forEach((a, i) => { if (a.tx === undefined) return; const q = i === p.cur ? g : a.g; go(q, a.tx, a.ty); if (q.job && m.paused == null) q.job.t = Math.min(q.job.total, q.job.t + dt); });
  for (const w of m.watch) { if (w.tx !== undefined) { go(w, w.tx, w.ty); w.ang = m.wrap(w.ang + m.wrap(w.ta - w.ang) * Math.min(1, dt / 0.12)); } if (!w.out && !w.grip && (Number.isNaN(w.drawn) || Math.abs(m.wrap(w.ang - w.drawn)) > 0.1 || w.stamp !== g.changed + ':' + w.x + ',' + w.y + ',' + w.f)) m.aim(w); }
}
