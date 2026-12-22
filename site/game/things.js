// What you can do with everything in the house. Each object lists its choices, and each choice does something real:
// it opens a way in, makes a noise, hides you, changes the light or turns something up. DCs are never shown.
import { AGENT } from './mission.js';

export function furnish(g, m) {
  const { map } = g, floors = map.floors, by = (k, id) => floors[k].walls.find(w => w.id === id);
  const lines = floors.map(f => f.walls.filter(w => ['wall', 'window', 'door'].includes(w.t)).map(w => w.p)), side = (a, b, c, d, x, y) => (c - a) * (y - b) - (d - b) * (x - a);
  const cut = (f, ax, ay, bx, by_) => lines[f].some(([a, b, c, d]) => side(a, b, c, d, ax, ay) * side(a, b, c, d, bx, by_) < 0 && side(ax, ay, bx, by_, a, b) * side(ax, ay, bx, by_, c, d) < 0);
  const around = (f, [a, b, c, d]) => { const out = []; for (let y = Math.floor(b) - 1; y <= Math.ceil(d); y++) for (let x = Math.floor(a) - 1; x <= Math.ceil(c); x++) { const px = Math.max(a + 0.1, Math.min(c - 0.1, x + 0.5)), py = Math.max(b + 0.1, Math.min(d - 0.1, y + 0.5)); if (g.isFree(f, x, y) && !(x + 0.5 > a && x + 0.5 < c && y + 0.5 > b && y + 0.5 < d) && Math.hypot(px - x - 0.5, py - y - 0.5) < 0.8 && !cut(f, x + 0.507, y + 0.511, px, py)) out.push([x, y]); } return out; };
  const { say, roll, slip, work } = m, go = (spots, f) => { if (!g.goDo(spots, f)) say(g.f && !g.inside(g.x, g.y) ? 'You’re on the ledge. Use the window or climb down.' : 'You can’t get to that from here.'); };
  const opt = (n, how, spots, f) => ({ n, how, go: () => go(spots, () => { if (spots.some(([x, y]) => x === g.x && y === g.y)) f(); }) }), searched = m.searched = new Set();

  // ---- furniture
  const thing = (id, f, n, more = {}) => { const p = by(f, id).p, t = { id, f, n, spots: around(f, p), cx: (p[0] + p[2]) / 2, cy: (p[1] + p[3]) / 2, ...more }; m.things.push(t); return t; };
  const hide = t => opt(`Hide ${t.hide}`, 'stay still and hope', t.spots, () => { const seen = m.watch.some(w => m.inView(w) && w.held !== 'passed'); work('Getting out of sight', 0.8, () => { g.hid = { t, seen }; say(seen ? 'You’re hidden, but someone saw you go in.' : `You’re hidden ${t.hide}. Move to come out.`, seen ? 'bad' : 'good'); g.changed++; }); });
  const search = (t, found) => (searched.has(t.id) ? null : opt('Search it', 'takes 4 seconds', t.spots, () => work('Searching', 4, () => { searched.add(t.id); found(); })));
  const sound = (t, n, start, wait, left, r) => { const [x, y] = t.spots[0]; if (!m.sounds.some(q => q.n === n)) m.sounds.push({ n, start, wait, left, r, x, y, f: t.f }); };
  const give = (what, n, text) => { m[what] += n; say(text, 'good'); };

  thing('w00n42', 0, 'Kitchen counter', { does: t => [opt('Put the kettle on', 'whistles in 12 seconds', t.spots, () => work('Filling the kettle', 2, () => { sound(t, 'the kettle', 'The kettle starts to whistle.', 12, 30, 14); say('It’ll whistle in about 12 seconds.'); })), search(t, () => give('coins', 1, 'A heavy spoon. It would make a noise if you threw it.'))] });
  thing('w00n43', 0, 'Larder cupboard', { hide: 'in the larder', does: t => [hide(t), search(t, () => give('coins', 2, 'Two empty jars, good for throwing.'))] });
  thing('w00n44', 0, 'Sofa', { hide: 'behind the sofa', does: t => [hide(t), search(t, () => { m.picks++; say('A hairpin between the cushions. That’s one more lockpick.', 'good'); })] });
  thing('w00n45', 0, 'China cabinet', { does: t => [search(t, () => give('coins', 1, 'A silver egg cup. Throwable.')), opt('Pull the plates down', 'very loud', t.spots, () => work('Pulling', 1, () => { slip(); m.noise(...t.spots[0], 0, 22); say('Every plate in the house hits the floor.', 'bad'); }))] });
  thing('w00n46', 0, 'Pantry shelves', { does: t => [search(t, () => give('coins', 2, 'Two empty bottles, good for throwing.'))] });
  for (const id of ['w00n47', 'w00n48']) thing(id, 0, 'Hedge', { hide: 'in the hedge', does: t => [hide(t)] });
  thing('w01n29', 1, 'Bookcase and safe', { safe: true, hide: 'behind the bookcase', does: t => [m.bug ? null : { n: m.safe === 'locked' ? (m.code ? 'Dial the code' : 'Crack the safe') : m.folder ? 'Plant the bug' : 'Take the folder', how: m.safe === 'locked' && !m.code ? `Lockpicks +${AGENT.picks}` : m.folder ? `Sleight of Hand +${AGENT.hands}` : '', go: () => go([[21, 11], [22, 11]], m.safeJob) }, hide(t), search(t, () => say('A guest book. The owner signs with the same four numbers he uses for everything, but the page is torn. Try his desk.'))] });
  thing('w01n30', 1, 'Bathtub', { hide: 'in the bathtub', does: t => [hide(t), opt('Run the taps', 'noisy after 5 seconds', t.spots, () => work('Turning the taps', 1, () => sound(t, 'the taps', 'Water thunders into the bath.', 5, 30, 13)))] });
  thing('w01n31', 1, 'Bed', { hide: 'under the bed', does: t => [hide(t), search(t, () => give('coins', 1, 'A glass ashtray under the pillow. Throwable.'))] });
  thing('w01n32', 1, 'Guest bed', { hide: 'under the guest bed', does: t => [hide(t), search(t, () => { m.picks++; say('A nail file in the drawer. That’s one more lockpick.', 'good'); })] });
  thing('w01n33', 1, 'Desk', { does: t => [m.code || m.safe !== 'locked' ? null : { n: 'Search the desk', how: `Investigation +${AGENT.search}`, go: () => go(t.spots, m.deskJob) }, opt('Use the telephone', 'rings the hall downstairs', t.spots, () => work('Dialing', 2, () => { if (!m.sounds.some(q => q.n === 'the telephone')) m.sounds.push({ n: 'the telephone', start: 'The telephone rings in the hall downstairs.', wait: 3, left: 18, r: 16, x: 17, y: 10, f: 0 }); }))] });

  // ---- windows, on both floors
  m.windows = {}; const twin = w => floors[1].walls.find(q => q.t === 'window' && q.p.join() === w.p.join());
  const shut = (w, f) => (m.windows[w.id] || 'shut') === 'shut';
  const set = (w, f, to) => { m.windows[w.id] = to; const [a, b, c, d] = w.p, at = b === d ? [[a, b], [a, b - 1]] : [[a, b], [a - 1, b]]; if (to === 'shut') m.odd.delete('window ' + w.id); else m.odd.set('window ' + w.id, { f, at: g.inside(...at[0]) ? at : at.reverse(), say: to === 'broken' ? 'There’s glass everywhere!' : 'Who opened that window?', slip: to === 'broken', fix: () => { if (to === 'open') m.windows[w.id] = 'shut'; } }); g.changed++; };
  m.setWindow = set;
  function windowMenu(w, f) {
    const [a, b, c, d] = w.p, flat = b === d, cells = []; for (let i = 0; i < (flat ? c - a : d - b); i++) cells.push(flat ? [[a + i, b - 1], [a + i, b]] : [[a - 1, b + i], [a, b + i]]);
    const out = !g.inside(g.x, g.y), mine = cells.flat().filter(q => !g.inside(...q) === out), ledge = f === 1 && out, over = ([x, y]) => cells.find(q => q.some(r => r[0] === x && r[1] === y)).find(r => r[0] !== x || r[1] !== y), here = () => [g.x, g.y];
    const through = () => { const to = over(here()); g.face(to[0] - g.x, to[1] - g.y); work(f && !out ? 'Climbing out' : 'Climbing through', 0.9, () => { if (!g.isFree(f, ...to) && g.inside(...to)) return say('Something heavy is in the way on the other side.'); g.path = [to]; }); };
    const down = () => work('Climbing down', 1.5, () => { const r = roll('Athletics', AGENT.climb, false); g.f = 0; g.flipped = 1; g.look(); if (r.total >= 15) say(`${r.text}. You land without a sound.`, 'good'); else { say(`${r.text}. You land hard.`, 'bad'); m.noise(g.x, g.y, 0, 9, 'Someone heard that.'); } });
    const list = [];
    if (!shut(w)) list.push(opt(f && !out ? 'Climb out onto the ledge' : 'Climb through', 'quiet', mine, through));
    else { if (out) list.push(opt('Slip the latch', `Sleight of Hand +${AGENT.hands}, quiet`, mine, () => { const to = over(here()); g.face(to[0] - g.x, to[1] - g.y); work('Slipping the latch', 3, () => { const r = roll('Sleight of Hand', AGENT.hands); if (r.total >= 15) { set(w, f, 'open'); say(`${r.text}. The window slides open.`, 'good'); } else say(`${r.text}. The latch won’t move. Try again.`, 'bad'); }); })); else list.push(opt('Open it', 'quiet', mine, () => work('Opening the window', 1, () => set(w, f, 'open'))));
      list.push(opt('Smash it', 'fast, loud, costs a slip', mine, () => work('Smashing the glass', 0.4, () => { set(w, f, 'broken'); slip(); say('The glass goes in with a crash.', 'bad'); m.noise(g.x, g.y, f, 13); }))); }
    if (m.windows[w.id] === 'open') list.push(opt('Close it', 'leaves no trace', mine, () => work('Closing the window', 1, () => set(w, f, 'shut'))));
    if (ledge) list.push(opt('Climb down', `Athletics +${AGENT.climb}`, mine, down));
    if (!f && out && twin(w)) list.push(opt('Climb to the window above', `Athletics +${AGENT.climb}`, mine.filter(q => g.isFree(0, ...q)), () => work('Climbing', 3, () => { const r = roll('Athletics', AGENT.climb); if (r.total >= 15) { g.f = 1; g.flipped = 1; g.look(); say(`${r.text}. You’re on the ledge, by the upstairs window.`, 'good'); } else { say(`${r.text}. You slide back down.`, 'bad'); m.noise(g.x, g.y, 0, 6, 'Someone heard that.'); } })));
    return { n: ledge || f ? 'Upstairs window' : 'Window', list };
  }
  // ---- the garden wall
  const wallMenu = o => ({ n: 'Garden wall', list: [opt('Climb over', `Athletics +${AGENT.climb}`, [o.near[0], o.far], () => { const [x, y] = o.near[0], to = g.x === x && g.y === y ? o.far : o.near[0]; if (!g.isFree(0, ...to)) return say('There’s no room to land there.'); g.face(to[0] - g.x, to[1] - g.y); work('Climbing the wall', 3, () => { const r = roll('Athletics', AGENT.climb); if (r.total >= 15) { say(`${r.text}. Up and over.`, 'good'); g.path = [to]; } else { say(`${r.text}. You slide back down.`, 'bad'); m.noise(g.x, g.y, 0, 5, 'Someone heard that.'); } }); })] });
  // ---- doors
  g.wedged = {};
  function doorMenu(d) {
    const cells = []; for (let i = 0; i < (d.flat ? d.c - d.a : d.d - d.b); i++) cells.push(...(d.flat ? [[d.a + i, d.b - 1], [d.a + i, d.b]] : [[d.a - 1, d.b + i], [d.a, d.b + i]])); const locked = d === m.sideDoor && m.side === 'locked' && g.x >= d.a, list = [], outer = cells.filter(q => q[0] >= d.a);
    if (locked) { list.push(opt('Pick the lock', `Lockpicks +${AGENT.picks}, quiet`, outer, m.pickSide)); list.push(opt('Force it', `Breaching +${AGENT.force}, costs a slip`, outer, () => work('Putting a shoulder to it', 1, () => { const r = roll('Breaching', AGENT.force); slip(); m.noise(g.x, g.y, 0, 12); if (r.total >= 15) { say(`${r.text}. The lock tears out of the frame.`, 'good'); m.unlock(); } else say(`${r.text}. It holds, and it was loud.`, 'bad'); }))); }
    if (locked && AGENT.cls === 'Bruiser' && m.uses.stunt > 0) list.push(opt('Feat of Strength', 'tear it off, no roll, but loud', outer, () => work('Tearing it off', 1, () => { m.uses.stunt--; say('The door comes away in your hands.', 'good'); m.unlock(); m.noise(g.x, g.y, 0, 12, 'Someone heard that.'); })));
    if (!locked) list.push({ n: g.open[d.id] ? 'Close it' : 'Open it', how: '', go: () => g.useDoor(d) || say('You can’t get to that from here.') });
    if (!g.open[d.id]) { list.push(opt('Listen', 'is anyone on the other side?', locked ? outer : cells, () => work('Listening', 1.5, () => { const near = m.watch.filter(w => w.kind === 'guard' && w.f === d.f && Math.hypot(w.px - g.x, w.py - g.y) < 9); say(near.length ? `Footsteps, ${near.some(w => Math.hypot(w.px - g.x, w.py - g.y) < 4.5) ? 'very close' : 'some way off'}.` : 'Nothing but the rain.', near.length ? 'bad' : 'good'); })));
      if (!locked && !g.wedged[d.id]) list.push(opt('Wedge it shut', 'slows a guard down', cells, () => work('Wedging the door', 2, () => { g.wedged[d.id] = true; say('That should hold for a few seconds.', 'good'); }))); }
    return { n: d === m.sideDoor ? 'Side door' : 'Door', list };
  }
  // ---- lamps and the camera
  g.dark = new Set();
  const lampSet = (f, i) => { const l = floors[f].lights[i]; return { group: floors[f].lights.map((q, j) => [q, j]).filter(([q]) => Math.hypot(q.x - l.x, q.y - l.y) < 4 && g.roomAt(f, q.x, q.y) === g.roomAt(f, l.x, l.y)).map(([, j]) => f + ':' + j), at: g.isFree(f, l.x, l.y) ? [[l.x, l.y]] : around(f, [l.x, l.y, l.x + 1, l.y + 1]) }; };
  m.lampOut = (f, i) => { const { group, at } = lampSet(f, i); m.odd.set('lamp ' + group[0], { f, at, say: 'Who turned the light off?', fix: () => { group.forEach(k => g.dark.delete(k)); g.look(); } }); };
  function lampMenu(f, i) {
    const { group, at } = lampSet(f, i), off = g.dark.has(f + ':' + i);
    const flick = to => { group.forEach(k => (to ? g.dark.delete(k) : g.dark.add(k))); if (to) m.odd.delete('lamp ' + group[0]); else m.lampOut(f, i); g.look(); };
    return { n: 'Lamp', list: [opt(off ? 'Turn it on' : 'Turn it off', off ? '' : 'guards see less in the dark', at, () => work('At the switch', 0.5, () => flick(off)))] };
  }
  const cam = m.watch.find(w => w.kind === 'camera'); m.off = {};
  const camMenu = () => ({ n: 'Security camera', list: m.off.camera ? [] : [
    opt('Loop the picture', `Hacking +${AGENT.tech}`, [[19, 11], [19, 12], [19, 13]], () => work('Splicing the cable', 4, () => { const r = roll('Hacking', AGENT.tech); if (r.total >= 15) { m.off.camera = true; cam.cells.clear(); say(`${r.text}. It’s showing an empty corridor now.`, 'good'); } else { say(`${r.text}. The picture flickers.`, 'bad'); slip(); } })),
    opt('Cut the cable', 'someone will come and look', [[19, 11], [19, 12], [19, 13]], () => work('Cutting the cable', 1.5, () => { m.off.camera = true; cam.cells.clear(); say('The red light goes out. Someone will come and check.'); m.sounds.push({ n: 'the dead camera', start: 'A guard’s radio crackles: “Camera’s down.”', wait: 10, left: 1, r: 60, x: 20, y: 12, f: 0 }); }))] });

  m.menu = h => { const q = h.mate !== undefined ? m.mateMenu(h.mate) : h.guard ? m.guardMenu(h.guard) : h.thing ? { n: h.thing.n, list: h.thing.does(h.thing) } : h.win ? windowMenu(h.win, g.f) : h.wall ? wallMenu(h.wall) : h.door ? doorMenu(h.door) : h.lamp !== undefined ? lampMenu(g.f, h.lamp) : h.camera ? camMenu() : null; return q && { ...q, list: q.list.filter(Boolean) }; };
  // Throw something: it lands where you point, and guards go to look.
  m.toss = (x, y) => { if (m.coins < 1) return say('Nothing left to throw. Search the furniture.'); if (m.fight && !m.myTurn()) return say('Wait for your turn.'); if (Math.hypot(x - g.x, y - g.y) > 12 || !g.isFree(g.f, x, y) || !g.see[g.f][g.id(x, y)]) return say('You can’t throw it there. Pick a square you can see, within 12 yards.'); if (m.fight && !m.spend(0)) return; m.coins--; m.flash = { x, y, f: g.f, t: 1 }; if (!m.noise(x, y, g.f, 10, 'Clink. Someone’s going to look.')) say('Clink. Nobody close enough to hear.'); m.news++; };
}
