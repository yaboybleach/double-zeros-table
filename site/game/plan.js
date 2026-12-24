// Briefing and Planning, by the handbook: truthful questions, a plan locked in three lines for +2, Requisition and contingencies.
// The numbers come from the mission's threat level, in the table's own alarm.js.
import { BUDGET, breaks } from '../alarm.js';
import { sees } from '../vision.js';
import { SAFES, CODES } from './night.js';
import { AGENT } from './mission.js';

const THREAT = 1; // Medium
export const APPROACH = { Ghost: ['Ghost', 'No one ever sees you. +2 to Stealth'], Cover: ['Cover', 'Seen, but not recognized. +2 to talking'], Breach: ['Breach', 'Fast and loud, so an Alert won’t break the plan. +2 to Breaching and Athletics'] };
export const ENTRY = { front: ['Front door', 'Two double doors, straight into the hall'], kitchen: ['Kitchen door', 'Unlocked. Somebody is usually cooking'], garden: ['Garden door', 'Through the conservatory. It’s all glass'], side: ['Side door', 'Locked. Leads to a side corridor'], coal: ['Coal hatch', 'Down into the cellar. You’ll be filthy'], low: ['Ground floor window', 'Latched from inside'], up: ['Upstairs window', 'A climb, then the ledge'] };
export const TASK = { code: ['Find the safe’s code', 'Investigation'], crack: ['Crack the safe', 'Lockpicks'], key: ['Steal the safe key', 'Sleight of Hand'], blow: ['Blow it open', 'needs an explosive pen'] };
export const EXFIL = { gate: ['Out through the front gate', ''], wall: ['Over the garden wall', 'Athletics'] };
export const QUESTIONS = {
  routes: ['Who’s guarding it?', 'They keep to rounds, but in no fixed order. You’ll know where each of them is for your first 30 seconds.'],
  layout: ['What’s it like inside?', 'You know the rooms before you go in.'],
  code: ['Where’s the safe’s code?', 'On paper, in the study desk. He can’t remember it either. You have advantage on searching for it.'],
  camera: ['Any cameras inside?', 'One, and nobody watches it. The cable runs along the corridor wall, by the camera. You have advantage on hacking it.'],
  window: ['Is any window left open?', 'The bathroom, upstairs. He smokes in there and thinks nobody knows.'],
  staff: ['Is anyone else at home?', 'The housekeeper. She isn’t armed, but she’ll run for the telephone in the hall.'],
  safekey: ['Who has a key to the safe?', 'The owner, and one spare. The house guard wears it on his belt.'],
  coal: ['What’s under the house?', 'A cellar, with a coal hatch in the garden and the fuse box for every light in the house.'],
  key: ['Is there a spare key?', 'For the side door. The gardener buries it under the west hedge.'],
};
// What Harker says: her words, her face, and the tab of the folder it adds to. `no` is for a failed check.
// Extra questions for a house that changes every night, and for getting someone back out of it.
const SAFE_Q = ['Where does he keep the safe?', 'He has it moved. She knows where it is tonight.'], WHERE_Q = ['Where are they holding them?', 'Which part of the cellar to look in.'];
const LASTS = ['layout', 'camera', 'window', 'staff', 'coal', 'key']; // answers that are still true next time
export const RESCUE = { cellar: ['Straight down to the cellar', ''], carry: ['Break them out, whatever it takes', 'Athletics and Breaching'] };
export const LINES = {
  hello: { f: 'flat', t: '“The owner’s at the opera until half past ten. There’s a red folder in the safe in his study. Take it, leave our bug where it was, and be back on the street in ten minutes.”' },
  back: { f: 'shut', t: '“Same house, same folder. That’s all that’s the same. New guards, new rounds, and he’s had the safe moved again. Ask me something useful.”' },
  again: { f: 'shut', t: '“Same house, same folder. I’ve told them you’re a different team. Try to look it.”', tab: 'The plan' },
  routes: { f: 'flat', t: '“They keep to rounds, but in no fixed order. It’s all in your folder. You’ll know where each of them is for your first 30 seconds.”', tab: 'Targets' },
  layout: { f: 'brow', t: '“Kitchen and sitting room on the left, study upstairs on the right. The architect still sends him Christmas cards. We borrowed the drawings.”', tab: 'Map' },
  code: { f: 'brow', t: '“On paper, in the study desk. He can’t remember it either. Three thousand marks for a safe, and he keeps the number next to the paperclips.”', tab: 'Map' },
  camera: { f: 'flat', t: '“One, in the corridor behind the side door. Nobody watches it. The cable runs along the wall, right beside it. Anyone who can strip a wire can make it lie.”', tab: 'Map' },
  window: { f: 'brow', t: '“The bathroom, upstairs. He smokes in there and thinks nobody knows.”', tab: 'Map' },
  staff: { f: 'brow', t: '“A housekeeper. She isn’t paid enough to be brave, but there’s a telephone in the hall, and she knows where it is. Be polite. Or cut the cord.”', tab: 'Targets' },
  safekey: { f: 'flat', t: '“He does, at the opera, in his waistcoat. There’s a spare. The house guard wears it on his belt, and he likes to play cards.”', tab: 'Targets' },
  coal: { f: 'flat', t: '“A cellar. Coal goes in through a hatch in the garden, by the corner of the house. So could you. The fuse box is down there too, if you’d like the lights to go out.”', tab: 'Map' },
  key: { f: 'flat', t: '“For the side door. The gardener buries it under the west hedge. Bring a clean pair of gloves.”', tab: 'Map' },
  hunch: { f: 'shut', t: '“That I asked for more time, and didn’t get it. You noticed. That’s a start. Ask me one more thing than you’re allowed.”', no: '“Nothing you’ll need to know in there. Next.”' },
  favor: { f: 'brow', t: '“You’re not the first to ask. You’re the first to ask nicely. Fine. One more, and I never heard about it.”', no: '“Two. The last team got two, and most of them came back.”', tab: 'The plan' },
};
// Skill checks in the conversation. One try each, for the whole team.
export const CHECKS = { hunch: { t: 'What aren’t you saying?', skill: 'Insight', dc: 13 }, favor: { t: 'Give us one more contingency.', skill: 'Persuasion', dc: 15 } };
// cost, uses, what it does. Costs and uses are the handbook's.
export const GEAR = {
  'Lockpick set': [1, 1, 'One more spare pick'], 'Decoy speaker': [1, 3, 'Throw it. Guards who hear it go and look'], 'Glass cutter': [1, 0, 'Opens a latched window in silence, slowly'], 'Snake camera': [1, 0, 'Look under a door and see who’s near'],
  'Grappling hook watch': [2, 0, 'Up a wall or to the window above, no roll'], 'Tranquilizer syringe': [2, 1, 'Drops a guard you can touch, if he fails his save'], 'Flashbang pack': [2, 3, 'Throw it. Guards nearby lose their turn. Loud'], 'Breaching charge': [2, 2, 'Opens any door. Straight to Lockdown'], 'EMP lighter': [3, 1, 'Lights and cameras within 10 yards, off for a minute'], 'Explosive pen': [3, 1, 'Opens the safe. Straight to Lockdown'],
  'Suppressed pistol': [2, 0, 'Heard within 5 yards, not the whole house'], 'Kevlar vest': [3, 0, 'AC 12 + DEX. Torso shots don’t bleed'],
  // from the station's armory only
  'Smoke pellet pack': [0, 3, 'Throw it. Nobody sees through the smoke for 3 rounds'], 'Door ram': [0, 0, 'Always on: advantage on breaking doors. Loud'], 'Motion sensor pack': [0, 3, 'Leave one here. It buzzes when a guard walks past'], Taser: [0, 2, 'Stuns a guard within 5 yards'], 'Card cloner': [0, 3, 'Copies the safe key from a guard’s belt, no roll'], 'Night-vision goggles': [0, 0, 'Always on: you see in dark rooms'], Rebreather: [0, 0, 'Always on: gas and smoke don’t bother you'],
  'Signal jammer': [0, 1, 'No radio calls for 5 minutes. Yours too'], 'Sonic emitter': [0, 2, 'Guards in front of you, within 8 yards, hear nothing for a minute'], 'Recon drone': [0, 1, 'Shows every room on this floor, and who’s in them for 12 seconds'], 'Knockout gas capsule': [0, 1, 'Throw it. Everyone in the room sleeps. Don’t be in there'], 'Belt zipline': [0, 0, 'From an upstairs window to the street, no roll'],
};
export const SLOTS = 3;
const FLASHBACKS = {
  door: ['We paid the gardener to leave the side door open', 'Persuasion', 15, 'He took the money, and he talked.'],
  radio: ['We swapped the batteries in their radios', 'Sleight of Hand', 15, 'Someone noticed the batteries.'],
  camera: ['That camera has been showing yesterday since noon', 'Hacking', 15, 'Yesterday it was sunny. Someone noticed.'],
  kit: ['There’s a first aid kit taped behind the sofa', 'Medicine', 10, 'The cleaner found it.'],
  car: ['A car backfires in the street when we say so', 'Deception', 10, 'It backfires. Nobody even looks up.'],
};
const THROWN = ['Decoy speaker', 'Flashbang pack', 'Smoke pellet pack', 'Knockout gas capsule'];
export const budgetOf = cl => 4 + 2 * Math.floor((cl - 1) / 2);

export function planning(g, m) {
  const { say, die, cap } = m, [questions, pool, conts] = BUDGET[THREAT], face = g.map.floors;
  Object.assign(m, { scene: null, plan: { approach: '', entry: [], task: '', exfil: '', locked: false, bonus: false, why: '' }, asked: [], questions, pool, conts, okay: [], talk: { k: 'hello' }, tried: [], jam: 0, emp: null, found: { guards: {}, rooms: null, cam: false, code: false } });
  const present = () => { const l = []; m.all(i => { if (!m.agents?.[i ?? 0]?.away) l.push(i ?? 0); }); return l; }, full = () => m.plan.approach && m.plan.entry.length && m.plan.task && m.plan.exfil;
  m.planned = full;
  // What can be asked tonight, and what she says. The answers follow the night, so they're always true.
  const N = m.night, rescue = m.goal === 'rescue'; m.tasks = rescue ? RESCUE : TASK;
  m.offers = () => Object.fromEntries(Object.entries(GEAR).filter(([k, q]) => !AGENT.kit && q[0] && !['Suppressed pistol', 'Kevlar vest'].includes(k) && !(rescue && k === 'Explosive pen')));
  m.qs = !N ? QUESTIONS : rescue ? { where: WHERE_Q, ...Object.fromEntries(['routes', 'layout', 'coal', 'staff', 'window', 'camera', 'key'].map(k => [k, QUESTIONS[k]])) } : { safe: SAFE_Q, routes: QUESTIONS.routes, code: ['Where’s the safe’s code?', 'He writes it down. You have advantage on searching for it.'], layout: QUESTIONS.layout, safekey: ['Who has a key to the safe?', 'The owner, and one of the guards.'], ...Object.fromEntries(['camera', 'window', 'staff', 'coal', 'key'].map(k => [k, QUESTIONS[k]])) };
  m.harker = k => { const L = LINES[k]; if (!N) return L; const w = m.watch.find(q => q.key), who = m.prisoner ? m.prisoner() : 'them';
    return { hello: { f: 'flat', t: rescue ? `“They’ve got ${who} in the cellar of that house, and they think we don’t know. More guards than usual. Go in, cut the ropes, and bring everybody home. Ten minutes.”` : '“The owner’s at the opera until half past ten. There’s a red folder in his safe. Take it, leave our bug where it was, and be back on the street in ten minutes. He’s nervous lately. New guards, new rounds, and he keeps moving the safe.”' },
      safe: { f: 'brow', t: `“Tonight? ${SAFES[N.safe][0][0].toUpperCase() + SAFES[N.safe][0].slice(1)}. He pays the locksmith by the visit. The locksmith sends his regards.”`, tab: 'Map' }, code: { f: 'brow', t: `“He changes it, and then he can’t remember it. So he writes it down. Look ${CODES[N.code]}.”`, tab: 'Map' }, safekey: { f: 'flat', t: `“He has one, at the opera, in his waistcoat. There’s a spare. Tonight ${w?.n || 'one of the guards'} is wearing it on his belt.”`, tab: 'Targets' },
      routes: { f: 'flat', t: '“New rota, printed this morning. It’s in your folder. It won’t be true tomorrow. You’ll know where each of them is for your first 30 seconds.”', tab: 'Targets' }, where: { f: 'flat', t: `“${N.cell[0][0].toUpperCase() + N.cell[0].slice(1)}. Our man heard them carry the chair down.”`, tab: 'Map' } }[k] || L; };
  // What the station remembers from earlier attempts: the building, not the guards.
  m.recall = q => { m.asked = LASTS.filter(k => (q.asked || []).includes(k) && m.qs[k]); if (q.rooms) m.found = { ...m.found, rooms: q.rooms, cellar: !!q.cellar, cam: !!q.cam }; if (q.tries) m.talk = { k: rescue ? 'hello' : 'back' }; };
  m.remember = () => ({ asked: m.asked.filter(k => LASTS.includes(k)), cam: !!m.found.cam });

  // ---- before the mission: every choice comes through here
  m.sceneDo = (d, v) => {
    if (!m.scene) return false; const me = m.cur || 0, P = m.plan, change = () => { m.okay = []; m.news++; return true; }, alone = m.solo || present().length < 2;
    if (d === 'skip' && alone) { Object.assign(P, { approach: '', entry: [], task: '', exfil: '' }); m.deploy(); return true; }
    if (d === 'check' && CHECKS[v] && !m.tried.includes(v)) { const c = CHECKS[v], a = die(), mod = m.bonusOf(c.skill), total = a + mod, ok = a !== 1 && total >= c.dc; m.tried.push(v); m.hold = true; m.show({ who: 'You', label: c.skill, dice: [a], keep: a, mod, total }); m.talk = { k: v, ok, by: me, roll: `${c.skill}: ${a} ${mod < 0 ? '−' : '+'} ${Math.abs(mod)} = ${total}` }; if (ok && v === 'hunch') m.questions++; if (ok && v === 'favor') m.conts++; m.news++; return true; }
    if (d === 'ask' && m.qs[v] && !m.asked.includes(v) && m.questions > 0) { m.questions--; m.asked.push(v); m.talk = { k: v }; m.news++; return true; }
    if (d === 'approach' && APPROACH[v]) { P.approach = v; return change(); } if (d === 'task' && m.tasks[v]) { P.task = v; return change(); } if (d === 'exfil' && EXFIL[v]) { P.exfil = v; return change(); }
    if (d === 'entry' && ENTRY[v]) { P.entry = P.entry.includes(v) ? P.entry.filter(q => q !== v) : [...P.entry, v].slice(-2); return change(); }
    if (d === 'buy' && m.offers()[v] && !(v in m.gear) && Object.keys(m.gear).length < SLOTS) { const cost = GEAR[v][0], mine = Math.min(m.points, cost), rest = cost - mine; if (rest > m.pool) return false; m.points -= mine; m.pool -= rest; m.gear = { ...m.gear, [v]: GEAR[v][1] }; m.lent += rest; m.news++; return true; }
    if (d === 'drop' && v in m.gear) { const cost = GEAR[v][0], back = Math.min(m.lent, cost); m.lent -= back; m.pool += back; m.points += cost - back; m.gear = Object.fromEntries(Object.entries(m.gear).filter(([k]) => k !== v)); if (v === 'Explosive pen' && P.task === 'blow') { let any = false; m.all(() => { any ||= v in m.gear; }); if (!any) P.task = ''; } m.news++; return true; }
    if (d === 'ready') { m.okay = v ? (m.solo ? present() : [...new Set([...m.okay, me])]) : m.okay.filter(i => i !== me); m.news++; m.sceneCheck(); return true; } return false;
  };
  // Asked about the inside: the rooms are on your screen before you've walked through them.
  m.study = () => { for (const k of m.flown) if (!m.mapped?.has(k)) { (m.mapped ||= new Set()).add(k); for (let i = 0; i < g.known[k].length; i++) if (g.roomAt(k, i % g.map.w, Math.floor(i / g.map.w))) g.known[k][i] = 1; } if (!m.studiedCellar && !m.scene && m.asked.includes('coal')) { m.studiedCellar = true; for (let i = 0; i < g.known[2].length; i++) if (g.roomAt(2, i % g.map.w, Math.floor(i / g.map.w))) g.known[2][i] = 1; } if (m.studied || m.scene || !m.asked.includes('layout')) return; m.studied = true; g.known.forEach((k, f) => { if (f < 2) for (let y = 0; y < g.map.h; y++) for (let x = 0; x < g.map.w; x++) if (g.inside(x, y)) k[g.id(x, y)] = 1; }); };
  // What the team knows: what Harker told them, and what they've seen for themselves in there.
  m.knows = k => m.asked.includes({ guards: 'routes', cam: 'camera' }[k] || k) || (k !== 'guards' && !!m.found[k]);
  m.sceneCheck = () => { if (m.scene && m.okay.length) { const l = present(); if (l.length && l.every(i => m.okay.includes(i))) m.deploy(); } };
  m.deploy = () => {
    m.scene = null; m.okay = []; const P = m.plan; P.locked = P.bonus = !!full(); P.why = ''; m.all(() => { if ('Lockpick set' in m.gear) m.picks++; });
    m.study(); if (m.asked.includes('routes')) m.reveal = 30; if (m.asked.includes('window')) { const w = face[1].walls.find(q => q.t === 'window' && q.p[0] < 15 && q.p[1] === 8 && face[0].walls.some(r => r.t === 'window' && r.p.join() === q.p.join())); if (w) { m.setWindow(w, 1, 'open'); m.odd.delete('window ' + w.id); } }
    say(P.bonus ? 'The plan is locked: +2 on every check that follows it.' : 'No plan, so no Plan bonus. Good luck.'); m.news++;
  };

  // ---- the plan, once you're in
  m.follows = label => {
    const P = m.plan; if (!P.bonus) return false; const outside = !g.inside(g.x, g.y), by = a => P.approach === a;
    if (/^(Stealth|Silent Takedown)/.test(label)) return by('Ghost'); if (/^(Deception|Persuasion|Intimidation|Seduction|Performance)$/.test(label)) return by('Cover'); if (label === 'Breaching') return by('Breach') || P.task === 'carry' || P.entry.includes('side');
    if (label === 'Lockpicks') return !outside && m.nearSafe() ? P.task === 'crack' : P.entry.includes('side'); if (label === 'Investigation') return P.task === 'code' && g.f === (m.codeThing ? m.codeThing.f : 1); if (label === 'Sleight of Hand') return P.task === 'key' && !m.story.key && !outside ? true : outside ? P.entry.includes(g.f ? 'up' : 'low') : m.nearSafe() && m.folder;
    if (label.startsWith('Athletics')) return by('Breach') || P.task === 'carry' || (outside && (P.entry.includes('up') || (P.exfil === 'wall' && (m.bug || !P.entry.length)))); return false;
  };
  m.breakPlan = why => { const P = m.plan; if (!P.bonus) return; P.bonus = false; P.why = why; say(`The plan is broken: ${why}. The +2 is gone.`, 'bad'); };
  m.watchPlan = () => { // called for each agent after they move
    const was = m.was, here = [g.x, g.y, g.f]; if (was && was[0] === g.x && was[1] === g.y && was[2] === g.f) return; m.was = here; if (!was || !m.plan.bonus || was[2] !== g.f || g.inside(was[0], was[1]) || !g.inside(g.x, g.y)) return;
    const d = g.doorAt(g.f, was[0], was[1], g.x, g.y), way = g.f ? 'up' : d ? d.id : 'low'; m.enter(way);
  };
  m.enter = way => { if (m.plan.bonus && !m.plan.entry.includes(way)) m.breakPlan('someone went in another way'); };
  m.checkPlan = () => { const P = m.plan; if (!P.bonus) return; if (breaks(P.approach, m.alarm.alarm)) return m.breakPlan('the alarm is at Alert'); if (P.task === 'crack' && m.safe === 'locked') { let any = false; m.all(() => { any ||= m.picks >= 0; }); if (!any) m.breakPlan('the last lockpick is gone'); } };

  // ---- contingencies: something the team already did
  m.flashbacks = () => Object.entries(FLASHBACKS).filter(([k]) => !m.used?.includes(k) && !(k === 'door' && m.side !== 'locked') && !(k === 'camera' && (m.off.camera || !m.knows('cam')))).map(([k, [n, skill, dc, bad]]) => ({ n: `“${n}”`, how: `${skill} ${m.bonusOf(skill) < 0 ? '−' : '+'}${Math.abs(m.bonusOf(skill))}`, go: m.conts < 1 ? null : () => {
    m.conts--; m.used = [...(m.used || []), k]; const r = m.roll(skill + ', looking back', m.bonusOf(skill)); if (r.total < dc) { say(`${r.text}. ${bad}`, 'bad'); if (k === 'door' || k === 'radio' || k === 'camera') m.slip(); return; }
    if (k === 'door') m.unlock(); if (k === 'radio') m.jam = 1; if (k === 'camera') { m.off.camera = true; m.watch.find(w => w.kind === 'camera').cells.clear(); } if (k === 'kit') m.aid += 2; if (k === 'car') { m.noise(25, 34, 0, 60); }
    say(`${r.text}. ${{ door: 'The side door swings open. He even oiled it.', radio: 'Their radios are dead. The next call for help goes nowhere.', camera: 'The camera sees yesterday.', kit: 'It’s right where you left it, and it’s yours: 2 more first aid uses.', car: 'Bang! Every guard who hears it goes to look at the gate.' }[k]}`, 'good');
  } }));

  // ---- gadgets
  const has = n => n in m.gear && (GEAR[n][1] === 0 || m.gear[n] > 0), use = n => { if (GEAR[n][1]) m.gear = { ...m.gear, [n]: m.gear[n] - 1 }; m.news++; }, left = n => (GEAR[n][1] ? `${m.gear[n]} left` : 'as often as you like'), far = (a, b) => (a.f === b.f ? Math.hypot(a.x - b.x, a.y - b.y) : 99), guards = () => m.watch.filter(w => w.kind === 'guard' && !w.out);
  const boom = (r, t) => { m.alarm = { ...m.alarm, alarm: 3, slips: 0 }; m.noise(g.x, g.y, g.f, 60); say(`${t} Alarm: Lockdown`, 'bad'); };
  const jab = w => { if (m.fight && !m.spend(0)) return; use('Tranquilizer syringe'); g.face(w.x - g.x, w.y - g.y); g.reach = 0.35; const fresh = !w.aware && w.mode !== 'hunt'; if (!w.grip) { const r = m.roll('Syringe', AGENT.mods[1] + AGENT.pb, fresh ? 1 : 0); if (r.total < w.ac) { say(`${r.text}. He knocks it out of your hand.`, 'bad'); return m.start(w, '', false, fresh); } } if (die() >= 15) { say('The needle goes in, and he stays on his feet.', 'bad'); if (!w.grip) m.start(w, '', false, fresh); return; } w.grip = null; say(`${cap(w)} folds up quietly.`, 'good'); m.drop(w, 'out cold'); };
  const zap = w => { if (far(w, g) > 5) return say('Too far. Get within 5 yards.'); if (g.moving) g.halt(); if (m.fight && !m.spend(0)) return; use('Taser'); g.face(w.x - g.x, w.y - g.y); g.reach = 0.35; const fresh = !w.aware && w.mode !== 'hunt', r = m.roll('Taser', AGENT.mods[1] + AGENT.pb, fresh ? 1 : 0); m.fx.push({ k: 'shot', a: { x: g.px, y: g.py }, b: { x: w.px, y: w.py }, f: g.f, t: 0.22, hit: r.total >= w.ac }); if (r.total < w.ac) { say(`${r.text}. The wires go past him.`, 'bad'); return m.start(w, '', false, fresh); } w.trip = 4; w.path = w.moving ? w.path.slice(0, 1) : []; say(`${r.text}. ${cap(w)} goes stiff, and drops.`, 'good'); m.start(w, '', false, true); };
  const menu = m.menu; m.menu = h => {
    const q = menu(h); if (!q || h.mate !== undefined) return q; const add = (n, how, t, label, done) => q.list.push({ n, how, go: () => { const s = m.spots(h); if (!g.goDo(s, () => { if (s.some(([x, y]) => x === g.x && y === g.y)) m.work(label, t, done); })) say('You can’t get to that from here.'); } }), out = !g.inside(g.x, g.y);
    if (h.guard && !h.guard.out && has('Tranquilizer syringe') && (!h.guard.grip || m.load === h.guard)) q.list.push({ n: 'Use the syringe', how: `${left('Tranquilizer syringe')}, quiet`, go: () => (h.guard.grip ? jab(h.guard) : m.get(h.guard, jab)) });
    if (h.guard?.kind === 'guard' && !h.guard.out && !h.guard.grip && has('Taser') && m.mineSee(h.guard)) q.list.push({ n: 'Use the taser', how: `+${AGENT.mods[1] + AGENT.pb} to hit, within 5 yards, quiet, ${left('Taser')}`, go: () => zap(h.guard) });
    if (h.win && g.f === 1 && has('Belt zipline')) add('Zipline to the street', 'no roll', 2, 'Clipping on', () => { const [x, y] = g.map.start[m.cur || 0]; Object.assign(g, { f: 0, x, y, px: x, py: y, path: [], hid: null, flipped: 1 }); g.look(); say('Over the garden, over the wall, and down onto the wet cobbles.', 'good'); });
    if (h.win && out && has('Glass cutter') && q.list.some(o => o.n === 'Slip the latch')) add('Cut the glass', 'silent, no roll, 12 seconds', 12, 'Cutting the glass', () => { m.setWindow(h.win, g.f, 'open'); m.odd.delete('window ' + h.win.id); say('A neat circle, and a hand through to the latch.', 'good'); });
    if (h.win && has('Grappling hook watch') && q.list.some(o => o.n === 'Climb to the window above')) add('Wire up to the window above', 'no roll', 1.5, 'Going up', () => { g.f = 1; g.flipped = 1; g.look(); say('Up you go. You’re on the ledge.', 'good'); });
    if (h.wall && has('Grappling hook watch')) q.list.push({ n: 'Wire over the wall', how: 'no roll', go: () => { const { near: [a], far: b } = h.wall; if (!g.goDo([a, b], () => { const to = g.x === a[0] && g.y === a[1] ? b : a; if (g.isFree(0, ...to)) m.work('Going over', 1.5, () => { g.path = [to]; }); })) say('You can’t get to that from here.'); } });
    if (h.door && !g.open[h.door.id]) { if (has('Snake camera')) add('Snake camera', 'who’s near?', 2, 'Looking under the door', () => { m.reveal = Math.max(m.reveal, 8); say('You can see who’s about for the next few seconds.', 'good'); }); if (has('Breaching charge')) add('Breaching charge', `${left('Breaching charge')}, straight to Lockdown`, 2, 'Setting the charge', () => { use('Breaching charge'); if (h.door === m.sideDoor && m.side === 'locked') m.unlock(); else { g.open[h.door.id] = true; g.onDoor(h.door, true); g.look(); } boom(60, 'The door leaves its frame.'); }); }
    if (h.thing?.safe && m.safe === 'locked' && has('Explosive pen')) q.list.push({ n: 'Explosive pen', how: 'opens it, straight to Lockdown', go: () => { if (!g.goDo(m.safeSpots, () => m.work('Setting the pen', 2, () => { use('Explosive pen'); m.safe = 'open'; boom(60, 'The safe door sags open.'); }))) say('You can’t get to that from here.'); } });
    if (h.thing?.kind === 'hedgeV4' && m.asked.includes('key') && m.side === 'locked') add('Dig for the key', 'the gardener’s spare', 3, 'Digging', () => { m.side = 'open'; say('A muddy key. The side door is yours.', 'good'); }); return q;
  };
  const list = m.abilities; m.abilities = () => { const l = list(); for (const n of THROWN) if (n in m.gear) l.push({ n, how: `${left(n)}. ${GEAR[n][2]}`, aim: true, go: has(n) ? () => {} : null });
    if ('EMP lighter' in m.gear) l.push({ n: 'EMP lighter', how: `${left('EMP lighter')}. ${GEAR['EMP lighter'][2]}`, go: has('EMP lighter') ? () => { if (m.fight && !m.spend(0)) return; use('EMP lighter'); const keys = face[g.f].lights.map((q, i) => [q, i]).filter(([q, i]) => Math.hypot(q.x - g.x, q.y - g.y) <= 10 && !g.dark.has(g.f + ':' + i)).map(([, i]) => g.f + ':' + i); keys.forEach(k => g.dark.add(k)); m.emp = { t: 60, keys }; const c = m.watch.find(w => w.kind === 'camera'); if (far(c, g) <= 10) c.fooled = 60; g.look(); say('Click. Everything electric goes quiet.', 'good'); } : null });
    const does = (n, f) => { if (n in m.gear) l.push({ n, how: `${left(n)}. ${GEAR[n][2]}`, go: has(n) ? () => { if (m.fight && !m.spend(0)) return; use(n); f(); m.news++; } : null }); };
    does('Motion sensor pack', () => { m.sensors = [...m.sensors, { x: g.x, y: g.y, f: g.f, n: g.room() }]; say('A sensor the size of a coin, pressed to the wall.', 'good'); });
    does('Signal jammer', () => { m.hush = 300; say('Every radio on the site hisses. You have 5 minutes.', 'good'); });
    does('Sonic emitter', () => { const a = Math.atan2(g.dy, g.dx); let hit = 0; for (const w of guards()) if (far(w, g) <= 8 && Math.abs(m.wrap(Math.atan2(w.y - g.y, w.x - g.x) - a)) < 0.8 && m.mineSee(w)) { w.deaf = 60; hit++; } say(hit ? `${hit === 1 ? 'One guard rubs' : `${hit} guards rub`} at his ears. He can’t hear a thing.`.replace('guards rub at his ears. He', 'guards rub at their ears. They') : 'Nobody was in front of it.', hit ? 'good' : 'bad'); });
    does('Recon drone', () => { m.flown = [...new Set([...m.flown, g.f])]; m.study(); m.reveal = Math.max(m.reveal, 12); say('It’s the size of a moth. You watch the whole floor go by on a screen the size of a stamp.', 'good'); });
    for (const n in m.gear) if (!l.some(o => o.n === n) && n !== 'Lockpick set') l.push({ n, how: GEAR[n][2].startsWith('Always on') ? GEAR[n][2] : `${left(n)}. ${GEAR[n][2]}. Click what you want to use it on` }); return l; };
  m.throwGear = (n, x, y) => {
    if (!has(n) || !THROWN.includes(n)) return; if (Math.hypot(x - g.x, y - g.y) > 15 || !g.isFree(g.f, x, y) || !g.see[g.f][g.id(x, y)]) return say('You can’t throw it there. Pick a square you can see, within 15 yards.'); if (m.fight && !m.spend(0)) return; use(n); m.flash = { x, y, f: g.f, t: 1 }; const at = { x, y, f: g.f };
    if (n === 'Decoy speaker') { let hit = 0; for (const w of guards()) if (w.mode !== 'hunt' && !w.aware && !w.grip && far(w, at) < 16 && die() < 13) { m.check(w, x, y, g.f); hit++; } return say(hit ? `Footsteps, from nowhere. ${hit === 1 ? 'One guard goes' : `${hit} guards go`} to look.` : 'Footsteps, from nowhere. Nobody falls for it.', hit ? 'good' : ''); }
    if (n === 'Smoke pellet pack') { m.smoke = [...m.smoke, { ...at, t: 6 }]; g.changed++; return say('A soft pop, and a wall of grey.', 'good'); }
    if (n === 'Knockout gas capsule') { const room = g.roomAt(g.f, x, y), same = q => q.f === at.f && (room ? g.roomAt(q.f, Math.round(q.x), Math.round(q.y)) === room : far(q, at) <= 4); let hit = 0; for (const w of m.watch) if (w.kind !== 'camera' && !w.out && !w.away && !w.grip && same(w)) { m.drop(w, 'out cold'); hit++; } say(hit ? `A hiss. ${hit === 1 ? 'Somebody slides' : `${hit} people slide`} to the floor.` : 'A hiss, in an empty room.', hit ? 'good' : ''); m.each(() => { if (!same(g) || 'Rebreather' in m.gear) return; const r = m.roll('Endurance', m.bonusOf('Endurance')); if (r.total < 13) m.hurt(1 + Math.floor(m.rand() * 6), 'You didn’t hold your breath long enough.'); say(r.total < 13 ? `${r.text}. You breathe some of it in.` : `${r.text}. You hold your breath.`, r.total < 13 ? 'bad' : 'good'); }); return; }
    let hit = 0; for (const w of guards()) if (!w.grip && far(w, at) <= 10 && sees(g.eye(), { ...at, nv: true }, w.x, w.y, w.f) && die() + 2 < 13) { w.trip = 4; hit++; } m.noise(x, y, g.f, 25); say(hit ? `Flash! ${hit === 1 ? 'One guard is' : `${hit} guards are`} blinded.` : 'Flash! They looked away in time.', hit ? 'good' : 'bad');
  };
  // A sensor buzzes when a guard walks within 3 yards of it
  const onStep = m.onStep; m.onStep = w => { onStep?.(w); if (w.kind !== 'guard') return; for (const s of m.sensors) if (s.f === w.f && Math.hypot(s.x - w.x, s.y - w.y) <= 3 && !(s.at - m.time < 10)) { s.at = m.time; m.fx.push({ k: 'ping', x: w.x, y: w.y, f: w.f, t: 5, s: 'Sensor', by: m.cur || 0 }); say(`A sensor buzzes: ${w.n}, ${s.n === 'Street' ? 'in the street' : s.n.toLowerCase()}.`); } };
  const spot = w => (g.team || g.see)[w.f][g.id(Math.floor(w.x), Math.floor(w.y))] > 0;
  m.planTick = dt => { for (const w of m.watch) if (w.kind === 'camera') { if (!m.found.cam && spot(w)) m.found = { ...m.found, cam: true }; } else if (w.kind === 'civ') { if (w.who === 'maid' && !m.found.staff && spot(w)) m.found = { ...m.found, staff: true }; } else if (!m.found.guards[w.n] && (w.aware || w.out || spot(w))) m.found = { ...m.found, guards: { ...m.found.guards, [w.n]: g.inside(w.x, w.y) ? ['on the ground floor', 'upstairs', 'in the cellar'][w.f] : 'outside' } }; if (m.code && !m.found.code) m.found = { ...m.found, code: true };
    if (m.emp && (m.emp.t -= dt) <= 0) { m.emp.keys.forEach(k => g.dark.delete(k)); m.emp = null; g.look(); say('The lights come back.'); } };
}
