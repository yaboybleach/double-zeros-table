// Life in the house: the housekeeper, the owner coming home early, radio check-ins, the fuse box, keys and clues.
// None of these people is armed. They run for a telephone instead.
import { AGENT } from './mission.js';

export const CLUES = {
  bill: ['Hotel bill, Moscow', 'Viktor Park’s room, paid three times a week.'], slip: ['Bank slip', 'The money came from Pansort, a firm in Singapore.'],
  photo: ['Photo of Viktor Park', 'The owner knows him, and he has a suitcase half packed.'], telex: ['Telex with no sender', 'Orders for Los Angeles. The line where the sender goes is blank.'],
};
const DRIVE = 75, EVERY = 120, SOCIAL = ['Deception', 'Persuasion', 'Intimidation', 'Seduction', 'Performance'];
export function household(g, m) {
  const { say, cap, map } = { ...m, map: g.map }, spotsOf = id => m.things.find(t => t.id === id).spots, phone = spotsOf('g-consoleV')[1] || spotsOf('g-consoleV')[0];
  const maid = m.watch.find(w => w.who === 'maid'), owner = m.watch.find(w => w.who === 'owner'), civs = [maid, owner]; civs.forEach(w => { m.arm(w); w.hp = 4; w.ac = 10; });
  if (m.night && m.goal === 'folder') { const [x, y] = m.safeThing.spots[0]; owner.beat = [{ ...owner.beat[0], x, y, f: m.safeThing.f }, ...owner.beat.slice(1)]; }
  const change = o => { m.story = { ...m.story, ...o }; m.news++; }; m.storySet = change;
  // His key opens the safe. When he leaves the opera is different every time.
  m.radioIn = EVERY; m.leaves = 8 * 60 - DRIVE + m.rand() * 60; m.clock = 0; // he's never home before 8 minutes on the clock, or after 9 unless a fight holds things up
  m.clue = k => { if (m.story.clues.includes(k)) return; change({ clues: [...m.story.clues, k] }); say(`Clue: ${CLUES[k][0]}. ${CLUES[k][1]}`, 'good'); try { const all = new Set(JSON.parse(localStorage.getItem('dz-clues') || '[]')); all.add(k); localStorage.setItem('dz-clues', JSON.stringify([...all])); } catch { /* nothing to keep it in here */ } };
  m.clueList = () => ({ n: m.story.clues.length, of: Object.keys(CLUES).length, list: m.story.clues.map(k => CLUES[k]) });

  // ---- someone unarmed has seen you. A moment of shock, then they run for the telephone in the hall.
  m.scare = w => {
    if (w.out || w.mode === 'flee') return; w.saw = { x: g.x, y: g.y, f: g.f }; w.mode = 'flee'; w.path = w.path.slice(0, +w.moving); w.hold = 2.5; w.stay = 0; w.there = false; w.fooled = 0; w.held = null;
    const desk = w === owner && w.f === 1; w.goal = { x: desk ? 36 : phone[0], y: desk ? 16 : phone[1], f: desk ? 1 : 0 }; say(w === maid ? 'The housekeeper drops what she’s holding. In a moment she’ll run for the telephone.' : '“Who the devil are you?” The owner is going for the telephone.', 'bad'); m.news++;
  };
  m.flee = (w, dt) => {
    if (w.hold > 0) { w.hold -= dt; return; } if (!m.toward(w, w.goal, dt, 2.7)) return; w.want = Math.PI; w.stay += dt; if (w.stay < 2.5) return; w.stay = 0; w.mode = 'post'; w.path = []; w.fooled = 25;
    if (!m.story.phone) return say(`${cap(w)} picks up the telephone. The line is dead.`, 'good');
    if (m.alarm.alarm < 2) m.alarm = { ...m.alarm, alarm: 2, slips: 0 }; say(`${cap(w)} gets through to the guards. Alarm: Alert`, 'bad'); for (const q of m.watch) if (q.kind === 'guard' && !q.out && q.mode !== 'hunt') m.check(q, w.saw.x, w.saw.y, w.saw.f, 2);
  };
  const start = m.start; m.start = (w, ...a) => (w.kind === 'civ' ? m.scare(w) : start(w, ...a));
  const best = l => l.reduce((a, b) => (m.bonusOf(b) > m.bonusOf(a) ? b : a)), sign = n => (n < 0 ? '−' : '+') + Math.abs(n), his = w => (w === maid ? ['her', 'She', 'her'] : ['him', 'He', 'his']);
  const settle = (w, skill) => { const r = m.roll(skill, m.bonusOf(skill)), dc = (w.mode === 'flee' ? 15 : 12) + (w === owner ? 4 : 0) + [0, 2, 5, 5][m.alarm.alarm], [him, He] = his(w); w.held = 'passed'; if (r.d === 1 || r.total < dc) { say(`${r.text}. ${He} doesn’t believe a word.`, 'bad'); return m.scare(w); } w.mode = 'post'; w.path = w.path.slice(0, +w.moving); w.fooled = 45; w.hold = 0; w.stay = 0; say(`${r.text}. ${w === maid ? '“You could have said the agency sent you.” She goes back to work, for now.' : '“Good heavens. At this hour?” He lets you be, for now.'}`, 'good'); m.news++; };
  const knock = w => { const s = m.bonusOf('Athletics') > AGENT.stealth ? 'Athletics' : 'Stealth', r = m.roll(s, s === 'Stealth' ? AGENT.stealth : m.bonusOf(s)), [him, He] = his(w); g.face(w.x - g.x, w.y - g.y); g.reach = 0.6; if (r.total >= 11) { say(`${r.text}. ${He} slumps into your arms.`, 'good'); m.drop(w, 'out cold'); } else { say(`${r.text}. ${He} slips out of your grip.`, 'bad'); w.mode === 'flee' ? (w.hold = 0) : m.scare(w); } };
  const beside = w => w.f === g.f && Math.max(Math.abs(w.x - g.x), Math.abs(w.y - g.y)) <= 1, reach = (w, then) => { if (beside(w)) return then(w); g.walk(g.x, g.y); m.stalk = { w, then, t: 20 }; };
  const talks = w => { const a = best(['Persuasion', 'Deception', 'Seduction', 'Performance']); return { k: 'talk', n: w.mode === 'flee' ? `Calm ${his(w)[0]} down` : `Talk to ${his(w)[0]}`, how: `${a} ${sign(m.bonusOf(a))}`, skill: a }; };
  const menu = m.guardMenu; m.guardMenu = w => {
    if (w.kind === 'civ' && !w.out) { const t = talks(w), [him] = his(w); return { n: cap(w), list: [{ n: t.n, how: t.how, go: () => (Math.hypot(w.x - g.x, w.y - g.y) < 7 && w.f === g.f && m.line(w) ? settle(w, t.skill) : reach(w, q => settle(q, t.skill))) }, { n: `Knock ${him} out`, how: 'quiet, but someone will miss ' + him, go: () => reach(w, knock) }] }; }
    const q = menu(w); if (!w.key || m.story.key) return q; const got = () => { change({ key: true }); say('A small brass key with the safe maker’s name on it.', 'good'); };
    if (w.out) q.list.unshift({ n: 'Take his safe key', how: 'a small brass one', go: () => { const near = []; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) if (g.isFree(w.f, w.x + u, w.y + v)) near.push([w.x + u, w.y + v]); g.goDo(near, () => m.work('Taking the key', 1, got)) || say('You can’t get to him from here.'); } });
    else if (!w.aware && w.mode !== 'hunt' && !w.grip && (w.keySeen || m.asked.includes('safekey') || beside(w))) q.list.unshift({ n: 'Lift the key from his belt', how: `Sleight of Hand ${sign(AGENT.hands)}`, go: () => m.get(w, () => { if (m.fight && !m.spend(0)) return; const r = m.roll('Sleight of Hand', AGENT.hands, w.there && w.beat[w.at].do ? 1 : 0); if (r.total >= 14) { say(`${r.text}. He doesn’t feel a thing.`, 'good'); return got(); } say(`${r.text}. His hand closes on your wrist.`, 'bad'); m.start(w, '', false, false); }) });
    if (!w.out && !w.grip && !w.aware && w.mode !== 'hunt' && m.gear['Card cloner'] > 0 && (w.keySeen || m.asked.includes('safekey') || beside(w))) q.list.unshift({ n: 'Copy the key on his belt', how: `Card cloner, no roll, ${m.gear['Card cloner']} left`, go: () => m.get(w, () => { if (m.fight && !m.spend(0)) return; m.gear = { ...m.gear, 'Card cloner': m.gear['Card cloner'] - 1 }; say('It hums against his hip for a second. He scratches.', 'good'); got(); }) });
    return q;
  };
  const choices = m.choices; m.choices = () => { const w = m.ask?.w; if (w?.kind !== 'civ') return choices(); const l = choices().filter(q => q.k === 'stealth' || q.k === 'stop'); if (m.ask.risk) return l; l.push(talks(w)); if (beside(w)) l.push({ k: 'knock', n: `Knock ${his(w)[0]} out`, how: 'quiet' }); return l; };
  const answer = m.answer; m.answer = k => { const w = m.ask?.w; if (w?.kind !== 'civ' || (k !== 'talk' && k !== 'knock')) return answer(k); const t = talks(w); m.ask = null; m.news++; g.halt(); m.hold = true; k === 'talk' ? settle(w, t.skill) : knock(w); };
  // Coal dust gives you away in conversation. A guard's jacket does the opposite, until someone looks closely.
  const tweak = m.tweak; m.tweak = label => { const q = tweak(label), l = label.split(',')[0]; let e = q.edge || 0; const why = q.why ? [q.why] : []; if (m.sooty && SOCIAL.includes(l)) { e--; why.push('covered in coal dust'); } if (m.dressed && (l === 'Deception' || (l === 'Stealth' && !g.sneak))) { e++; why.push('guard’s jacket'); } return { ...q, edge: e, why: why.join(', ') }; };

  // ---- the coal chute
  const land = (f, x, y) => { g.halt(); g.f = f; g.x = g.px = x; g.y = g.py = y; g.flipped = 1; g.path = []; g.look(); };
  m.slideDown = () => { m.enter('coal'); land(2, ...spotsOf('c-chuteV')[0]); m.sooty = true; m.been = true; say('You land in the coal, black from head to foot.', ''); m.noise(g.x, g.y, 2, 9, 'Someone heard that.'); };
  m.climbOut = () => { const r = m.roll('Athletics', AGENT.climb); if (r.total < 12) { say(`${r.text}. You slide back down in a shower of coal.`, 'bad'); return m.noise(g.x, g.y, 2, 9, 'Someone heard that.'); } land(0, ...spotsOf('g-coalhatch')[0]); m.sooty = true; say(`${r.text}. You push up the hatch and roll out onto the grass.`, 'good'); };

  // ---- the fuse box. Fires and candles keep burning. Someone comes down to put it right.
  const wired = () => map.floors.flatMap((f, k) => f.lights.map((l, i) => [l, k + ':' + i, k]).filter(([l, , k]) => !l.fire && (k === 2 || g.inside(l.x, l.y))).map(q => q[1]));
  const fault = () => m.odd.set('fuses', { f: 2, at: [spotsOf('c-fusebox-18y12')[0]], say: 'Someone’s been at the fuses!', known: true, fix: () => m.power(true) });
  m.power = on => { if (on === m.story.power) return; change({ power: on }); if (on) { wired().forEach(k => g.dark.delete(k)); m.odd.delete('fuses'); m.cam.fooled = 0; say('The lights come back on.'); } else { wired().forEach(k => g.dark.add(k)); m.cam.fooled = 1e6; m.cam.cells.clear(); m.sent = 7; fault(); say('Every light in the house goes out. Somebody will be down to check.', 'good'); } g.look(); };
  m.rewire = () => { if (!m.story.power) { fault(); m.sent = 5; m.cam.fooled = 1e6; } };

  // ---- the clock on the wall: check-ins, the owner, and everything else that happens on its own
  const missing = () => m.watch.find(w => w.kind === 'guard' && w.out && w.out !== 'gave up' && !w.missed);
  m.homeTick = dt => {
    if (!m.going) return; m.each(() => { if (g.inside(g.x, g.y)) m.been = true; }); if (m.fight || m.asking()) return; m.clock = 600 - m.time;
    if (!(m.hush > 0) && (m.radioIn -= dt) <= 0) { m.radioIn = EVERY; const w = missing(); if (w) { w.missed = true; if (m.radio) { const r = m.roll('Deception', m.bonusOf('Deception')); if (r.total >= 12) say(`“${cap(w)}, check in.” ${r.text}. “All quiet here.” They buy it.`, 'good'); else { say(`“${cap(w)}, check in.” ${r.text}. “Who is this?”`, 'bad'); lost(w); } } else { say(`Somewhere a radio crackles: “${cap(w)}, check in.” Nobody answers.`, 'bad'); lost(w); } } }
    if (!m.story.power && (m.sent -= dt) <= 0) { m.sent = 15; if (!m.watch.some(w => w.fix === 'fuses' && w.mode === 'check')) { const [x, y] = m.odd.get('fuses').at[0], w = m.watch.filter(q => q.kind === 'guard' && !q.out && q.mode === 'post' && !q.grip).sort((a, b) => far(a) - far(b))[0]; if (w) { m.check(w, x, y, 2); w.fix = 'fuses'; say(`${cap(w)} sets off for the fuse box.`, 'bad'); } } }
    const o = m.story.owner; if (o === 'opera' && m.clock > m.leaves) { m.comes = DRIVE; change({ owner: 'coming' }); say('Harker, in your ear: “He’s left the opera early. You have a minute, maybe a little more. Finish it, or get out. Your call.”', 'bad'); }
    if (o === 'coming' && (m.comes -= dt) <= 0) { change({ owner: 'home' }); Object.assign(owner, { away: false, x: 43, y: 29, px: 43, py: 29, f: 0, mode: 'post', at: 0, there: false, path: [], drawn: NaN }); say('A car door. The owner is home.', 'bad'); }
    if (o === 'home' && !owner.out && !owner.checked && owner.there && owner.at === 0 && owner.mode === 'post') { owner.checked = true; if (m.safe === 'open' && !(m.folder && m.bug)) { owner.saw = { x: owner.beat[0].x, y: owner.beat[0].y, f: owner.beat[0].f }; say('The owner is staring at his safe.', 'bad'); owner.mode = 'flee'; owner.hold = 1.5; owner.stay = 0; owner.goal = { x: 36, y: 16, f: 1 }; } }
  };
  const far = w => Math.hypot(w.x - 18, w.y - 10) + g.deep(w.f, 2) * 15, lost = w => { m.slip(); const q = m.watch.filter(q => q.kind === 'guard' && !q.out && q.mode === 'post').sort((a, b) => Math.hypot(a.x - w.x, a.y - w.y) - Math.hypot(b.x - w.x, b.y - w.y))[0]; if (q) m.check(q, w.x, w.y, w.f, 2); };
  const todo = m.todo; m.todo = () => { const t = todo(), o = m.story.owner; return !t || o === 'opera' ? t : o === 'coming' && !m.bug && m.goal !== 'rescue' ? `He’s on his way home. ${t}, or leave` : o === 'home' ? `He’s home. ${t}` : t; };
}
