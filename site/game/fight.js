// Fighting: 2-second rounds, turns for everyone on the site, and the handbook's attack, impact and bleeding rules.
import { sees, light } from '../vision.js';
import { impact } from '../rules.js'; // the table's own wound rules
import { AGENT } from './mission.js';
import { ready, is } from './abilities.js';
import { bonusOf } from './improvise.js';
import { ITEMS } from './kit.js';

// Rounds each way of firing uses. Burst rolls with disadvantage and adds a die; full auto rolls damage twice and keeps the higher.
const MODES = { Bolt: { cost: 1, t: 'one round' }, Semi: { cost: 2, t: 'two rounds' }, Burst: { cost: 3, t: 'three rounds, disadvantage, more damage', as: 'burst' }, Full: { cost: 5, t: 'five rounds, better damage', as: 'full auto' } };
// Three noise levels. Silent: blades, fists and anything thrown. Quiet: suppressed, heard within 5 yards. Loud: the whole house.
export const GUNS = Object.fromEntries(Object.entries(ITEMS).filter(([, q]) => q.modes?.length).map(([n, q]) => [n, { ...q, n, cost: MODES[q.modes[0]].cost, heard: q.quiet ? 5 : 999 }])), NONE = { n: 'No gun', cost: 1, mag: 0, heard: 0, near: 0, modes: [], dice: [1, 6], stat: 'DEX' };
const KNIFE = { n: 'Knife', dice: [1, 6], stat: 'STR or DEX', cuts: 1 }, FISTS = { n: 'Fists', dice: [1, 4], stat: 'STR' };
export const kitOf = q => q.kit || { guns: ['Suppressed pistol', 'Glock 17'], melee: 'Knife', armor: '', gear: {} }; // agents who don't come from the station carry the standard bag
export const blade = q => { const n = kitOf(q).melee, w = n === 'Knife' ? KNIFE : ITEMS[n]; return n === 'Brass knuckles' ? { n, dice: [2, 4], stat: 'STR' } : w?.cuts ? { ...w, n } : FISTS; };
export const loaded = (sheet, empty) => { const k = kitOf(sheet); return { gun: sheet.kit ? k.guns.find(n => GUNS[n].quiet) || k.guns[0] || '' : k.guns[0], rounds: Object.fromEntries(k.guns.map(n => [n, empty ? 0 : GUNS[n].mag])), knives: k.melee === 'Throwing knives' && !empty ? 3 : 0 }; };
export function fighting(g, m) {
  const { map } = g, { say, die, cap } = m, d6 = () => 1 + Math.floor(m.rand() * 6), throwDice = ([n, s]) => { let t = 0; while (n-- > 0) t += 1 + Math.floor(m.rand() * s); return t; };
  const modOf = q => (q.stat === 'STR' ? AGENT.mods[0] : q.stat === 'DEX' ? AGENT.mods[1] : Math.max(AGENT.mods[0], AGENT.mods[1])), HIT = (q = gun()) => modOf(q) + AGENT.pb, gun = () => GUNS[m.gun] || NONE, left = () => m.rounds[m.gun] || 0;
  Object.assign(m, { hp: AGENT.hp, wounds: [], ...loaded(AGENT), spare: 2, aid: 3, spy: 3, prone: false, fx: [], fight: null, calm: 0, drip: 0 });
  const guards = () => m.watch.filter(w => w.kind === 'guard'), up = () => guards().filter(w => !w.out); m.arm = w => Object.assign(w, { hp: 8, ac: 12, wounds: [], taser: 1, trip: 0 }); guards().forEach(m.arm); Object.assign(m, ready(AGENT));
  const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), eyes = w => w.f === g.f && !w.grip && !g.hid && !m.smoky(w.x, w.y, g.x, g.y, g.f) && sees(g.eye(), w, g.x, g.y, g.f) && (light(g.eye(), g.x, g.y, g.f) > 1 || far(w, g) <= 14);
  const mineSee = w => w.f === g.f && ('Rebreather' in m.gear || !m.smoky(w.x, w.y, g.x, g.y, g.f)) && !!sees(g.eye(), g, w.x, w.y, w.f);
  // Half cover: something waist-high or a window right in front of the target, on the line of fire
  const half = (from, to) => map.floors[to.f].walls.some(q => { if (q.t !== 'low' && q.t !== 'window') return false; const [a, b, c, d] = q.p; for (let i = 0; i <= 20; i++) { const t = 0.55 + 0.45 * i / 20, x = from.x + 0.5 + (to.x - from.x) * t, y = from.y + 0.5 + (to.y - from.y) * t; if (Math.hypot(x - to.x - 0.5, y - to.y - 0.5) < 1.9 && x >= a - 0.08 && x <= c + 0.08 && y >= b - 0.08 && y <= d + 0.08) return true; } return false; });
  const pop = (who, t, c) => m.fx.push({ k: 'text', x: who.px, y: who.py, f: who.f, t: 1.3, s: t, c }), tracer = (a, b, hit) => m.fx.push({ k: 'shot', a: { x: a.px, y: a.py }, b: { x: b.px, y: b.py }, f: a.f, t: 0.22, hit });

  // ---- one attack, either way round. Returns what happened.
  function attack({ label, foe, hit, ac, mod, edge, gun, cuts, mook, plain, crits = true, dice = [1, 6], twice }) {
    let note = '', deadeye = false; if (!foe) { if (m.nest) edge = Math.min(1, (edge || 0) + 1); if (m.boost) { m.boost = false; const b = 1 + Math.floor(m.rand() * 4); hit += b; note = ` (Command Presence +${b})`; } if (cuts && m.surge > 0) mod += 2; if (gun && m.aimed && !plain) { m.aimed = false; deadeye = m.uses.deadeye > 0; } }
    const a = die(), b = edge ? die() : a, d = edge > 0 ? Math.max(a, b) : edge < 0 ? Math.min(a, b) : a, total = d + hit, ok = d === 20 || (d !== 1 && total >= ac), text = `${edge ? `${a} and ${b}, keep ${d},` : d} + ${hit} = ${total}${note}`;
    const shown = { who: foe ? cap(foe) : 'You', label, dice: edge ? [a, b] : [a], keep: d, mod: hit, total, secret: !!foe, ok }; m.show(shown);
    if (!ok) return { ok, text }; const crit = crits && d === 20, sum = (twice ? Math.max(throwDice(dice), throwDice(dice)) : throwDice(dice)) + (crit ? throwDice(dice) : 0); let where = d6(), r = impact({ hit: where, sum, gun, cuts }, mod, { mook }); if (deadeye) { m.uses.deadeye--; const w2 = d6(), r2 = impact({ hit: w2, sum, gun, cuts }, mod, { mook }); if (w2 === 6 || (where !== 6 && r2.dmg > r.dmg)) { where = w2; r = r2; } if (where === 6) r.kill = true; say('Deadeye Shot.', 'good'); }
    if (where === 6 && !gun) { r.kill = true; } if (label !== 'taser' && !plain) { shown.impact = where; shown.result = `${r.name}, ${r.dmg}`; } return { ok, text, crit, where, sum, ...r, bleed: r.bleed ? 1 + Math.floor(m.rand() * r.bleed) : 0 };
  }
  function drop(w, how) { w.out = how; w.mode = 'out'; w.path = []; w.moving = false; w.px = w.x; w.py = w.y; w.cells.clear(); w.aware = false; lay(w); m.news++; if (m.fight) nerve(); }
  // A body on the floor is something the other guard can find.
  const lay = w => { if (w.stowed) return m.odd.delete('body ' + w.n); m.odd.set('body ' + w.n, { f: w.f, at: [[w.x, w.y]], say: 'Man down!', body: true, fix: () => { if (m.alarm.alarm < 2) m.alarm = { ...m.alarm, alarm: 2, slips: 0 }; say('“Intruder in the house!” The call goes out. Alarm: Alert', 'bad'); m.odd.delete('body ' + w.n); } }); };
  function nerve() { const left = up(); if (left.length !== 1 || left[0].tested || !left[0].aware) return; const w = left[0]; w.tested = true; if (die() >= 12) return; say(`${cap(w)} sees he’s alone. He drops his gun and puts his hands up.`, 'good'); w.out = 'gave up'; w.mode = 'out'; w.path = []; w.aware = false; w.cells.clear(); }
  function wound(w, r, verb) {
    w.hp -= r.dmg; if (r.bleed) w.wounds.push(r.bleed); const dead = r.kill || w.hp <= 0; pop(w, r.kill ? 'Down!' : `-${r.dmg}`, '#ffd9a0');
    say(`${verb}${r.crit ? ', a critical hit' : ''}: ${r.name}, ${r.dmg} damage.${dead ? ` ${cap(w)} is down.` : r.bleed ? ' He’s bleeding.' : ''}`, 'good'); if (dead) drop(w, r.soft ? 'out cold' : 'dead');
  }
  const worn = () => ITEMS[AGENT.kit ? AGENT.kit.armor : 'Kevlar vest' in m.gear ? 'Kevlar vest' : '']; // what they're wearing, if anything
  m.armor = () => { const a = worn(); return Math.max(AGENT.ac, a ? a.ac + Math.min(a.dex, AGENT.mods[1]) : 0) + (AGENT.kit?.shield ? 2 : 0); };
  function hurt(n, why) { if (m.tech?.by === (m.cur || 0) && n > 0) m.techEnd(); m.hp = Math.max(0, m.hp - n); m.news++; if (m.hp > 0) return;
    if (!m.down) { say(`${why} You’re down.`, 'bad'); m.down = true; m.temp = AGENT.downMax ?? AGENT.ac; g.path = g.path.slice(0, +g.moving); g.job = null; g.then = null; g.hid = null; m.ask = null; m.stalk = null; if (m.load) { m.load = null; g.load = false; } if (F()) F().mine = null; }
    let standing = 0; m.each(() => { if (!m.down) standing++; }); if (standing) return; const alone = !m.agents || m.agents.length < 2; m.fight = null; m.end('Downed', m.night ? (alone ? (m.fatal ? 'A shot to the head. The last thing you hear is Harker, swearing in three languages.' : 'You wake up in handcuffs.') : 'The whole team is down.') : alone ? 'You’re bleeding out with no teammate to reach you. In co-op, this is where someone comes to drag you out.' : 'The whole team is down.'); }

  // Someone who's down has temporary HP equal to their AC, and dies when it runs out.
  const fade = () => { if (!m.down || m.dead || !m.wounds.length) return; m.temp -= m.wounds.reduce((a, b) => a + b, 0); m.news++; if (m.temp <= 0) { m.temp = 0; m.dead = true; say('You’re gone. There’s nothing anyone can do.', 'bad'); } };
  m.fade = fade;
  // ---- rounds. Two sides, players and guards. Everyone on a side acts at the same time, and nobody moves on the other side's turn.
  // Quiet rounds run while a guard could notice you. They become a fight once someone does, and end when nobody has a line to you.
  const F = () => m.fight, other = { players: 'guards', guards: 'players' };
  const settle = w => { if (w) { w.aware = true; w.goal = { x: g.x, y: g.y, f: g.f }; w.path = w.path.slice(0, +w.moving); } g.next = null; g.then = null; m.stalk = null; };
  m.begin = w => { // quietly: you stop where you are, and your side goes first
    if (m.over || F()) return; m.each(() => { settle(null); g.halt(); }); m.fight = { quiet: true, first: 'players', side: null, round: 1, wait: 0, blind: 0, hidden: false, seen: true, mine: null, ons: [], best: {} }; m.each(() => { g.pace = g.sneak ? 3.6 : 5; }); say(`${cap(w)} is close. Everyone’s in rounds until he can’t see any of you.`); turn('players');
  };
  m.start = (w, why, first, sneak) => {
    if (!m.over && (!F() || F().quiet)) m.each(() => { if (is('Sharpshooter', 2) && m.still >= 2 && !up().some(q => q !== w && m.inView(q))) m.nest = true; }); const talked = !!F()?.quiet; // openly: everyone rolls, and the side with the best roll goes first
    if (m.over) return; settle(w); if (F() && !F().quiet) return; if (why) say(why, 'bad'); m.each(() => { settle(null); g.job = null; m.ask = null; g.path = g.path.slice(0, +g.moving); });
    // Everyone rolls d20 + DEX. Anyone caught off guard is Surprised, and keeps the lower of two dice.
    const throwOne = (o, bonus, surprised) => { const a = die(), b = surprised ? die() : a; return { ...o, dice: surprised ? [a, b] : [a], keep: Math.min(a, b), mod: bonus, init: Math.min(a, b) + bonus, surprised }; };
    const team = []; m.each(() => team.push(throwOne({ i: m.cur || 0 }, talked && is('Faceman', 2) ? Math.max(AGENT.mods[1], AGENT.mods[5]) : AGENT.mods[1], false))); const order = [...team, ...up().map(q => throwOne({ w: m.watch.indexOf(q) }, 2, q === w ? !!sneak : !q.aware))].sort((a, b) => b.init - a.init || (a.w ?? -1) - (b.w ?? -1)), best = { players: Math.max(...team.map(o => o.init)), guards: Math.max(...order.filter(o => o.w !== undefined).map(o => o.init)) };
    const side = first ? 'guards' : best.players >= best.guards ? 'players' : 'guards'; m.all(() => guards().forEach(q => { if (q.aware) q.held = null; })); m.rolled = { order, side, why: first ? 'He already has hold of you.' : `Best roll: ${Math.max(best.players, best.guards)}.` };
    m.fight = { quiet: false, first: side, side: null, round: F()?.round || 1, wait: 0.5, blind: 0, hidden: false, seen: true, mine: null, ons: [], best }; m.each(() => { g.pace = 7; }); say(`Fight! ${side === 'players' ? 'Your side goes' : 'The guards go'} first.`); m.news++;
  };
  function stop(text) { m.fight = null; m.all(() => { g.pace = 0; if (!m.down) g.path = g.path.slice(0, +g.moving); }); if (text) say(text, 'good'); up().forEach(w => { if (w.aware) { w.mode = 'hunt'; w.stay = 0; w.hold = 0.5; w.next = w.next || []; } w.aware = false; }); m.news++; }
  m.myTurn = () => !!F()?.mine; m.reachable = () => (F()?.mine && !g.moving && !g.path.length ? (F().map ||= g.within(F().mine.move)) : null);
  const stride = () => Math.floor(AGENT.speed * (F()?.quiet && g.sneak ? 0.5 : 1) * (m.prone ? 0.5 : 1) * (g.load ? 0.5 : 1)); // sneaking past someone is half speed
  m.setSneak = on => { if (g.sneak === on) return; const before = stride(); g.sneak = on; const q = F()?.mine; if (q && F().quiet) { q.move = Math.max(0, q.move + stride() - before); F().map = null; g.pace = on ? 3.6 : 5; } m.news++; };
  const anyLine = () => { let a = false; m.each(() => { a ||= up().some(w => m.line(w)); }); return a; };
  function turn(side) { // hand the turn to one side
    const f = F(); f.side = side; m.all(() => { f.mine = null; f.map = null; f.before = null; }); f.wait = f.quiet ? 0.15 : 0.45; f.ons = []; m.news++;
    if (side === 'players') { for (const w of m.watch) w.charm = null; m.each(() => { m.watching = false; if (m.surge > 0) m.surge--; if (m.stun) { m.stun = false; f.wait = 0.9; return say('You’re stunned and lose your turn.', 'bad'); } f.mine = { act: 1, bonus: 1, move: stride(), steps: g.steps }; }); return; }
    f.ons = up().map((w, i) => ({ w, step: 0, t: 0, pause: i * 0.35 })); m.watch.filter(w => w.kind !== 'guard' && !w.out && !w.away).forEach(w => f.ons.push({ w, step: 0, t: 0, pause: 0 }));
    // Anyone who caught a failed roll and still has you in sight makes you out now.
    if (f.quiet) m.each(() => { if (F() !== f) return; for (const w of up()) if (w.held === 'failed' && (m.inView(w) || (m.line(w) && w.mode === 'check'))) return m.spotted(w); });
  }
  function done() { // the side is finished: end the round if both have gone, and see whether anyone still cares
    const f = F(); if (f.side !== f.first) {
      f.round++; m.time -= 2; m.wane(2); m.all(fade); m.each(() => { if (!F() || !m.wounds.length || m.down) return; const n = m.wounds.reduce((a, b) => a + b, 0); pop(g, `-${n}`, '#ff6a5a'); hurt(n, `Your wounds bleed for ${n}.`); }); if (!F()) return;
      for (const w of up()) if (w.wounds.length) { const n = w.wounds.reduce((a, b) => a + b, 0); w.hp -= n; pop(w, `-${n}`, '#ffd9a0'); if (w.hp <= 0) { say(`${cap(w)} collapses from his wounds.`, 'good'); drop(w, 'dead'); } }
      f.blind = f.seen ? 0 : f.blind + 1; f.seen = false; m.sound(2); if (m.time <= 0) return m.end('Failed', 'The ten minutes are up.');
    }
    if (f.quiet) { if (!anyLine()) return stop('Nobody can see you. Back to real time.'); } else { if (!up().some(w => w.aware)) return stop('It’s over. Nobody left is looking for you.'); if (f.blind >= 2) return stop('You’ve lost them, for now.'); }
    turn(other[f.side]);
  }
  m.endTurn = () => { if (!m.myTurn() || g.moving) return; g.path = []; g.then = null; F().mine = null; F().wait = 0.2; m.news++; };
  m.spend = t => { const q = F()?.mine; if (!q) { say('Wait for your side’s turn.'); return false; } if (!q.act) { say('You’ve used your action this turn.', 'bad'); return false; } F().before = { ...q }; q.act = 0; if (t >= 3) { q.bonus = 0; q.move = 0; F().map = null; say('That takes your whole turn.'); } m.news++; return true; };
  m.refund = () => { const f = F(); if (f?.mine && f.before) { Object.assign(f.mine, { act: f.before.act, bonus: f.before.bonus, move: f.before.move }); f.map = null; f.before = null; } };
  const bonus = () => { const q = F()?.mine; if (!q) return false; if (!q.bonus) { say('You’ve used your bonus action this turn.', 'bad'); return false; } q.bonus = 0; m.news++; return true; };

  // ---- one guard's part of the guards' turn. If he knows about you: radio first, then draw, then shoot from behind something if he can.
  function guardTurn(o, dt) {
    const f = F(), w = o.w; m.focus(w); o.t += dt; if (w.moving && !w.path.length) { w.moving = false; w.px = w.x; w.py = w.y; } if (w.out || m.over) { o.over = true; return; } if (w.grip) { o.over = true; return m.struggle(w); }
    if (!w.aware) { // two seconds of whatever he was doing
      if (o.t > 1) { if (w.kind !== 'camera' && w.moving) m.toward(w, { x: w.path[0][0], y: w.path[0][1], f: w.f }, dt, 4); if (!w.moving) o.over = true; return; }
      if (f.quiet || w.kind !== 'guard') return m.mind(w, dt * 2); m.patrol(w, dt * 2); if (F() !== f || m.over) return; w.ang += Math.max(-0.2, Math.min(0.2, m.wrap(w.want - w.ang))); m.aim(w); m.each(() => { if (!w.aware && m.inView(w) && w.held !== 'passed') { w.aware = true; w.goal = { x: g.x, y: g.y, f: g.f }; o.over = true; say(`${cap(w)} sees you.`, 'bad'); } }); return;
    }
    if (w.trip > 0) { w.trip = 0; say(`${cap(w)} is getting back to his feet.`); o.over = true; return; }
    const see = eyes(w), facing = () => { w.ang = w.want = Math.atan2(g.y - w.y, g.x - w.x); };
    if (see) { if (f.hidden) { f.hidden = false; say(`${cap(w)} picks you out.`, 'bad'); } f.seen = true; w.goal = { x: g.x, y: g.y, f: g.f }; } else if (!f.hidden && w.f === g.f && far(w, g) < 9) w.goal = { x: g.x, y: g.y, f: g.f };
    if (o.step === 0) {
      o.step = 1; o.move = 15; if ((m.jam || m.hush > 0) && m.alarm.alarm < 2 && !w.mute) { if (!(m.hush > 0)) m.jam--; w.mute = true; o.acted = true; say(`${cap(w)} shouts into a dead radio.`, 'good'); } if (m.alarm.alarm < 2 && !w.mute) { o.acted = true; m.alarm = { ...m.alarm, alarm: 2, slips: 0 }; say(`${cap(w)} gets on the radio. Alarm: Alert`, 'bad'); up().forEach(q => { if (!q.aware) { q.aware = true; q.goal = { ...w.goal }; q.path = q.path.slice(0, +q.moving); } }); }
      w.mute = false; if (!w.moving) w.path = []; if (see) { facing(); if (!half(g, w)) { const spots = []; for (let k = 0; k < 14; k++) { const x = w.x + Math.floor(m.rand() * 9) - 4, y = w.y + Math.floor(m.rand() * 9) - 4, q = { x, y, f: w.f }; if (g.isFree(w.f, x, y) && !(x === g.x && y === g.y) && !up().some(p => p !== w && p.x === x && p.y === y && p.f === w.f) && far(q, g) > 2 && half(g, q) && sees(g.eye(), q, g.x, g.y, g.f)) spots.push(q); } for (const q of spots) { const p = g.path2(w.f, w.x, w.y, q.x, q.y); if (p && p.length <= 7) { w.path = p; break; } } } }
      return;
    }
    if (o.step === 1) { // move, if there's a reason to
      if (w.path.length || w.moving || (!see && o.move > 0 && !(w.x === w.goal.x && w.y === w.goal.y && w.f === w.goal.f))) { const was = `${w.x},${w.y},${w.f}`, there = m.toward(w, !see || !w.path.length ? w.goal : { x: w.path.at(-1)[0], y: w.path.at(-1)[1], f: w.f }, dt, 6); if (`${w.x},${w.y},${w.f}` !== was) { o.move--; if (eyes(w) && !see) w.path = []; if (o.move <= 0) w.path = []; } if (there || (!w.path.length && !w.moving)) o.still = (o.still || 0) + 1; if ((o.still || 0) < 2 && o.t < 4) return; }
      if (w.moving) return; w.path = []; o.step = 2; o.t = 0; return;
    }
    if (o.step === 2 && o.t > 0.25) {
      o.step = 3; o.t = 0; if (o.acted) return; if (!see) { if (w.x === w.goal.x && w.y === w.goal.y && w.f === w.goal.f) { if (w.next?.length) w.goal = w.next.shift(); say(`${cap(w)} is searching for you.`); } return; } facing(); if (m.cover(w)) { o.over = true; return; } w.gun = 0.5;
      const cover = half(w, g) ? 2 : 0, away = far(w, g), edge = m.prone && away > 2 ? -1 : 0; tracer(w, g, false); const shot = m.fx.at(-1);
      if (w.taser && away <= 5) { w.taser = 0; const r = attack({ foe: w, label: 'taser', hit: 1, ac: m.armor() + cover, edge, mod: 0 }); if (!r.ok) return say(`${cap(w)} fires his taser and misses.`); const s = m.roll('DEX save', AGENT.mods[1] + (AGENT.saves.includes(1) ? AGENT.pb : 0)); if (s.total >= 13 && s.d !== 1) return say(`The taser hits. ${s.text}. You shake it off.`, 'good'); m.stun = true; pop(g, 'Stunned', '#ffe27a'); return say(`The taser hits. ${s.text}. You’re stunned.`, 'bad'); }
      m.noise(w.x, w.y, w.f, 60); const r = attack({ foe: w, label: 'Glock 17', hit: 2, ac: m.armor() + cover, edge, mod: 2, gun: true, dice: GUNS['Glock 17'].dice }); if (!r.ok) return say(`${cap(w)} shoots and misses${cover ? '. Your cover helps' : ''}.`);
      if (worn()?.torso && (r.where === 4 || r.where === 5)) r.bleed = 0; if (r.bleed) m.wounds.push(r.bleed); shot.hit = true; r.dmg = m.soften(r, r.where); if (r.where === 6 && r.dmg >= m.hp && !m.down) m.fatal = true; pop(g, `-${r.dmg}`, '#ff6a5a'); say(`${cap(w)} shoots you: ${r.name}, ${r.dmg} damage.${r.bleed ? ' You’re bleeding.' : ''}`, 'bad'); hurt(r.dmg, ''); return;
    }
    if (o.step === 3 && o.t > 0.55) o.over = true;
  }
  m.fightTick = dt => {
    for (const w of up()) if (w.moving && !w.path.length) { w.moving = false; w.px = w.x; w.py = w.y; } // stopped mid-step
    const f = F(); let busy = false, open = false, going = false, asked = false;
    m.each(() => { // each player on their own, all at the same time
      if (F() !== f || m.over) return; if (m.ask) { asked = busy = open = true; return; }
      if (f.mine) {
        const n = g.steps - f.mine.steps; if (n) { f.mine.steps = g.steps; f.mine.move -= n; f.map = null; m.nest = false; m.aimed = false; m.news++; if (f.mine.move <= 0 && g.path.length) { g.path = g.path.slice(0, +g.moving); g.then = null; g.next = null; } }
        if (f.quiet) for (const w of m.watch) { if (w.out) continue; if (w.stamp !== g.changed + ':' + w.x + ',' + w.y + ',' + w.f) m.aim(w); m.notice(w, dt); if (m.ask || F() !== f || m.over) break; }
        if (F() !== f) return; open = true; if (g.path.length || g.then) going = true; if (m.ask) asked = true;
      }
      m.carry(); if (g.job || g.moving) busy = true;
    });
    if (F() !== f || m.over) return; if (busy && f.side !== 'guards') return; if (asked) return; if (f.wait > 0) { f.wait -= dt; return; }
    if (f.side === null) { if (guards().some(w => w.moving && !w.out)) { guards().forEach(w => { if (w.moving) { w.path = w.path.slice(0, 1); m.toward(w, { x: w.path[0][0], y: w.path[0][1], f: w.f }, dt, 4); } }); return; } return turn(f.first); }
    if (f.side === 'players') { if (f.quiet && !going && !anyLine()) return stop('Nobody can see you. Back to real time.'); return open ? undefined : done(); }
    if (f.ons.some(o => !o.over)) { for (const o of f.ons) { if (o.pause > 0) { o.pause -= dt; continue; } if (!o.over) guardTurn(o, dt); if (F() !== f || m.over || m.asking()) return; } return; }
    done();
  };


  // ---- what you can do to a guard
  const beside = w => w.f === g.f && Math.max(Math.abs(w.x - g.x), Math.abs(w.y - g.y)) <= 1 && mineSee(w), unaware = w => !w.aware && w.mode !== 'hunt';
  function shoot(w, sure, how) {
    if (!F() && g.moving) g.halt();
    const q = gun(), way = q.modes.includes(how) ? how : q.modes[0], uses = MODES[way]?.cost || 1, inFight = !!F(); if (inFight && !F().mine) return say('Wait for your turn.'); if (g.moving) return; if (!mineSee(w)) return say('You can’t see him from here.', 'bad'); if (left() < uses) return say('Click. Empty. Reload first.', 'bad'); if (sure && m.spy < 2) return;
    if (inFight && !m.spend(0)) return; if (sure) m.spy -= 2; m.rounds[m.gun] -= uses; g.face(w.x - g.x, w.y - g.y); g.reach = 0.35; const fresh = unaware(w), away = far(w, g), cover = half(g, w) ? 2 : 0, plus = (fresh || (inFight && F().hidden) ? 1 : 0) - (away > q.near ? 1 : 0) - (way === 'Burst' ? 1 : 0);
    const r = attack({ label: sure ? 'Perfect Shot' : q.n, hit: sure ? 99 : HIT(), ac: Math.max(10, w.ac - (q.ap ? 2 : 0)) + cover, edge: Math.sign(plus), mod: modOf(q), gun: true, mook: true, dice: way === 'Burst' ? [q.dice[0] + 1, q.dice[1]] : q.dice, twice: way === 'Full' }); tracer(g, w, r.ok); if (inFight) F().hidden = false;
    if (r.ok) { wound(w, r, sure ? 'Perfect Shot' : `${q.n}: ${r.text}`); const o = q.spread && up().find(o => o !== w && o.f === w.f && far(o, w) <= 2 && mineSee(o)); if (o) { const k = impact({ hit: d6(), sum: r.sum, gun: true }, modOf(q), { mook: true }); wound(o, { ...k, bleed: k.bleed ? d6() : 0 }, 'The spread catches him too'); if (!o.out) o.aware = true; } } else say(`${q.n}: ${r.text}. You miss${cover ? ', he’s behind cover' : ''}.`, 'bad'); loud(q); if (!w.out) m.start(w, inFight ? '' : `${cap(w)} knows you’re here.`, false, fresh); else if (!inFight) for (const o of up()) if (eyes(o) && m.inView(o)) m.start(o, `${cap(o)} saw that!`);
  }
  m.snap = w => { const q = gun(); if (left() < q.cost) return say('Click. Empty.', 'bad'); m.rounds[m.gun] -= q.cost; g.face(w.x - g.x, w.y - g.y); g.reach = 0.35; const r = attack({ label: `Overwatch, ${q.n}`, hit: HIT(), ac: w.ac + (half(g, w) ? 2 : 0), edge: 0, mod: modOf(q), gun: true, mook: true, dice: q.dice }); tracer(g, w, r.ok); if (r.ok) wound(w, r, `Overwatch: ${r.text}`); else say(`Overwatch: ${r.text}. You miss.`, 'bad'); loud(q); };
  function loud(q) { if (q.heard > 99 && !up().some(o => !(o.deaf > 0))) return; if (q.heard > 99) { if (m.alarm.alarm < 2) { m.alarm = { ...m.alarm, alarm: 2, slips: 0 }; say('Everyone heard that. Alarm: Alert', 'bad'); } up().forEach(o => { if (!o.aware && !(o.deaf > 0)) { if (F()) { o.aware = true; o.goal = { x: g.x, y: g.y, f: g.f }; } else m.check(o, g.x, g.y, g.f, 2); } }); for (const o of m.watch) if (o.kind === 'civ' && !o.out && !o.away && !(o.told > m.alarm.alarm)) { o.told = 9; m.scare(o); } } else for (const o of up()) if (unaware(o) && !(o.deaf > 0) && o.f === g.f && far(o, g) <= q.heard) { m.slip(); m.check(o, g.x, g.y, g.f); } }
  const strike = (w, b, edge) => { const r = attack({ label: b.n, hit: HIT(b), ac: w.ac, edge, mod: modOf(b), cuts: !!b.cuts, dice: b.dice }); return { ...r, soft: !b.cuts }; };
  // Silent, and it comes back: search whoever it's stuck in
  function hurl(w) {
    if (!F() && g.moving) g.halt(); const inFight = !!F(); if (inFight && !F().mine) return say('Wait for your turn.'); if (g.moving || m.knives < 1) return; if (!mineSee(w)) return say('You can’t see him from here.', 'bad'); if (inFight && !m.spend(0)) return;
    m.knives--; w.stuck = (w.stuck || 0) + 1; g.face(w.x - g.x, w.y - g.y); g.reach = 0.35; const b = { ...ITEMS['Throwing knives'], n: 'Thrown knife', dice: [1, 4], cuts: 1 }, fresh = unaware(w), r = attack({ label: b.n, hit: HIT(b), ac: w.ac + (half(g, w) ? 2 : 0), edge: Math.sign((fresh || (inFight && F().hidden) ? 1 : 0) - (far(w, g) > 15 ? 1 : 0)), mod: modOf(b), cuts: true, dice: b.dice }); tracer(g, w, r.ok); if (inFight) F().hidden = false;
    if (r.ok) wound(w, r, `Thrown knife: ${r.text}`); else say(`Thrown knife: ${r.text}. It skitters across the floor.`, 'bad'); if (!w.out) m.start(w, inFight ? '' : `${cap(w)} knows you’re here.`, false, fresh); else if (!inFight) for (const o of up()) if (eyes(o) && m.inView(o)) m.start(o, `${cap(o)} saw that!`);
  }
  function choke(w) { // the garrote: silent, and only from behind
    if (!unaware(w) || (m.inView(w) && w.held !== 'passed')) return stab(w); if (F() && !m.spend(0)) return; g.face(w.x - g.x, w.y - g.y); g.reach = 0.6; const r = m.roll('Garrote, Athletics', AGENT.climb, 1); if (r.total >= die() + 1) { say(`${r.text}. It’s over before he can make a sound.`, 'good'); return drop(w, 'dead'); } say(`${r.text}. He gets a hand under the wire.`, 'bad'); w.mute = true; m.start(w, '', false, true);
  }
  function stab(w) {
    const inFight = !!F(); if (inFight && !m.spend(0)) return; g.face(w.x - g.x, w.y - g.y); g.reach = 0.35; const b = blade(AGENT), fresh = unaware(w), r = strike(w, b, fresh || (inFight && F().hidden) ? 1 : 0); if (inFight) F().hidden = false;
    if (r.ok) wound(w, r, `${b.n}: ${r.text}`); else say(`${b.n}: ${r.text}. He twists away.`, 'bad'); if (!w.out) m.start(w, '', false, fresh);
  }
  function takedown(w, now) { // the Infiltrator's Silent Takedown
    if (!unaware(w) || (m.inView(w) && !now && w.held !== 'passed')) return stab(w); if (F() && !m.spend(0)) return; g.face(w.x - g.x, w.y - g.y); g.reach = 0.6; const r = m.roll('Silent Takedown, Stealth', AGENT.stealth, 1), his = die() + [0, 2, 5, 5][m.alarm.alarm];
    if (r.total >= his) { say(`${r.text}. ${cap(w)} goes limp without a sound.`, 'good'); return drop(w, 'out cold'); } say(`${r.text}. He feels you coming.`, 'bad'); w.mute = true; if (F()) { w.aware = true; return; } const b = blade(AGENT), s = strike(w, b, 0); if (s.ok) wound(w, s, `${b.n}: ${s.text}`); if (!w.out) m.start(w, 'He can’t call out until his next turn.', false, true);
  }
  Object.assign(m, { stab, drop, get: (...a) => get(...a), bonus });
  // ---- the choice when you step into someone's view
  function shootCamera(w) { const q = gun(); m.rounds[m.gun] -= q.cost; g.face(w.x - g.x, w.y - g.y); g.reach = 0.35; const r = attack({ label: `${q.n}, at the camera`, hit: HIT(), ac: 15, edge: 0, mod: modOf(q), gun: true, plain: true }); tracer(g, w, r.ok); loud(q);
    if (!r.ok) { say(`${q.n}: ${r.text}. The camera is still running.`, 'bad'); return m.test(w); } say(`${q.n}: ${r.text}. The camera is dead. Someone will come and look.`, 'good'); m.off.camera = true; w.cells.clear(); m.sounds.push({ n: 'the dead camera', start: 'A guard’s radio crackles: “Camera’s down.”', wait: 10, left: 1, r: 60, x: w.x + 1, y: w.y + 1, f: 0 }); }
  m.choices = () => { const w = m.ask?.w; if (!w) return []; const free = !F() || F().side === 'players'; const q = gun(), b = blade(AGENT), list = [{ k: 'stealth', n: 'Roll Stealth', how: `+${AGENT.stealth}${m.stealthEdge() > 0 ? ', advantage for sneaking' : m.stealthEdge() < 0 ? ', disadvantage while walking' : AGENT.ghost ? ', no advantage while walking' : ''}` }], cam = w.kind === 'camera', close = !cam && beside(w);
    if (free && F()?.mine?.act !== 0 && left() >= q.cost && (cam || mineSee(w))) list.push({ k: 'shoot', n: cam ? 'Shoot the camera' : 'Shoot first', how: `${q.n}, +${HIT()}${cam ? '' : ', advantage'}${!cam && half(g, w) ? ', he has cover' : ''}${q.heard > 99 ? ', everyone will hear' : ''}` });
    if (close && free && F()?.mine?.act !== 0) list.push(...(AGENT.silent ? [{ k: 'takedown', n: 'Silent Takedown', how: `Stealth +${AGENT.stealth}, advantage` }] : []), { k: 'knife', n: b.cuts ? 'Use the knife' : 'Hit him', how: `+${HIT(b)}, advantage, silent` }); if (!cam && free && !m.ask.risk && is('Faceman') && F()?.mine?.act !== 0) list.push({ k: 'bluff', n: 'Bluff him', how: `Deception ${bonusOf('Deception') < 0 ? '−' : '+'}${Math.abs(bonusOf('Deception'))}, advantage` }); if (m.ask.risk) list.push({ k: 'stop', n: m.ask.risk.n, how: m.ask.risk.how }); return list; };
  m.answer = k => { const w = m.ask?.w; if (!w) return; const { risk } = m.ask; m.ask = null; m.news++; if (k === 'stop') return risk?.undo(); m.hold = true; if (k === 'stealth') return m.test(w); if (k === 'bluff') { w.held = 'passed'; return m.improvise({ guard: w }, 'bluff', 'Deception', ''); } g.halt(); if (F()?.mine) F().mine.steps = g.steps; g.job = null; m.stalk = null; if (w.kind === 'camera') { if (F() && !m.spend(0)) return; return shootCamera(w); } if (k === 'shoot') return shoot(w); if (k === 'takedown') return takedown(w, true); stab(w); };
  // Walking up to someone who moves: keep following until you're beside him.
  // Going for a guard who could see you starts rounds. From out of his sight, you follow him in real time.
  const engage = w => { if (!F() && !w.out && m.line(w)) m.begin(w); };
  const get = (w, then) => { engage(w); if (beside(w)) return then(w); if (F()) { const all = m.reachable(); let best = null; all?.forEach((k, i) => { const x = i % map.w, y = Math.floor(i / map.w); if (Math.max(Math.abs(x - w.x), Math.abs(y - w.y)) === 1 && !g.stairs.has(i) && sees(g.eye(), { x, y, f: g.f }, w.x, w.y, w.f) && (!best || k < best[0])) best = [k, x, y]; }); if (!best) return say('He’s too far away for this turn.'); return g.goDo([[best[1], best[2]]], () => then(w)); } g.walk(g.x, g.y); m.stalk = { w, then, t: 20 }; say(`Closing in on ${w.n}.`); };
  m.guardMenu = w => {
    if (w.out) return bodyMenu(w); if (w.grip) return m.gripMenu(w); const q = gun(), b = blade(AGENT), behind = unaware(w) && (!m.inView(w) || w.held === 'passed'), list = [], shot = left() >= q.cost, bits = [`+${HIT()} to hit`]; if (half(g, w)) bits.push('he has cover'); if (unaware(w) || F()?.hidden) bits.push('advantage'); bits.push(q.quiet ? 'quiet' : 'loud, everyone will hear');
    if (AGENT.silent && behind) list.push({ n: 'Silent Takedown', how: `Stealth +${AGENT.stealth}, advantage`, go: () => get(w, takedown) });
    if (kitOf(AGENT).melee === 'Garrote' && behind) list.push({ n: 'Use the garrote', how: `Athletics +${AGENT.climb}, advantage, silent`, go: () => get(w, choke) });
    if (mineSee(w) && q.mag) { list.push({ n: shot ? `Shoot him` : 'Reload', how: shot ? `${q.n}, ${bits.join(', ')}` : q.n, go: () => (shot ? shoot(w) : m.reload()) }); for (const k of q.modes.slice(1)) if (left() >= MODES[k].cost) list.push({ n: `Shoot him, ${MODES[k].as}`, how: `${q.n}, ${MODES[k].t}`, go: () => shoot(w, false, k) }); if (m.spy >= 2 && shot && F()) list.push({ n: 'Perfect Shot', how: 'automatic hit, 2 Spycraft Points', go: () => shoot(w, true) }); }
    if (m.knives > 0 && mineSee(w)) list.push({ n: 'Throw a knife', how: `+${HIT(ITEMS['Throwing knives'])} to hit, silent, ${m.knives} left`, go: () => hurl(w) });
    if (is('Faceman') && !w.aware) list.push({ n: 'Bluff him', how: 'Deception, advantage', go: () => m.improvise({ guard: w }, 'bluff', 'Deception', '') }); list.push({ n: b.cuts ? 'Use the knife' : 'Hit him', how: `${b.n}, +${HIT(b)} to hit, silent`, go: () => get(w, stab) }, m.grabs(w)); return { n: `${cap(w)}${w.hp < 8 ? ', wounded' : ''}`, list };
  };
  function bodyMenu(w) {
    if (m.load === w) { const nook = m.things.find(t => t.hide && t.f === g.f && t.spots.some(([x, y]) => x === g.x && y === g.y)); return { n: cap(w), list: [nook && { n: `Hide him ${nook.hide}`, how: 'nobody will find him', go: () => { w.stowed = true; m.load = null; g.load = false; lay(w); say(`He’s out of sight ${nook.hide}.`, 'good'); m.news++; } }, { n: 'Put him down', how: '', go: () => { m.load = null; g.load = false; lay(w); } }] }; }
    const near = []; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) if (g.isFree(w.f, w.x + u, w.y + v)) near.push([w.x + u, w.y + v]); const go = f => g.goDo(near, f) || say('You can’t get to him from here.');
    return { n: `${cap(w)}, ${w.out}`, list: [w.bare ? null : { n: 'Search him', how: 'radio, magazine, keys', go: () => go(() => m.work('Searching him', 2, () => { w.bare = true; if (w.stuck) { m.knives += w.stuck; w.stuck = 0; } m.spare++; m.radio = true; m.side = 'open'; say('You take a spare magazine, the side door key and his radio. Now you can always tell where the other guard is.', 'good'); })) }, w.out === 'gave up' ? null : { n: 'Drag him', how: is('Bruiser') ? 'full speed, then hide him' : 'half speed, then hide him', go: () => go(() => { m.load = w; g.load = !is('Bruiser'); m.news++; say('You’ve got him by the collar. Walk next to a hiding place, then click him.'); }) }] };
  }

  // ---- buttons
  m.swap = () => { const l = kitOf(AGENT).guns; if (l.length < 2) return say(l.length ? 'That’s the only gun you have.' : 'You didn’t bring a gun.'); if (F() && !bonus()) return; m.gun = l[(l.indexOf(m.gun) + 1) % l.length]; m.news++; };
  m.reload = () => { if (!gun().mag) return say('You didn’t bring a gun.'); if (m.rounds[m.gun] === GUNS[m.gun].mag) return say('It’s already full.'); if (!m.spare) return say('No spare magazines left.', 'bad'); if (F() && !bonus()) return; const go = () => { m.spare--; m.rounds[m.gun] = GUNS[m.gun].mag; say(`${GUNS[m.gun].n} reloaded.`); }; if (F()) go(); else m.work('Reloading', 1.5, go); };
  m.heal = () => { if (!m.wounds.length) return say('You’re not bleeding.'); if (!m.aid) return say('The first aid kit is empty.', 'bad'); if (F()) { if (!m.spend(0)) return; m.patch = (m.patch || 0) + 1; if (m.patch < 2) return say('You start on the bandage. One more turn of work.'); m.patch = 0; m.aid--; m.wounds = []; return say('The bleeding stops.', 'good'); } m.work('Bandaging', 4, () => { m.aid--; m.wounds = []; say('The bleeding stops.', 'good'); }); };
  m.burst = () => { if (m.spy < 1 || m.hp >= AGENT.hp) return say(m.spy ? 'You’re not hurt.' : 'No Spycraft Points left.'); if (F() && !m.spend(0)) return; m.spy--; const n = 2 + Math.floor(m.rand() * 8); m.hp = Math.min(AGENT.hp, m.hp + n); pop(g, `+${n}`, '#9fe0a8'); say(`Adrenaline Burst: you get ${n} HP back.`, 'good'); };
  m.calmly = () => !!F()?.quiet;
  const quick = () => (AGENT.quick ? bonus() : m.spend(0)); // Cunning Action: the Infiltrator dashes and hides as a bonus action
  m.dash = () => { if (quick()) { F().mine.move += stride(); F().map = null; say(AGENT.quick ? 'Cunning Action: Dash.' : 'You dash.'); } };
  m.duck = () => { if (F()) { if (!F().mine) return; if (!m.prone) { if (!bonus()) return; } else { F().mine.move = Math.max(0, F().mine.move - AGENT.speed / 2); F().map = null; } } m.prone = !m.prone; say(m.prone ? 'You drop flat. Harder to shoot from a distance.' : 'You’re back on your feet.'); m.news++; };
  m.vanish = () => { if (up().some(w => w.aware && eyes(w))) return say('They can see you. Get out of sight first.', 'bad'); if (!quick()) return; const r = m.roll('Stealth, hiding', AGENT.stealth, AGENT.ghost ? 1 : 0), his = Math.max(...up().filter(w => w.aware).map(() => die()), 1); if (r.total >= his) { F().hidden = true; say(`${r.text}. They’ve lost track of you.`, 'good'); } else say(`${r.text}. They heard where you went.`, 'bad'); };
  // Between fights: wounds keep bleeding, and you keep following whoever you're stalking
  g.onOrder = () => { m.stalk = null; };
  m.carry = () => { const w = m.load; if (!w) return; if (w.mate !== undefined) return m.haul?.(w.mate); if (!g.moving && (w.x !== g.x || w.y !== g.y || w.f !== g.f)) { w.x = g.x; w.y = g.y; w.f = g.f; lay(w); } w.px = g.px; w.py = g.py; w.f = g.f; };
  // A teammate: patch them up, stabilize them or carry them out
  m.mateMenu = i => {
    const a = m.agents[i], q = a.g, near = []; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) if ((u || v) && g.isFree(q.f, q.x + u, q.y + v)) near.push([q.x + u, q.y + v]); if (g.f !== q.f) near.length = 0; if (q.x === g.x && q.y === g.y) near.push([q.x, q.y]);
    const go = (label, t, f) => () => g.goDo(near, () => m.work(label, t, () => f())) || say('You can’t get to them from here.'), list = [], held = m.load?.mate === i;
    if (held) list.push({ n: 'Put them down', how: '', go: () => { m.load = null; g.load = false; m.news++; } });
    if (a.m.tied) return { n: `${a.sheet.name}, tied up`, list: [{ n: 'Cut them loose', how: '3 seconds', go: go('Cutting the ropes', 3, () => { const t = m.agents[i]; if (!t.m.tied) return; Object.assign(t.m, { tied: false, down: false, hp: Math.ceil(t.sheet.hp / 2), temp: 0 }); m.newPhase(); m.news++; say(`${t.sheet.name} is free, with ${t.m.hp} HP and no gun. “Took you long enough.”`, 'good'); }) }] };
    if (a.m.down && !a.m.dead) { // the handbook: a MedKit stabilizes a downed agent, who is back at 1 HP
      if (m.aid) list.push({ n: 'Stabilize them', how: `${AGENT.medic ? 'Field Medic, no roll' : `Medicine ${m.med() < 0 ? '−' : '+'}${Math.abs(m.med())}`}, takes your whole turn, ${m.aid} uses left`, go: go('Stabilizing', 3, () => { const t = m.agents[i]; if (!t.m.down || t.m.dead) return; const r = AGENT.medic ? null : m.roll('Medicine', m.med()); m.aid--; if (r && r.total < (F() && !F().quiet ? 15 : 10)) return say(`${r.text}. ${t.sheet.name} is still bleeding out. Try again.`, 'bad'); Object.assign(t.m, { down: false, hp: 1, wounds: [], temp: 0, prone: false }); if (m.load?.mate === i) { m.load = null; g.load = false; } say(`${r ? `${r.text}. ` : ''}${t.sheet.name} is back up, with 1 HP.`, 'good'); }) }); }
    else if (!a.m.down && a.m.wounds.length && m.aid) list.push({ n: 'Bandage them', how: `${m.aid} uses left`, go: go('Bandaging', 3, () => { m.aid--; m.agents[i].m.wounds = []; say(`${a.sheet.name} stops bleeding.`, 'good'); }) });
    if (a.m.down && !held) list.push({ n: 'Carry them', how: is('Bruiser') ? 'full speed' : 'half speed', go: () => g.goDo(near, () => { m.load = { mate: i }; g.load = !is('Bruiser'); m.news++; say(`You’ve got ${a.sheet.name}.`); }) || say('You can’t get to them from here.') });
    if (!a.m.down && is('Handler', 2) && m.uses.presence > 0 && !a.m.boost) { const o = m.abilities().find(o => o.n === `Command Presence: ${a.sheet.name}`); if (o?.go) list.push(o); }
    return { n: `${a.sheet.name}${a.m.dead ? ', dead' : a.m.down ? ', down' : ''}`, list };
  };
  m.between = dt => {
    if (m.wounds.length) { m.drip += dt; if (m.drip >= 2) { m.drip = 0; const n = m.wounds.reduce((a, b) => a + b, 0); pop(g, `-${n}`, '#ff6a5a'); hurt(n, `Your wounds bleed for ${n}.`); if (m.over) return; } }
    m.carry();
    const s = m.stalk; if (s) { s.t -= dt; if (s.w.out || s.t <= 0) { m.stalk = null; return; } if (!g.moving) { if (beside(s.w)) { m.stalk = null; g.path = []; return s.then(s.w); } if (s.w.f !== g.f) { m.stalk = null; return say('He’s gone to another floor.'); } const a = s.w.ang, near = []; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) if ((u || v) && g.isFree(g.f, s.w.x + u, s.w.y + v)) near.push([s.w.x + u, s.w.y + v, Math.cos(a) * u + Math.sin(a) * v]); near.sort((p, q) => p[2] - q[2]); for (const [x, y] of near.slice(0, 4)) { const p = g.path2(g.f, g.x, g.y, x, y); if (p) { g.path = p; break; } } } }
  };
  m.seep = dt => { for (const w of up()) if (w.grip && (w.grip.t += dt) >= 2) { w.grip.t = 0; m.struggle(w); if (m.fight) return; } for (const w of up()) if (w.wounds.length) { w.drip = (w.drip || 0) + dt; if (w.drip >= 2) { w.drip = 0; w.hp -= w.wounds.reduce((a, b) => a + b, 0); if (w.hp <= 0) { drop(w, 'dead'); say(`${cap(w)} collapses from his wounds.`, 'good'); } } } };
  // What the turn tracker may say. You learn how hurt a guard looks, never his HP, and nothing about one you haven't seen.
  m.tracker = () => { const f = F(); if (!f) return null; const met = w => (w.met ||= w.aware || !!w.out || (g.team || g.see)[w.f][g.id(w.x, w.y)] > 0);
    return { round: f.round, quiet: f.quiet, side: f.side, best: f.best, players: (() => { const list = [], me = m.cur || 0; m.all(() => list.push({ i: m.cur || 0, me: (m.cur || 0) === me, n: (m.cur || 0) === me ? 'You' : AGENT.name, gone: !!m.agents?.[m.cur]?.away, out: !!m.down, state: m.dead ? 'Dead' : m.down ? `Down, ${m.temp} left` : `${m.hp}/${AGENT.hp} HP`, tags: [m.agents?.[m.cur]?.away && 'Disconnected', f.side === 'players' && f.quiet !== undefined && !m.down && !f.mine && 'Done', m.ask && 'Choosing', m.stun && 'Stunned', m.prone && 'Prone', m.wounds.length && 'Bleeding', f.hidden && 'Hidden', m.thp > 0 && `${m.thp} temporary HP`, m.surge > 0 && 'Surging', m.watching && 'On overwatch', m.boost && '+1d4'].filter(Boolean) })); return list; })(),
      guards: guards().map(w => (met(w) ? { n: cap(w), met: true, out: !!w.out, state: w.out ? cap({ n: w.out }) : w.hp < 8 || w.wounds.length ? 'Wounded' : 'Unhurt', tags: w.out ? [] : [w.grip ? 'Held' : w.charm ? 'Distracted' : w.aware ? 'After you' : w.held === 'passed' ? 'Hasn’t noticed' : w.mode === 'check' ? 'Suspicious' : 'Unaware', w.trip > 0 && 'Prone', w.wounds.length && 'Bleeding'].filter(Boolean) } : { n: 'Someone unseen', state: '', tags: [] })) }; };
  m.hurt = hurt; m.mineSee = mineSee; m.lay = lay; m.gunNow = gun; m.blade = () => blade(AGENT); m.eyes = eyes; m.half = half;
}
