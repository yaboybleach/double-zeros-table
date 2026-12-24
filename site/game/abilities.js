// What each skillset can do, from the handbook. Everything here works on whoever is acting right now, like the rest of the rules.
import { sees } from '../vision.js';
import { AGENT } from './mission.js';
import { overt } from './kit.js';

const SOCIAL = new Set(['Deception', 'Persuasion', 'Intimidation', 'Seduction', 'Performance']), REACH = 10; // yards for calling out to a teammate
export const is = (cls, cl = 1) => AGENT.cls === cls && AGENT.cl >= cl;
// Uses at the start of a mission. Per-mission ones grow at Clearance Levels 5 and 9.
export const uses = ({ cls, cl }) => { const b = (cl >= 5) + (cl >= 9), at = (l, n) => (cl >= l ? n : 0); return { Bruiser: { stunt: at(2, 1), surge: at(3, 2 + b) }, Faceman: { tongue: at(2, 3 + b) }, Handler: { intel: 1, car: 1, presence: at(2, 3 + b), room: at(3, 1) }, Sharpshooter: { deadeye: at(3, 3 + b) }, 'Tech Operative': { gadget: at(2, 3 + b), tech: at(3, 1) } }[cls] || {}; };
export const ready = sheet => ({ gear: { ...sheet.kit?.gear }, points: 4 + 2 * Math.floor((sheet.cl - 1) / 2), lent: 0, was: null, uses: uses(sheet), thp: 0, surge: 0, watching: false, aimed: false, nest: false, still: 0, boost: false, intel: false });
const PHASE = ['stunt', 'intel', 'room', 'tech']; // these come back when the bug is in and the way out begins

export function skilled(g, m) {
  const { say, die, cap } = m, d = n => 1 + Math.floor(m.rand() * n), guards = () => m.watch.filter(w => w.kind === 'guard' && !w.out), far = (a, b) => (a.f === b.f ? Math.hypot(a.x - b.x, a.y - b.y) : 99), left = k => m.uses[k] || 0, spend = k => { m.uses[k]--; m.news++; };
  const who = i => (i === (m.cur || 0) ? g : m.agents[i].g), sign = n => (n < 0 ? '−' : '+') + Math.abs(n);
  m.car = false; m.tech = null;

  // ---- changes to a roll. edge is advantage, plus is added to the total.
  m.tweak = label => {
    let edge = 0, plus = 0; const why = [];
    if (label === 'Breaching' && 'Door ram' in m.gear) { edge = 1; why.push('door ram'); }
    if (label === 'Hacking' && is('Tech Operative')) { edge = 1; why.push('Codebreaker'); }
    if (label === 'Deception' && is('Faceman')) { edge = 1; why.push('Cover Identity'); }
    if (m.intel && (label === 'Investigation' || label === 'Perception')) { m.intel = false; edge = 1; why.push('Tactical Intel'); }
    if (SOCIAL.has(label) && m.agents) { const me = m.cur; let from = -1; m.each(i => { if (i !== me && from < 0 && left('tongue') && far(g, m.agents[me].g) <= REACH) { from = i; spend('tongue'); } }); if (from >= 0) { plus += d(4); why.push('Silver Tongue'); } }
    if (m.asked?.includes('camera') && label === 'Hacking') { edge = 1; why.push('good intel'); } if (m.asked?.includes('code') && label === 'Investigation' && g.f === (m.codeThing ? m.codeThing.f : 1)) { edge = 1; why.push('good intel'); } if (label === 'Breaching' && m.story.crowbar) { plus += 3; why.push('crowbar'); } if (m.follows?.(label)) { plus += 2; why.push('the plan'); }
    if (m.boost) { m.boost = false; plus += d(4); why.push('Command Presence'); } if (SOCIAL.has(label) && overt(AGENT.kit)) { edge--; why.push('openly armed'); } return { edge, plus, why: why.join(', ') };
  };
  m.soften = (r, where) => { // what armor of the soul takes off a hit
    let n = r.dmg; if (m.surge > 0 && where < 4) n = Math.floor(n / 2); const soak = Math.min(m.thp, n); m.thp -= soak; return n - soak;
  };
  m.newPhase = () => { m.all(() => { const full = uses(AGENT); for (const k of PHASE) if (k in m.uses) m.uses[k] = full[k]; }); m.techEnd?.(); };

  // ---- holding someone
  const free = (w, why) => { const by = w.grip?.by; w.grip = null; m.odd.delete('body ' + w.n); if (by !== undefined && m.agents) m.agents[by].m.load === w && by !== m.cur ? (m.agents[by].m.load = null, m.agents[by].g.load = false) : 0; if (m.load === w) { m.load = null; g.load = false; }
    for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const p = g.path2(w.f, w.x, w.y, w.x + u, w.y + v); if (p?.length === 1 && g.isFree(w.f, w.x + u, w.y + v) && !g.doorAt(w.f, w.x, w.y, w.x + u, w.y + v)) { w.x += u; w.y += v; break; } } w.px = w.x; w.py = w.y; w.path = []; w.moving = false; if (why) say(why, 'bad'); };
  m.free = free;
  const grab = w => {
    if (m.fight && !m.spend(0)) return; if (m.load) return say('Your hands are full.', 'bad'); g.face(w.x - g.x, w.y - g.y); g.reach = 0.5; const fresh = !w.aware && w.mode !== 'hunt';
    if (!is('Bruiser')) { const r = m.roll('Athletics, to grab him', AGENT.climb, fresh ? 1 : 0); if (r.total < die() + 1) { say(`${r.text}. He pulls away.`, 'bad'); return m.start(w, '', false, fresh); } say(`${r.text}. You’ve got him, hand over his mouth.`, 'good'); } else say(`Grizzly Strength: you’ve got ${w.n}, hand over his mouth.`, 'good');
    w.grip = { by: m.cur || 0, t: 0 }; w.aware = false; w.mode = 'post'; w.path = []; w.moving = false; w.cells.clear(); m.load = w; g.load = !is('Bruiser'); m.carry(); m.news++;
  };
  const sleep = w => m.work('Putting him out', 2, () => { if (!w.grip) return; if (!is('Bruiser')) { const r = m.roll('Athletics, to put him out', AGENT.climb); if (r.total < die() + 1) return say(`${r.text}. He’s still fighting you.`, 'bad'); say(`${r.text}. He goes limp.`, 'good'); } else say(`${cap(w)} goes limp.`, 'good'); w.grip = null; m.drop(w, 'out cold'); });
  m.gripMenu = w => { const mine = m.load === w; return { n: `${cap(w)}, held`, list: mine ? [{ n: 'Put him out', how: is('Bruiser') ? 'no roll, takes your action' : `Athletics ${sign(AGENT.climb)}, takes your action`, go: () => sleep(w) }, { n: m.blade().cuts ? 'Use the knife' : 'Hit him', how: 'silent', go: () => { free(w); m.stab(w, true); } }, { n: 'Let him go', how: 'he’ll fight', go: () => { free(w); w.aware = true; m.start(w, ''); } }] : [] }; };
  m.grabs = w => ({ n: 'Grab him', how: is('Bruiser') ? 'no roll, then put him out' : `Athletics ${sign(AGENT.climb)}, then put him out`, go: () => m.get(w, grab) });
  // Every two seconds, or on the guards' turn, he tries to break free.
  m.struggle = w => { const by = w.grip.by, run = () => { if (m.load !== w || m.down) { free(w); w.aware = true; return m.start(w, `${cap(w)} is loose!`); } const roll = die(), dc = is('Bruiser') ? 8 + AGENT.pb + AGENT.mods[0] : die() + AGENT.climb; if (roll === 20 || (roll !== 1 && roll + 1 >= dc)) { free(w); w.aware = true; m.start(w, `${cap(w)} breaks free!`); } else m.news++; }; let done = false; m.all(i => { if ((i ?? 0) === by && !done) { done = true; run(); } }); };

  // ---- a guard is about to shoot. Anyone on overwatch shoots first.
  m.cover = w => { const at = m.cur; m.each(i => { if (i === at || !m.watching || w.out || w.f !== g.f || !sees(g.eye(), g, w.x, w.y, w.f)) return; m.watching = false; say('Overwatch!', 'good'); m.snap(w); }); return !!w.out; };

  // ---- the list behind the Abilities button. Without `go` it's always on, or used from another menu.
  const act = f => () => { if (m.fight && !m.spend(0)) return; f(); }, quick = f => () => { if (m.fight && !m.bonus()) return; f(); }, n = (k, t) => `${left(k)} left: ${t}`;
  const lights = () => { const f = g.f, keys = g.map.floors[f].lights.map((_, i) => f + ':' + i).filter(k => !g.dark.has(k)); keys.forEach(k => g.dark.add(k)); m.tech = { by: m.cur || 0, keys }; g.look(); };
  m.techEnd = () => { const t = m.tech; if (!t) return; m.tech = null; t.keys?.forEach(k => g.dark.delete(k)); if (t.cam) m.off.camera = false; g.look(); say('Combat Tech ends. Their systems come back on.'); };
  m.abilities = () => {
    const list = [], add = (n_, how, go) => list.push({ n: n_, how, go }), inFight = !!m.fight, mates = () => (m.agents || []).map((a, i) => ({ a, i })).filter(q => q.i !== m.cur && !q.a.away && !q.a.m.down && far(q.a.g, g) <= REACH);
    if (AGENT.cls === 'Infiltrator') { add('Ghost Entry', 'always on: advantage on Stealth while sneaking'); if (is('Infiltrator', 2)) add('Cunning Action', 'Dash and Hide cost a bonus action'); if (is('Infiltrator', 3)) add('Silent Takedown', 'click a guard who hasn’t noticed you'); }
    if (AGENT.cls === 'Bruiser') { add('Grizzly Strength', 'click a guard to grab him, no roll. You carry people at full speed'); if (is('Bruiser', 2)) { add('Tough It Out', n('stunt', '1d10 + CON temporary HP, and you stop bleeding'), left('stunt') ? quick(() => { spend('stunt'); const v = d(10) + AGENT.mods[2]; m.thp = Math.max(m.thp, v); m.wounds = []; say(`Tough It Out: ${v} temporary HP.`, 'good'); }) : null); add('Feat of Strength', n('stunt', 'click a locked door to tear it off')); } if (is('Bruiser', 3)) add('Adrenaline Surge', n('surge', '5 rounds: half damage unless it’s vital or a headshot, +2 in melee'), left('surge') && !m.surge ? quick(() => { spend('surge'); m.surge = 5; say('Adrenaline Surge. Come on, then.', 'good'); }) : null); }
    if (AGENT.cls === 'Faceman') { add('Cover Identity', 'click a guard to bluff him, with advantage'); if (is('Faceman', 2)) add('Silver Tongue', n('tongue', `teammates within ${REACH} yards add 1d4 when they talk`)); if (is('Faceman', 3)) for (const w of guards()) if (!w.aware && !w.grip && w.mode !== 'hunt' && m.line(w)) add(`Center of Attention: ${w.n}`, 'he watches you, and is worse at spotting anyone else', w.charm ? null : act(() => { w.charm = { by: m.cur || 0, t: 6 }; w.path = w.path.slice(0, +w.moving); say(`${cap(w)} can’t take his eyes off you.`, 'good'); m.news++; })); if (is('Faceman', 3) && list.length < 3) add('Center of Attention', 'needs a guard with a clear line to you'); }
    if (AGENT.cls === 'Handler') { add('Tactical Intel', n('intel', 'the team’s next Investigation or Perception has advantage'), left('intel') ? act(() => { spend('intel'); m.all(() => { m.intel = true; }); say('Tactical Intel goes out to the team.', 'good'); }) : null); add('Field Extraction', n('car', 'with the job done, the garden counts as out'), left('car') && !(m.hush > 0) ? act(() => { spend('car'); m.car = true; say('A car is waiting. With the job done, everyone only has to reach the garden.', 'good'); }) : null);
      if (is('Handler', 2)) { const all = mates(); for (const { a, i } of all) add(`Command Presence: ${a.sheet.name}`, n('presence', '+1d4 on their next roll'), left('presence') && !a.m.boost ? quick(() => { spend('presence'); m.agents[i].m.boost = true; say(`${a.sheet.name} gets +1d4 on the next roll.`, 'good'); }) : null); if (!all.length) add('Command Presence', n('presence', `needs a teammate within ${REACH} yards`)); } if (is('Handler', 3)) add('Read the Room', n('room', 'see where every guard is for 20 seconds'), left('room') ? () => { spend('room'); m.reveal = 20; say('You know where everyone is.', 'good'); } : null); }
    if (AGENT.cls === 'Sharpshooter') { add('Overwatch', 'use your action: shoot the next guard who fires at a teammate', inFight && !m.watching ? act(() => { m.watching = true; say('You’re on overwatch.', 'good'); }) : null); if (is('Sharpshooter', 2)) add('Sniper’s Nest', m.nest ? 'on: advantage until you move' : 'hide and stay still for 2 seconds before a fight'); if (is('Sharpshooter', 3)) add('Aim', n('deadeye', 'Deadeye Shot: your next hit rolls impact twice, and a headshot kills'), left('deadeye') && !m.aimed ? () => (inFight ? act(() => { m.aimed = true; say('You steady your aim.', 'good'); })() : m.work('Aiming', 2, () => { m.aimed = true; say('You steady your aim. Don’t move.', 'good'); })) : null); }
    if (AGENT.cls === 'Tech Operative') { add('Codebreaker', 'always on: advantage on Hacking'); if (is('Tech Operative', 2)) { const kit = (t, how, f) => add(`MacGyver: ${t}`, n('gadget', how), left('gadget') ? act(() => { spend('gadget'); f(); }) : null);
        kit('noisemaker', 'goes off here in 10 seconds', () => { m.sounds.push({ n: 'the noisemaker', start: 'The noisemaker goes off.', wait: 10, left: 12, r: 15, x: g.x, y: g.y, f: g.f }); say('Set. You have 10 seconds.'); }); kit('camera jammer', 'blinds the camera for a minute', () => { m.watch.find(w => w.kind === 'camera').fooled = 60; say('The camera sees snow for the next minute.', 'good'); }); kit('tripwire', 'on this square', () => { m.traps.push({ x: g.x, y: g.y, f: g.f, t: 9 }); say('It’s tight at ankle height.', 'good'); });
        kit('flash charge', 'guards within 5 yards who can see you lose a turn', () => { let hit = 0; for (const w of guards()) if (far(w, g) <= 5 && !w.grip && sees(g.eye(), { ...w, nv: true }, g.x, g.y, g.f)) { w.trip = 4; w.path = w.moving ? w.path.slice(0, 1) : []; hit++; } m.noise(g.x, g.y, g.f, 12); say(hit ? `Flash! ${hit === 1 ? 'One guard is' : `${hit} guards are`} blinded.` : 'Flash! Nobody was looking.', hit ? 'good' : 'bad'); }); }
      if (is('Tech Operative', 3)) { add('Combat Tech: lights out', n('tech', 'this whole floor, until you’re hurt'), left('tech') && !m.tech ? act(() => { spend('tech'); lights(); say('The floor goes dark.', 'good'); }) : null); add('Combat Tech: loop the camera', n('tech', 'until you’re hurt'), left('tech') && !m.tech && !m.off.camera ? act(() => { spend('tech'); m.off.camera = true; m.watch.find(w => w.kind === 'camera').cells.clear(); m.tech = { by: m.cur || 0, cam: true }; say('The camera is yours.', 'good'); }) : null); } }
    return list;
  };
}
