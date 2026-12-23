// Improvise: any object, any skill, any goal. The game judges how well the skill suits the goal and sets a hidden DC.
import { SKILL } from '../rules.js';
import { AGENT } from './mission.js';
import { read, isElectric } from './ideas.js';

export const GOALS = {
  distract: { n: 'Draw a guard away', fit: ['Performance', 'Sleight of Hand', 'Deception', 'Hacking', 'Analysis', 'Surveillance'] },
  open: { n: 'Get it open', fit: ['Breaching', 'Sleight of Hand', 'Athletics', 'Hacking', 'Analysis', 'Investigation'] },
  hide: { n: 'Hide here', fit: ['Stealth', 'Acrobatics', 'Deception', 'Survival', 'Athletics'] },
  break: { n: 'Break it', fit: ['Breaching', 'Athletics', 'Endurance', 'Hacking', 'Analysis'] },
  learn: { n: 'Find out where the guards are', fit: ['Perception', 'Surveillance', 'Investigation', 'Insight', 'Hacking', 'Analysis'] },
  trap: { n: 'Trip up a guard', fit: ['Sleight of Hand', 'Survival', 'Analysis', 'Breaching', 'Investigation'] },
  bluff: { n: 'Talk your way out', fit: ['Deception', 'Persuasion', 'Intimidation', 'Seduction', 'Performance', 'Insight'] },
};
export const SKILLS = Object.keys(SKILL).sort();
export const bonusOf = s => AGENT.bonus?.[s] ?? AGENT.mods[SKILL[s]] + (AGENT.skills.includes(s) ? AGENT.pb : 0);

export function improvising(g, m) {
  const tried = {}, { say } = m; m.traps = []; m.reveal = 0;
  // What makes sense here. A guard can be talked to; a bare floor can't be opened.
  m.goals = h => (h.guard ? ['bluff', 'distract', 'trap'] : h.at ? ['distract', 'learn', 'trap', 'hide'] : ['distract', 'open', 'hide', 'break', 'learn', 'trap']);
  m.readIdea = (text, h) => read(text, h, m.goals(h), SKILLS, bonusOf);
  const spots = h => { if (h.at) return [h.at]; if (h.thing) return h.thing.spots; const p = h.win ? h.win.p : h.door ? [h.door.a, h.door.b, h.door.c, h.door.d] : h.wall ? null : h.camera ? [m.cam.x, m.cam.y, m.cam.x + 1, m.cam.y + 1] : h.lamp !== undefined ? (l => [l.x, l.y, l.x + 1, l.y + 1])(g.map.floors[g.f].lights[h.lamp]) : null; if (h.wall) return [h.wall.near[0], h.wall.far].filter(q => g.isFree(0, ...q)); const out = [], flat = p[1] === p[3], thin = flat || p[0] === p[2]; for (let y = p[1] - 1; y <= p[3]; y++) for (let x = p[0] - 1; x <= p[2]; x++) { if (thin && (flat ? x < p[0] || x >= p[2] : y < p[1] || y >= p[3])) continue; if (g.isFree(g.f, x, y) && (!h.win || g.inside(x, y) === g.inside(g.x, g.y))) out.push([x, y]); } return out; };
  m.spots = spots; m.bonusOf = bonusOf;
  const nameOf = h => (h.guard ? h.guard.n : h.at ? 'this spot' : `the ${m.menu(h).n.toLowerCase()}`);
  m.improvise = (h, goal, skill, idea) => {
    const G = GOALS[goal], name = nameOf(h), idea_ = m.readIdea(idea || '', h), mine = idea_.goal === goal, way = mine ? idea_.way?.id : null, key = goal + (way || skill), act = () => m.work(goal === 'bluff' ? 'Talking' : 'Improvising', goal === 'bluff' ? 0.8 : 2.5, () => {
      const again = tried[key] = (tried[key] || 0) + 1, good = G.fit.indexOf(skill), suits = good < 0 && mine && idea_.way?.skills.includes(skill) ? 2 : good, nook = goal === 'hide' && h.thing?.hide ? -3 : 0,
        // The skill sets the DC. An idea that uses what the object is made of lowers it, and one that ignores it raises it.
        dc = Math.max(8, Math.min(30, (skill === 'Hacking' && !isElectric(h) ? 25 : suits < 0 ? 20 : suits < 3 ? 13 : 15) + (mine ? (idea_.fits > 0 ? -3 : idea_.fits < 0 ? 5 : 0) + (idea_.part ? -2 : 0) : 0) + nook + (again - 1) * 4 + (goal === 'bluff' ? [0, 3, 8, 8][m.alarm.alarm] : 0))), r = m.roll(skill, bonusOf(skill)), ok = r.d !== 1 && r.total >= dc;
      if (idea) say(`“${idea}”`); const no = t => { say(`${r.text}. ${t}`, 'bad'); }, yes = t => { say(`${r.text}. ${t}`, 'good'); }, [x, y] = [g.x, g.y];
      if (goal === 'distract' && ok && way && idea_.fits >= 0) { // how you did it changes what happens
        const go = (wait, left, r, start, line) => { m.sounds.push({ n: name, start, wait, left, r, x, y, f: g.f }); yes(line); };
        if (way === 'short') { const l = g.map.floors[g.f].lights; l.forEach((q, i) => { if (g.roomAt(g.f, q.x, q.y) === g.roomAt(g.f, x, y)) g.dark.add(g.f + ':' + i); }); g.look(); return go(3, 6, 15, 'A bang, and the lights are out.', 'Sparks fly. The lights in here go out, and someone will come to see why.'); }
        if (way === 'flood') return go(6, 27, 14, `Water is spreading from ${name}.`, 'The water is running. It’ll keep a guard busy for a while.');
        if (way === 'fire') { m.slip(); return go(4, 18, 24, 'Smoke! Everyone can smell it.', 'It catches. That will bring everyone, and it costs you a slip.'); }
        if (way === 'rig') return go(18, 9, 16, `There’s a racket from ${name}.`, 'It’s set. You have about 18 seconds to be somewhere else.');
        if (way === 'topple') return go(0.3, 3, 20, `A crash from ${name}!`, 'Over it goes. Move!'); if (way === 'call') return go(3, 15, 18, 'A telephone is ringing.', 'It’s ringing. Someone will have to answer.');
      }
      if (goal === 'distract') { if (!ok) { no('It goes wrong, and it’s noisy.'); m.slip(); m.noise(x, y, g.f, 8); return; } yes(`It works. Something about ${name} wants looking at, in about 8 seconds.`); m.sounds.push({ n: name, start: `There’s a racket from ${name}.`, wait: 8, left: 9, r: 16, x, y, f: g.f }); return; }
      if (goal === 'hide') { if (!ok) return no('It wouldn’t fool anyone.'); g.hid = { t: { cx: x, cy: y, n: name, hide: 'where you are' }, seen: m.watch.some(w => m.inView(w) && w.held !== 'passed') }; g.changed++; return yes('Nobody would look twice. Move to come out.'); }
      if (goal === 'learn') { if (!ok) return no('You can’t make anything of it.'); m.reveal = 20; return yes('For the next 20 seconds you know where every guard is.'); }
      if (goal === 'trap') { if (!ok) return no('It falls apart in your hands.'); m.traps.push({ x, y, f: g.f, t: way === 'tie' ? 9 : 6 }); return yes(way === 'slick' ? 'The floor shines. The next guard to step here is going down.' : way === 'tie' ? 'It’s tight at ankle height. The next guard to step here goes down hard.' : 'The next guard to step here is going down.'); }
      if (goal === 'bluff') { const w = h.guard; if (!ok) { no(`${m.cap(w)} doesn’t buy it.`); m.slip(); if (!m.fight) { if (w.kind !== 'civ') { w.mode = 'hunt'; w.goal = { x, y, f: g.f }; } m.start(w, ''); } return; } yes(`${m.cap(w)} believes you. That won’t last long.`); w.fooled = 20; w.aware = false; w.mode = 'post'; w.path = w.path.slice(0, +w.moving); w.stay = 0; return; }
      if (goal === 'open') { if (!ok) { no('It doesn’t budge.'); if (r.d === 1) { m.slip(); m.noise(x, y, g.f, 8); } return; } if (h.win) { m.setWindow(h.win, g.f, 'open'); return yes('The window comes open.'); } if (h.door) { if (h.door === m.sideDoor) { m.side = 'open'; } delete g.wedged[h.door.id]; g.open[h.door.id] = true; g.onDoor(h.door, true); g.look(); return yes('The door comes open.'); } if (h.thing?.safe && m.safe === 'locked') { if (r.total < 20) return no('Close, but the safe is better made than that.'); m.safe = 'open'; return yes('The safe swings open.'); } m.coins++; return yes('Something inside is worth keeping: one more thing to throw.'); }
      if (!ok) { no('It holds, and that was loud.'); m.noise(x, y, g.f, 8); return; } // break
      if (h.lamp !== undefined) { const l = g.map.floors[g.f].lights; l.forEach((q, i) => { if (Math.hypot(q.x - l[h.lamp].x, q.y - l[h.lamp].y) < 4) g.dark.add(g.f + ':' + i); }); g.look(); m.noise(x, y, g.f, 6); return yes('The light goes out for good.'); }
      if (h.camera) { m.off.camera = true; m.watch.find(w => w.kind === 'camera').cells.clear(); m.noise(x, y, g.f, 8); return yes('The camera is scrap.'); } if (h.win) { m.setWindow(h.win, g.f, 'broken'); m.noise(x, y, g.f, 13); return yes('The glass goes in.'); } if (h.door) { if (h.door === m.sideDoor) m.side = 'open'; g.open[h.door.id] = true; g.onDoor(h.door, true); g.look(); m.noise(x, y, g.f, 13); return yes('The door is off its hinges.'); }
      m.slip(); m.noise(x, y, g.f, 18); yes('It breaks, and the whole house hears it.');
    });
    if (h.guard) { if (m.fight || Math.hypot(h.guard.x - g.x, h.guard.y - g.y) < 9) return act(); return say('Get closer first, within 9 yards.'); }
    const s = spots(h); if (!s.length || !g.goDo(s, act)) say('You can’t get to that from here.');
  };
  m.onStep = w => { const i = m.traps.findIndex(t => t.x === w.x && t.y === w.y && t.f === w.f); if (i < 0) return; const [t] = m.traps.splice(i, 1); w.trip = t.t; w.path = []; say(`${m.cap(w)} goes down with a crash.`, 'good'); m.fx.push({ k: 'text', x: w.x, y: w.y, f: w.f, t: 1.3, s: 'Oof', c: '#ffe27a' }); };
}
