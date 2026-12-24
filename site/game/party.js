// A team in one house. The rules are written for one agent at a time; this file swaps in whichever agent is acting,
// so everything else (doors, guards, the alarm, the clock) stays shared.
import { sees } from '../vision.js';
import { AGENT } from './mission.js';
import { ready } from './abilities.js';
import { loaded } from './fight.js';

const G = ['x', 'y', 'f', 'px', 'py', 'dx', 'dy', 'path', 'then', 'next', 'moving', 'part', 'sneak', 'lamp', 'wait', 'reach', 'hid', 'pace', 'job', 'load', 'steps', 'walked', 'see', 'lit', 'flipped', 'refused'];
const M = ['hp', 'wounds', 'gun', 'rounds', 'spare', 'aid', 'spy', 'prone', 'stun', 'patch', 'drip', 'stalk', 'ask', 'coins', 'picks', 'down', 'temp', 'dead', 'load', 'uses', 'thp', 'surge', 'watching', 'aimed', 'nest', 'still', 'boost', 'intel', 'gear', 'points', 'lent', 'was', 'sooty', 'been', 'dressed', 'tied', 'fatal', 'knives', 'pocket'];
const F = ['mine', 'map', 'before', 'hidden'], W = ['held', 'low', 'lost'];
export const MAX = 4;

export function party(g, m, sheets) {
  const agents = [], n = g.map.w * g.map.h, floors = g.map.floors; let cur = 0; m.cur = 0; m.agents = agents;
  const save = () => { const a = agents[cur]; for (const k of G) a.g[k] = g[k]; for (const k of M) a.m[k] = m[k]; a.fight = m.fight; if (m.fight) for (const k of F) a.f[k] = m.fight[k]; m.watch.forEach((w, i) => { for (const k of W) a.w[i][k] = w[k]; }); };
  const load = i => { const a = agents[i]; cur = m.cur = i; for (const k of G) g[k] = a.g[k]; for (const k of M) m[k] = a.m[k]; if (m.fight) { const same = a.fight === m.fight; for (const k of F) m.fight[k] = same ? a.f[k] : k === 'hidden' ? false : null; } m.watch.forEach((w, j) => { for (const k of W) w[k] = a.w[j][k]; }); for (const k in AGENT) delete AGENT[k]; Object.assign(AGENT, a.sheet); g.nv = 'Night-vision goggles' in (m.gear || {}); };
  const use = i => { if (i === cur) return; save(); load(i); };
  const run = (i, f) => { const was = cur; use(i); try { return f(); } finally { use(was); } };
  const p = { agents, use, run, sync: save, me: 0, get cur() { return cur; } };
  const down = i => (i === cur ? m.down : agents[i].m.down);
  // each: everyone on their feet and still connected. all: everyone, the downed and the absent too.
  m.each = f => { const was = cur; for (let i = 0; i < agents.length; i++) if (!agents[i].away && !down(i)) { use(i); f(i); } use(was); };
  m.all = f => { const was = cur; for (let i = 0; i < agents.length; i++) { use(i); f(i); } use(was); };
  p.add = sheet => {
    const i = agents.length; if (i >= MAX) return -1; const held = !!sheet.captive && m.night; if (i) { save(); if (!held) m.recruit(); agents.forEach(a => { while (a.w.length < m.watch.length) a.w.push({ held: null, low: false, lost: 0 }); }); }
    const [x, y] = held ? m.night.cell.slice(1) : g.map.start[i]; agents.push({ sheet, away: false, hold: null, g: { x, y, f: held ? 2 : 0, px: x, py: y, dx: 0, dy: -1, path: [], then: null, next: null, moving: false, part: 0, sneak: false, lamp: false, wait: 0, reach: 0, hid: null, pace: 0, job: null, load: false, steps: 0, walked: 0, see: floors.map(() => new Uint8Array(n)), lit: 0, flipped: 0, refused: false },
      m: { hp: sheet.hp, wounds: [], ...loaded(sheet, held), pocket: [], spare: held ? 0 : 2, fatal: false, tied: !!held, aid: sheet.medkit ? 5 : 3, spy: sheet.sp, prone: false, stun: false, patch: 0, drip: 0, stalk: null, ask: null, coins: sheet.coins, picks: sheet.spares, down: !!held, temp: 0, dead: false, load: null, sooty: false, been: false, dressed: false, ...ready(sheet) }, f: { mine: null, map: null, before: null, hidden: false }, fight: null, w: m.watch.map(() => ({ held: null, low: false, lost: 0 })) });
    if (i) run(i, () => m.tied || g.look()); else { load(0); g.look(); } if (m.fight && m.fight.side === 'players') run(i, () => { m.fight.mine = { act: 1, bonus: 1, move: Math.floor(sheet.speed), steps: g.steps }; }); m.news++; return i;
  };
  p.leave = (i, away) => { const a = agents[i]; if (!a || a.away === away) return; a.away = away; a.hold = null; if (away && m.paused === i) m.paused = null; run(i, () => { if (away) { m.ask = null; m.stalk = null; g.path = g.path.slice(0, +g.moving); g.job = null; if (m.load) { m.load = null; g.load = false; } if (m.fight) m.fight.mine = null; } }); m.news++; };
  g.lamps = () => agents.map((a, i) => (i === cur ? g : a.g)).filter((q, i) => q.lamp && !agents[i].away);
  m.haul = i => { const q = agents[i].g; q.x = g.x; q.y = g.y; q.f = g.f; q.px = g.px; q.py = g.py; q.path = []; q.moving = false; };
  m.med = () => AGENT.med;

  // Which agent a guard is dealing with: whoever he can see, then whoever is nearest.
  m.focus = w => {
    save(); let best = -1, low = 1e9; const lit = m.fight && w.aware;
    agents.forEach((a, i) => { if (a.away || a.m.down) return; const q = a.g, far = Math.hypot(q.px - w.px, q.py - w.py) + (q.f === w.f ? 0 : 40), seen = q.f === w.f && !(q.hid && !q.hid.seen) && (w.cells.has(q.y * g.map.w + q.x) || (lit && far < 40 && sees(g.eye(), w, q.x, q.y, q.f))), s = far + (seen ? 0 : 100) - (w.foc === i ? 1.5 : 0); if (s < low) { low = s; best = i; } });
    if (best >= 0) { w.foc = best; use(best); }
  };

  // Everyone sees what anyone sees. Radios are part of the kit.
  let key = '', drawn = -1; g.team = floors.map(() => new Uint8Array(n));
  p.sight = force => {
    save(); const now = JSON.stringify([Object.keys(g.open), [...g.dark], agents.map(a => (a.g.lamp && !a.away ? [a.g.x, a.g.y, a.g.f] : 0))]); if (now !== key || force) { key = now; m.all(() => m.tied || g.look()); }
    if (drawn === g.changed && !force) return; drawn = g.changed; save(); g.team.forEach((t, k) => { t.fill(0); for (const a of agents) { if (a.away || a.m.tied) continue; const s = a.g.see[k]; for (let i = 0; i < n; i++) if (s[i] > t[i]) t[i] = s[i]; } });
  };
  const nudge = a => { const [u, v] = a.hold; if (!g.moving && (!m.fight || (m.myTurn() && m.fight.mine.move > 0))) g.nudge(u, v); };
  p.frozen = () => !!m.scene || !m.fight && m.asking();
  p.tick = dt => { // on the host only
    if (m.over) return; if (m.scene) { m.sceneCheck(); p.sight(); use(p.me); return; } const stop = p.frozen(); if (!stop) m.each(i => { if (m.ask || m.over) return; if (agents[i].hold) nudge(agents[i]); g.tick(dt); if (!m.fight) { if (g.moving) { m.still = 0; m.aimed = false; m.nest = false; } else m.still += dt; } m.watchPlan(); });
    m.tick(dt); if (!stop) { if (m.reveal > 0) m.reveal -= dt; m.planTick(dt); m.checkPlan(); } p.sight(); use(p.me);
  };
  sheets.forEach(s => p.add(s)); use(0); p.sight(true); return p;
}
