// The mission: guards, the camera, Stealth rolls, the alarm and the job itself. No drawing in here.
// Being seen: the game stops when you enter a watcher's view. You roll Stealth once or attack, and the roll stands until his line of sight breaks.
import { LOOT } from './kit.js';
import { sees, light } from '../vision.js';
import { furnish } from './things.js';
import { CAST, SHIFT } from './cast.js';
import { SAFES } from './night.js';
import { household } from './household.js';
import { fighting } from './fight.js';
import { skilled } from './abilities.js';
import { planning } from './plan.js';
import { improvising } from './improvise.js';
import { raise, ALARMS } from '../alarm.js'; // the table's own alarm rules

// Whoever is acting right now. With a team, party.js swaps each agent's own sheet in here before their turn is worked out.
export const AGENT = { name: 'The Infiltrator', mods: [0, 3, 1, 1, 0, 2], pb: 2, skills: ['Stealth', 'Sleight of Hand', 'Athletics', 'Acrobatics', 'Deception'], hp: 17, ac: 13, speed: 20, ghost: true, quick: true, silent: true, sp: 3, med: 1, cls: 'Infiltrator', cl: 3, st: [10, 17, 13, 12, 10, 14], saves: [1, 5], stealth: 5, picks: 5, hands: 5, search: 1, climb: 2, tech: 1, force: 0, spares: 3, coins: 2 };
const LIMIT = 600, UP = [0, 2, 5, 5]; // seconds on the clock; what the alarm adds to Perception
const QUIET = new Set(['Getting out of sight', 'Talking']); // these don't draw the eye
const E = 0, S = Math.PI / 2, WW = Math.PI, N = -Math.PI / 2;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

export function brief(g, rand = Math.random, night = null) { // night: see night.js. Without one, it's the house as first drawn
  const { map } = g, W = map.w, die = () => 1 + Math.floor(rand() * 20);
  const m = { story: { clues: [], owner: 'opera', key: false, phone: true, power: true }, log: [], dice: [], alarm: { alarm: 0, slips: 0 }, time: LIMIT, going: false, slips: 0, picks: AGENT.spares, folder: false, bug: false, safe: 'locked', side: 'locked', code: false, over: null, news: 0, each: f => f(), all: f => f(), focus: () => {}, coins: AGENT.coins, odd: new Map(), sounds: [], things: [] };
  const say = (t, k = '') => { m.log.push({ t, k, by: m.cur || 0, id: m.said = (m.said || 0) + 1, at: performance.now() }); if (m.log.length > 5) m.log.shift(); m.news++; };
  const guard = o => ({ kind: 'guard', half: 0.8, reach: 9, mode: 'post', px: o.x, py: o.y, path: [], moving: false, wait: 0, walked: 0, ang: S, want: S, at: 0, cells: new Set(), seenFor: 0, held: null, drawn: NaN, ...o });
  // Who's in the house tonight, and where they walk, is in cast.js.
  m.night = night; m.goal = night?.goal || 'folder'; const crew = night ? [...night.guards.slice(0, night.start), ...night.others.map(q => ({ ...q }))] : CAST;
  m.watch = crew.map(q => (q.kind === 'camera' ? { px: q.x, py: q.y, half: 0.3, reach: 11, ang: q.look[0][0], want: q.look[0][0], at: 0, wait: 3, cells: new Set(), seenFor: 0, held: null, drawn: NaN, mode: 'post', ...q } : guard({ ...q })));
  const [, house] = m.watch, cam = m.watch.find(w => w.kind === 'camera');
  m.recruit = () => { for (let i = 0; i < 2; i++) { const q = night ? night.guards[m.watch.length - night.others.length] : SHIFT[m.watch.length - CAST.length]; if (!q) return; const post = q.beat.find(b => !g.team?.[b.f][g.id(b.x, b.y)]) || q.beat[0], w = guard({ ...q, x: post.x, y: post.y, f: post.f, at: q.beat.indexOf(post) }); m.arm(w); m.watch.push(w); } m.news++; };

  // ---- dice. You see your own roll, never what you had to beat.
  const roll = (label, mod, edge = 0) => { const q = m.tweak?.(label.split(',')[0]) || {}; edge = Math.sign(edge + (q.edge || 0)); mod += q.plus || 0; const a = die(), b = edge ? die() : a, d = edge > 0 ? Math.max(a, b) : Math.min(a, b); m.show({ who: 'You', label, dice: edge ? [a, b] : [a], keep: d, mod, total: d + mod }); return { d, total: d + mod, text: `${label}${q.why ? ` (${q.why})` : ''}: ${edge ? `${a} and ${b}, keep ${d},` : d} ${mod < 0 ? '−' : '+'} ${Math.abs(mod)} = ${d + mod}` }; }; // edge: 1 is advantage, -1 disadvantage
  const alarm = what => { const was = m.alarm.alarm; m.alarm = { ...m.alarm, ...raise(m.alarm, 0, what) }; if (m.alarm.alarm > was) say(`Alarm: ${ALARMS[m.alarm.alarm]}`, 'bad'); m.news++; };
  m.stealthEdge = () => (AGENT.ghost ? (g.sneak ? 1 : 0) : g.sneak ? 0 : -1); // the Infiltrator's Ghost Entry; anyone else is worse off walking
  m.show = q => { m.dice.push({ ...q, by: m.cur || 0 }); if (m.dice.length > 6) m.dice.shift(); }; // for the screen to animate
  const slip = () => { m.slips++; alarm('slip'); };

  // ---- what each watcher can see
  const aim = w => {
    w.cells = new Set(); w.drawn = w.ang; w.stamp = g.changed + ':' + w.x + ',' + w.y + ',' + w.f; const r = w.reach, e = { x: w.x, y: w.y, f: w.f }, cx = w.x, cy = w.y;
    for (let y = Math.max(0, cy - r); y <= Math.min(map.h - 1, cy + r); y++) for (let x = Math.max(0, cx - r); x <= Math.min(W - 1, cx + r); x++) { const u = x - cx, v = y - cy, q = Math.hypot(u, v); if ((w.kind === 'camera' && q < 1) || q > r + 0.3 || (q > 0 && q > 1.5 && Math.abs(wrap(Math.atan2(v, u) - w.ang)) > w.half) || (q <= 1.5 && q > 0 && Math.abs(wrap(Math.atan2(v, u) - w.ang)) > w.half + (w.kind === 'camera' ? 0 : 0.5))) continue; if (q > 6 && w.kind !== 'camera' && light(g.eye(), x, y, w.f) < 2) continue; if (sees(g.eye(), e, x, y, w.f) && !(m.smoke.length && m.smoky(w.x, w.y, x, y, w.f))) w.cells.add(y * W + x); }
  };
  // Smoke: nobody sees into, out of or through a cloud. It thins out after three rounds.
  m.smoke = []; m.sensors = []; m.flown = []; m.hush = 0;
  m.smoky = (ax, ay, bx, by, f) => m.smoke.some(s => { if (s.f !== f) return false; const u = bx - ax, v = by - ay, t = Math.max(0, Math.min(1, ((s.x - ax) * u + (s.y - ay) * v) / (u * u + v * v || 1))); return Math.hypot(ax + u * t - s.x, ay + v * t - s.y) <= 3; });
  m.wane = dt => { if (m.smoke.length) { const n = m.smoke.length; m.smoke.forEach(s => { s.t -= dt; }); m.smoke = m.smoke.filter(s => s.t > 0); if (m.smoke.length < n) { g.changed++; if (!m.smoke.length) say('The smoke clears.'); } } if (m.hush > 0 && (m.hush -= dt) <= 0) { m.hush = 0; say('The jammer’s battery gives out. Their radios are back.'); } for (const w of m.watch) if (w.deaf > 0) w.deaf -= dt; };
  const inView = w => !w.away && w.f === g.f && !w.grip && !(g.hid && !g.hid.seen) && !m.off?.[w.kind] && !w.out && !(w.fooled > 0) && w.cells.has(g.y * W + g.x);
  const post = (w, go) => { w.mode = go; w.path = w.path.slice(0, +w.moving); w.wait = 0; };
  // Where a guard looks once he's suspicious: the spot itself, then good hiding places close by.
  const nooks = (x, y, f, n) => m.things.filter(t => t.hide && t.f === f && t.spots.length && Math.hypot(t.cx - x, t.cy - y) < 7 && g.roomAt(f, ...t.spots[0]) === g.roomAt(f, x, y)).sort(() => rand() - 0.5).slice(0, n).map(t => ({ x: t.spots[0][0], y: t.spots[0][1], f }));
  const check = (w, x, y, f, n = 1) => { if (w.out || w.away) return; w.goal = { x, y, f }; w.next = nooks(x, y, f, n); post(w, 'check'); w.stay = 0; w.hold = 0.9; };
  const cap = w => w.n[0].toUpperCase() + w.n.slice(1);
  // A noise brings every guard who can hear it, unless he's already after you. Floors muffle it.
  m.noise = (x, y, f, r, why) => { let any = false; for (const w of m.watch) { if (w.kind !== 'guard' || w.out || w.deaf > 0 || w.mode === 'hunt' || Math.hypot(w.px - x, w.py - y) + g.deep(w.f, f) * 7 > r) continue; any = true; check(w, x, y, f); } if (any && why) say(why, 'bad'); return any; };
  const spotted = w => { if (w.mode === 'hunt') return; post(w, 'hunt'); w.next = nooks(g.x, g.y, g.f, 3); w.goal = { x: g.x, y: g.y, f: g.f }; w.stay = 0; m.start(w, `You’re spotted by ${w.n}!`); };
  // One roll against each watcher, kept for as long as he has a clear line to you. The light doesn't matter here, only walls.
  const line = w => !w.away && w.f === g.f && !w.grip && !g.hid && !m.smoky(w.x, w.y, g.x, g.y, g.f) && !!sees(g.eye(), { x: w.x, y: w.y, f: w.f, nv: true }, g.x, g.y, g.f);
  function test(w) {
    const mine = roll('Stealth', AGENT.stealth, m.stealthEdge()), bonus = UP[m.alarm.alarm]; let theirs = 15 + bonus; w.seenFor = 0;
    if (w.kind !== 'camera') { const a = die(), b = w.home(g.x, g.y, g.f) && !(w.there && w.beat[w.at].do) && !(w.charm && w.charm.by !== (m.cur || 0)) ? a : die(); theirs = Math.min(a, b) + bonus; } // paid by the hour: he's worse at noticing things off his post, or in the middle of a hand of cards
    if (mine.total >= theirs) { w.held = 'passed'; w.low = g.sneak; if (g.job) (g.job.ok ||= new Set()).add(w); say(`${mine.text}. ${w.kind === 'camera' ? 'The camera misses you' : `${cap(w)} doesn’t notice you`}. That stands until you’re out of sight.`, 'good'); return; }
    w.held = 'failed'; g.job = null; if (w.kind === 'civ') { say(mine.text + '.', 'bad'); slip(); return m.over ? undefined : m.scare(w); } say(`${mine.text}. ${w.kind === 'camera' ? 'The camera caught something.' : w.mode === 'post' && m.alarm.alarm < 2 ? '“Who’s there?” Get out of his sight!' : 'He sees you.'}`, 'bad'); slip(); if (m.over) return;
    if (w.kind === 'camera') { const far = o => Math.hypot(o.x - g.x, o.y - g.y) + 20 * g.deep(o.f, g.f), q = night ? m.watch.filter(o => o.kind === 'guard' && !o.out && !o.grip).sort((a, b) => far(a) - far(b))[0] : house; if (q && q.mode !== 'hunt') check(q, g.x, g.y, g.f); } else if (w.mode === 'post' && m.alarm.alarm < 2) check(w, g.x, g.y, g.f); else spotted(w);
  }
  // The moment you step into a guard's view the game goes into rounds, and you choose first. After a failed roll you have the rest of your turn to break his line of sight.
  function notice(w, dt) {
    if (w.held) { w.lost = line(w) ? 0 : (w.lost || 0) + dt; if (w.lost > 0.2) { w.held = null; w.lost = 0; } }
    if (!inView(w) || w.mode === 'hunt') return; if (!w.held) { if (w.kind === 'civ' && (w.mode === 'flee' || (m.fight && !m.fight.quiet))) return m.scare(w); if (w.kind === 'guard') m.begin(w); m.ask = { w }; m.news++; return; }
    // Doing something obvious in front of him puts a passed roll at risk. You're asked before it happens, and can think better of it.
    if (w.held === 'passed') {
      if (g.job && !QUIET.has(g.job.label) && !g.job.ok?.has(w)) { m.ask = { w, risk: { t: `${g.job.label} in plain view of ${w.n}`, n: 'Don’t do it', how: 'your first roll still stands', undo: () => { g.job = null; m.refund(); } } }; m.news++; }
      else if (w.low && !g.sneak && g.moving) { m.ask = { w, risk: { t: `Standing up in plain view of ${w.n}`, n: 'Stay low', how: 'keep sneaking, your first roll still stands', undo: () => { m.setSneak(true); } } }; m.news++; }
      return;
    }
  }

  // ---- guards on their feet
  const turn = (w, a) => { w.want = a; };
  function step(w, dt, pace) { // returns true once there's nowhere left to go
    let left = dt * pace; if (w.moving && !w.path.length) w.moving = false;
    while (left > 0) {
      if (!w.moving) {
        if (!w.path.length) return true; const [u, v] = w.path[0], d = g.doorAt(w.f, w.x, w.y, u, v); turn(w, Math.atan2(v - w.y, u - w.x));
        if (d && g.wedged?.[d.id]) { delete g.wedged[d.id]; w.hold = 6; say('Someone is shoving at the door you wedged.', 'bad'); return false; }
        if (d && !g.open[d.id]) { g.open[d.id] = true; w.shut = d; g.look(); w.hold = 0.3; return false; }
        w.moving = true; w.part = 0;
      }
      const [u, v] = w.path[0], long = Math.hypot(u - w.x, v - w.y), go = Math.min(left, (1 - w.part) * long); left -= go; w.part += go / long; w.walked += go; w.px = w.x + (u - w.x) * w.part; w.py = w.y + (v - w.y) * w.part;
      if (w.part >= 0.9999) {
        w.moving = false; w.x = w.px = u; w.y = w.py = v; w.path.shift(); m.onStep?.(w); if (g.stairsOn[w.f].has(g.id(u, v))) { [w.f, w.x, w.y] = g.linkAt(w.f, u, v); w.px = w.x; w.py = w.y; w.path = [[w.x, w.y + 1]]; w.over = true; }
        const d = w.shut; if (d && Math.hypot((d.a + d.c) / 2 - 0.5 - u, (d.b + d.d) / 2 - 0.5 - v) > 1.6 && !(d.f === g.f && Math.hypot((d.a + d.c) / 2 - 0.5 - g.px, (d.b + d.d) / 2 - 0.5 - g.py) < 1.4)) { delete g.open[d.id]; w.shut = null; g.look(); } // he shuts doors behind him
      }
    }
    return false;
  }
  function toward(w, t, dt, pace) { // to any square on either floor; true on arrival
    if (w.hold > 0) { w.hold -= dt; return false; }
    if (!w.moving && !w.path.length) { if (w.f === t.f && w.x === t.x && w.y === t.y) return true; if (w.f !== t.f) { const s = g.stairTo(w.f, t.f, w.x, w.y); w.path = (s && g.path2(w.f, w.x, w.y, s[0], s[1])) || []; } else w.path = g.path2(w.f, w.x, w.y, t.x, t.y) || []; if (!w.path.length) return true; }
    step(w, dt, pace); return !w.moving && !w.path.length && w.f === t.f && w.x === t.x && w.y === t.y;
  }
  const near = w => !(w.hold > 0) && w.f === g.f && Math.hypot(w.px - g.px, w.py - g.py) < 1.5 && !(g.hid && !g.hid.seen) && (w.cells.has(g.y * W + g.x) || sees(g.eye(), w, g.x, g.y, g.f));
  function patrol(w, dt) {
    if (w.out || w.away || w.grip) return; if (w.trip > 0) { w.trip -= dt; return; } if (w.charm) { w.charm.t -= dt; if (w.charm.t <= 0) w.charm = null; else { const q = w.charm.by === (m.cur || 0) ? g : m.agents[w.charm.by].g; w.want = Math.atan2(q.py - w.py, q.px - w.px); if (w.moving) step(w, dt, 2); return; } }
    if (w.kind === 'camera') { w.wait -= dt; if (w.wait <= 0) { w.at = (w.at + 1) % w.look.length; [w.want, w.wait] = w.look[w.at]; } return; }
    if (w.mode === 'flee') return m.flee(w, dt);
    if (w.mode === 'post') {
      for (const [k, o] of m.odd) if (o.f === w.f && !o.known && o.at.some(([x, y]) => w.cells.has(y * W + x))) { o.known = true; if (!o.slip && rand() < 0.45) continue; say(`${cap(w)}: “${o.say}”`, 'bad'); if (o.slip) slip(); check(w, o.at[0][0], o.at[0][1], o.f, o.slip ? 2 : 1); w.fix = k; return; } // he notices what you changed
      const b = w.beat[w.at], brisk = m.alarm.alarm ? 1.35 : 1, pause = l => { [w.want, w.wait] = l; w.wait *= (0.7 + rand() * 0.7) / brisk; };
      if (!w.there) { if (toward(w, b, dt, 1.5 * brisk)) { w.there = true; w.gaze = 0; pause(b.look[0]); } return; }
      w.wait -= dt; if (w.wait > 0) return; w.gaze++; if (w.gaze < b.look.length) return pause(b.look[w.gaze]); w.there = false;
      if (w.lap) { if (w.at === 0) w.dir = rand() < 0.5 ? 1 : -1; w.at = (w.at + w.dir + w.beat.length) % w.beat.length; }
      else { const old = w.at, near = w.beat.map((q, i) => i).filter(i => i !== old && i !== w.was && (w.beat[i].f === w.f || rand() < 0.45)); w.was = old; w.at = near.length ? near[Math.floor(rand() * near.length)] : (old + 1) % w.beat.length; }
      return;
    }
    w.there = false; if (w.mode === 'hunt' && inView(w)) { if (w.goal.x !== g.x || w.goal.y !== g.y || w.goal.f !== g.f) { w.goal = { x: g.x, y: g.y, f: g.f }; if (!w.moving) w.path = []; else w.path = w.path.slice(0, 1); } w.stay = 0; }
    if (w.mode === 'hunt' && !(w.hold > 0) && (inView(w) || near(w))) return m.start(w, `${cap(w)} has found you again!`);
    if (w.mode === 'hunt' && w.hold > 0) { w.hold -= dt; return; }
    if (!(w.stay > 0 || toward(w, w.goal, dt, w.mode === 'hunt' ? 2.9 : 2))) return;
    if (!w.stay) { // he's there: put right whatever drew him, and look into the nearest hiding place
      if (w.fix && m.odd.has(w.fix)) { m.odd.get(w.fix).fix?.(); m.odd.delete(w.fix); } w.fix = null;
      for (const q of m.sounds) if (q.f === w.f && Math.hypot(q.x - w.x, q.y - w.y) < 2.5) { q.left = 0; say(`${cap(w)} turns off ${q.n}.`); }
      if (g.hid && g.f === w.f && Math.hypot(w.x - g.x, w.y - g.y) < 2.3) { const r = roll('Stealth, staying hidden', AGENT.stealth, AGENT.ghost ? 1 : 0), theirs = die() + UP[m.alarm.alarm]; if (g.hid.seen || r.total < theirs) { say(`${r.text}. ${cap(w)} drags you out.`, 'bad'); g.hid = null; w.mode = 'hunt'; w.goal = { x: g.x, y: g.y, f: g.f }; return m.start(w, '', true); } say(`${r.text}. He looks right past you.`, 'good'); }
    }
    const was = Math.floor(w.stay / 1.1); w.stay += dt; if (Math.floor(w.stay / 1.1) !== was || w.stay <= dt) w.want = wrap(w.ang + 1.7 * (rand() < 0.5 ? 1 : -1));
    if (w.stay > 3.4) { if (w.next?.length) { w.goal = w.next.shift(); w.stay = 0; return; } const lost = w.mode === 'hunt'; w.mode = 'post'; w.path = []; w.stay = 0; say(lost ? 'He’s lost you.' : `${cap(w)} goes back to ${w.kind === 'civ' ? 'what they were doing' : 'his rounds'}.`); }
  }

  // ---- the job
  const work = (label, t, done) => { if (g.moving) { g.path = g.path.slice(0, 1); g.next = () => { work(label, t, done); return true; }; return; } if (m.fight) { if (!m.spend(t)) return; t = 0.5; } g.job = { label, t: 0, total: t, done, x: g.x, y: g.y }; g.path = []; };
  const pick = (dc, label, won) => { if (m.picks < 0) return say('Your last pick is broken.', 'bad'); work(label, 3, () => { const r = roll('Lockpicks', AGENT.picks); if (r.total >= dc) { say(`${r.text}. It opens.`, 'good'); won(); } else { m.picks--; say(`${r.text}. A pick snaps. ${m.picks < 0 ? 'That was your last one.' : m.picks ? `${m.picks} spare${m.picks > 1 ? 's' : ''} left.` : 'No spares left, one pick in hand.'}`, 'bad'); } }); };
  const side = g.doors.find(d => d.id === 'side'); m.sideDoor = side;
  m.unlock = () => { m.side = 'open'; g.open[side.id] = true; g.onDoor?.(side, true); g.reach = 0.26; g.look(); };
  m.pickSide = () => { g.face(-1, 0); if (m.picks < 0) say('Your last pick is broken. Try a window, or the front door.', 'bad'); else pick(15, 'Picking the lock', m.unlock); };
  g.lock[side.id] = () => { if (m.side !== 'locked' || g.x < side.a) return false; m.pickSide(); return true; };
  const faceAt = t => { const u = t.cx - 0.5 - g.x, v = t.cy - 0.5 - g.y; Math.abs(u) > Math.abs(v) ? g.face(Math.sign(u), 0) : g.face(0, Math.sign(v)); };
  const safe = () => {
    night ? faceAt(m.safeThing) : g.face(0, -1);
    if (m.safe === 'locked') { if (m.story.key) return work('Turning the key', 1.5, () => { m.safe = 'open'; say('The key turns. The safe swings open.', 'good'); }); if (m.code) return work('Dialing the code', 2, () => { m.safe = 'open'; say('The code works. The safe swings open.', 'good'); }); return m.picks < 0 ? say(`No picks left. ${night ? 'He must have written the code down somewhere.' : 'The code must be written down somewhere, maybe in the desk.'}`, 'bad') : pick(20, 'Working the safe', () => { m.safe = 'open'; }); }
    if (!m.folder) return work('Taking the folder', 1.5, () => { m.folder = true; say('You have the red folder: a hotel bill and a bank slip. Now leave the bug in its place.', 'good'); m.clue('bill'); m.clue('slip'); });
    if (!m.bug) return work('Planting the bug', 3, () => { const r = roll('Sleight of Hand', AGENT.hands); if (r.total >= 15) { m.bug = true; m.newPhase(); say(`${r.text}. The bug is in. Get back to the street.`, 'good'); } else say(`${r.text}. It’s showing. Try again.`, 'bad'); });
    say('Nothing left to do here. Get back to the street.');
  };
  m.faceAt = faceAt; const desk = () => { g.face(0, 1); if (m.code || m.safe !== 'locked') return say('Nothing else of use in the desk.'); work('Searching the desk', 5, () => { const r = roll('Investigation', AGENT.search); if (r.total >= 15) { m.code = true; say(`${r.text}. Four numbers on the back of a receipt: the safe code.`, 'good'); } else say(`${r.text}. Only bills. You could look again.`); }); };
  Object.assign(m, { die, cam, check, cap, toward, patrol, aim, near, post, test, wrap, end: (r, w) => end(r, w), say, roll, slip, work, safeJob: safe, deskJob: desk, rand, inView });
  m.todo = () => (m.over ? '' : m.goal === 'rescue' ? (m.freed() ? 'Get everyone back out to the street' : m.asked.includes('where') ? `Get to ${m.prisoner()}, held ${night.cell[0]}` : `Find ${m.prisoner()}, somewhere in the cellar`) : night && !m.folder && m.safe !== 'open' ? (m.safeSeen() ? `${m.story.key ? 'Use the key on' : m.code ? 'Dial the code on' : 'Open'} the safe ${SAFES[night.safe][0]}` : 'Find the safe') : !m.folder ? (m.safe === 'open' ? 'Take the folder from the safe' : m.story.key ? 'Use the key on the safe, in the study upstairs' : 'Find the safe upstairs, in the study') : !m.bug ? 'Leave the bug in the safe' : 'Get back out to the street');

  // What the station needs to know: who came back, and what they managed.
  const beyond = () => { const [ax, ay, bx, by] = map.grounds; return g.f === 0 && (g.y >= by || g.y < ay || g.x < ax || g.x >= bx); };
  m.captive = () => (m.agents || []).findIndex(a => a.sheet.captive); m.freed = () => { const i = m.captive(); return i < 0 || !(i === m.cur ? m.tied : m.agents[i].m.tied); }; m.prisoner = () => m.agents[m.captive()]?.sheet.name.replace(/^The /, 'the ') || 'them';
  m.report = result => { const out = result === 'Clean' || result === 'Dirty', fates = []; let been = false; m.all(() => { been ||= !!m.been; fates.push({ id: AGENT.id ?? null, name: AGENT.name, loot: (m.pocket || []).map(n => [n, LOOT[n][0]]), fate: m.tied ? 'held' : m.dead || (m.fatal && m.down) ? 'dead' : !m.going || beyond() || ((out || result === 'Called off') && !m.down) ? 'home' : 'captured' }); }); return { goal: m.goal, result, went: !!m.going, been, safe: m.safe === 'open', freed: m.goal === 'rescue' && m.freed(), out, clues: [...m.story.clues], fates }; };
  m.giveUp = () => (m.going ? end('Failed', 'You gave up with the job half done.') : end('Called off', 'Nobody set foot on the grass. Harker pretends she didn’t notice.'));
  function end(result, why) { m.over = { result, why, report: m.report(result), clues: m.clueList(), extra: m.goal !== 'rescue' && (result === 'Clean' || result === 'Dirty') ? `Optional, everyone left on their feet: ${m.watch.some(w => w.out) ? 'missed' : 'done'}.` : '', time: LIMIT - m.time, slips: m.slips, plan: m.plan.locked ? (m.plan.bonus ? 'The plan held.' : `The plan broke: ${m.plan.why}.`) : '', alarm: ALARMS[m.alarm.alarm] }; g.next = null; g.path = g.path.slice(0, +g.moving); g.then = null; g.job = null; m.news++; }
  // Off the grounds with the job done. You can slip away from quiet rounds, but not from a fight.
  function leave() {
    const [ax, ay, bx, by] = map.grounds, off = () => g.f === 0 && ((m.car && !g.inside(g.x, g.y)) || g.y >= by || g.y < ay || g.x < ax || g.x >= bx); const done = m.goal === 'rescue' ? m.freed() : m.bug; if (!done && m.story.owner === 'opera') return; let all = true, left = 0; m.each(() => { if (!off() || g.moving) all = false; }); if (!all) return; m.all(() => { if (m.down && !off()) left++; });
    if (m.goal === 'rescue' && m.freed()) { const loud = m.alarm.alarm >= 2, gone = m.watch.some(w => w.out), who = cap({ n: m.prisoner() }); return end(loud || gone || left ? 'Dirty' : 'Clean', left ? 'You got one of ours back, and left someone else behind.' : loud || gone ? `${who} is out, and half of Berlin knows it.` : 'By the time they check the cellar, you’ll be finishing breakfast.'); }
   
    const loud = m.alarm.alarm >= 2, gone = m.watch.some(w => w.out); if (!m.folder || m.goal === 'rescue') { let been = false; m.all(() => { been ||= m.been; }); return been ? end('Called off', 'He was on his way home, and you walked away with nothing. Harker says there’ll be another night.') : undefined; } if (!m.bug) return end('Dirty', 'You got the folder, but there’s no bug in its place. He’ll know the moment he opens the safe.'); end(loud || gone || left ? 'Dirty' : 'Clean', left ? 'You got the folder, but you left someone behind.' : loud ? 'You got the folder, but they know someone was here.' : gone ? 'You got the folder, but somebody missing won’t stay a secret.' : 'Nobody will know until the bug starts talking.');
  }
  // One watcher going about his business for dt seconds: walking, turning, and looking for you
  function mind(w, dt) {
    if (w.out || w.away) return; const was = m.fight; m.focus(w); if (w.fooled > 0) w.fooled -= dt; patrol(w, dt); if (m.over || m.fight !== was) return; const off = wrap(w.want - w.ang), by = (w.kind === 'camera' ? 1.2 : 5) * dt; w.ang = wrap(w.ang + Math.max(-by, Math.min(by, off)));
    if (Math.abs(wrap(w.ang - w.drawn)) > 0.1 || Number.isNaN(w.drawn) || w.stamp !== g.changed + ':' + w.x + ',' + w.y + ',' + w.f) aim(w); m.each(() => { if (!m.over && !m.ask && (m.fight === was || m.fight?.quiet)) notice(w, dt); });
  }
  Object.assign(m, { mind, notice, line, spotted });
  g.onDoor = (d, open) => { // a door you leave open is something a guard can notice
    const k = 'door ' + d.id; if (!open) return m.odd.delete(k); const at = d.flat ? [[d.a, d.b], [d.a, d.b - 1]] : [[d.a, d.b], [d.a - 1, d.b]];
    m.odd.set(k, { f: d.f, at, say: 'That was shut a minute ago.', fix: () => { if (!(d.f === g.f && at.some(([x, y]) => x === g.x && y === g.y))) { delete g.open[d.id]; g.look(); } } });
  };
  m.asking = () => { let a = !!m.ask; m.each(() => { a ||= !!m.ask; }); return a; };
  m.sound = dt => { for (const q of m.sounds) { q.wait -= dt; if (q.wait > 0) continue; if (!q.on) { q.on = true; say(q.start); } q.beat = (q.beat || 0) - dt; q.left -= dt; if (q.beat <= 0 && q.left > 0) { q.beat = 3; m.noise(q.x, q.y, q.f, q.r); } } m.sounds = m.sounds.filter(q => q.left > 0); };
  m.tick = dt => { // the whole world, in real time or in rounds
    if (m.over || (!m.fight && m.asking())) return; // someone has a choice to make
    if (!m.fight) m.sound(dt); m.each(() => { if (g.steps || g.job) m.going = true; }); if (!m.fight) m.wane(dt); if (m.going && !m.fight) m.time -= dt; if (m.time <= 0) { m.time = 0; return end('Failed', 'The ten minutes are up.'); }
    m.each(() => { if (m.over || m.ask || !g.job) return; if (g.job.t > 0 && g.hid) g.hid = null; if (g.moving || g.path.length) { g.job = null; return; } g.job.t += dt; if (g.job.t >= g.job.total) { const { done } = g.job; g.job = null; done?.(); } });
    if (m.over) return; m.homeTick(dt); if (m.over) return; if (m.fight) { m.fightTick(dt); if (m.fight?.quiet && !m.over && !m.asking()) leave(); return; }
    m.each(() => { if (!m.over && !m.fight) m.between(dt); }); m.seep(dt); m.all(() => { if (!m.down || m.dead || m.over || m.fight) return; m.drip += dt; if (m.drip >= 6) { m.drip = 0; m.fade(); } }); if (m.over || m.fight) return;
    for (const w of m.watch) { mind(w, dt); if (m.over || m.fight || m.asking()) return; }
    leave();
  };
  say(m.goal === 'rescue' ? 'One of ours is in that cellar. Bring them home.' : 'Take the red folder from the safe and leave the bug in its place.'); furnish(g, m); fighting(g, m); improvising(g, m); skilled(g, m); planning(g, m); household(g, m); return m;
}
