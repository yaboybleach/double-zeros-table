// Keeping several browsers in one mission. One of them hosts. If the host goes quiet, the next player takes over from their own copy.
import { world, perform, pack, unpack, adopt, glide, bits, unbits } from './sync.js';
import { MAX } from './party.js';
import { squad } from './squad.js';
import { tonight } from './night.js';

const SHAPE = 2; // of a saved mission. An older one starts over: its agents and guns don't exist any more
const EVERY = 170, BEAT = 1000, GONE = 7000, SAVE = 15000; // milliseconds between updates, heartbeats, giving up on someone, and saves
// `net` carries messages: { send(msg), on: null, save(state), load() }. Without one, you're playing alone.
// `nightly` shuffles the house: { goal, heat }. `intel` is what the station already knows about it.
// `team` is for one player running several agents: their sheets, the first one included.
export function session({ map, id, sheet, team = null, net, first, brief, ui, now = () => performance.now(), rand, nightly = null, intel = null }) {
  const s = { role: 'seek', w: null, me: 0, seats: [], run: '', ep: 0, host: null, sent: 0 }; const seen = {}; let n = 0, last = {}, lastSend = -1e9, lastHost = now(), lastHi = -1e9, lastPing = -1e9, lastSave = now(), began = now(), flush = false, ev = null, logged = 0, queue = [], hostHi = 0, asked = -1e9, wasFight = false, saved, resend = false, alone = now();
  const send = q => { if (net) { s.sent++; net.send(q); } }, say = q => JSON.parse(JSON.stringify(q)), events = () => (ev ||= { dice: [], log: [], fx: [] });
  const mine = q => q.id === id || q.with === id;
  const enter = seats => { s.w = world(map, seats.map(q => say(q.sheet)), rand, nightly ? tonight(s.run, nightly) : null); if (nightly && intel) s.w.m.recall(intel); s.seats = seats; s.me = Math.max(0, seats.findIndex(q => q.id === id)); s.w.p.me = s.me; s.w.p.use(s.me); if (s.squad) { s.squad.reset(); s.w.m.solo = s.w.p.squad = true; } logged = s.role === 'host' ? 0 : 1e9; wasFight = false; queue = []; ui.enter?.(s); };
  const whole = () => ({ v: SHAPE, run: s.run, ep: s.ep, host: id, seats: s.seats, d: pack(s.w, true), log: s.w.m.log.map(l => ({ t: l.t, k: l.k, by: l.by, id: l.id })) });
  const full = () => { last = {}; const d = pack(s.w); for (const k in d) last[k] = JSON.stringify(d[k]); resend = false; lastSend = now(); if (ev) ev.log = []; logged = s.w.m.said || 0; send({ t: 'full', n, ...whole() }); };
  function host(state) { // start running the mission, fresh or from what's known of it
    s.role = 'host'; s.host = id; s.ep = (state?.ep || s.ep || 0) + 1;
    if (state) { const had = !!s.w && s.run === state.run; s.run = state.run; if (!had) { enter(state.seats); s.w.m.log.splice(0, 9, ...state.log); s.w.m.said = Math.max(0, ...state.log.map(l => l.id)); } unpack(s.w, state.d, true); adopt(s.w, state.d.h); }
    else { s.run = Math.random().toString(36).slice(2, 8); enter(team ? team.map((t, i) => ({ id: i ? id + '+' + i : id, with: id, sheet: t })) : [{ id, sheet }]); if (brief) s.w.m.scene = 'brief'; } logged = s.w.m.said || 0;
    s.seats.forEach((q, i) => { s.w.p.leave(i, !mine(q) && now() - (seen[q.id] ?? -1e9) > GONE); }); if (!s.seats.some(q => q.id === id)) seat(id, sheet); s.w.p.me = s.me = s.seats.findIndex(q => q.id === id); if (s.w.p.agents[s.me]?.away) s.w.p.leave(s.me, false); s.w.p.use(s.me); full(); ui.role?.(s);
  }
  const seat = (who, sh) => { let i = s.seats.findIndex(q => q.id === who); if (i < 0) { if (s.seats.length >= MAX || !sh || s.w.m.over) return -1; i = s.w.p.add(say(sh)); if (i < 0) return -1; s.seats.push({ id: who, sheet: say(sh) }); s.w.p.run(i, () => s.w.m.say(`${sh.name} has joined the mission.`, 'good')); } s.w.p.leave(i, false); return i; };
  // What the team has seen of the building so far, this time and before
  s.learned = () => { const { g, m } = s.w, W = map.w, rooms = g.known.map((a, k) => { const all = a.slice(); if (m.found.rooms) unbits(m.found.rooms[k], all); return bits(all); }), seen = g.known.map((a, k) => { const all = a.slice(); unbits(rooms[k], all); return all; }); return { rooms: seen.some(a => a.some((v, i) => v && g.inside(i % W, Math.floor(i / W)))) ? rooms : null, cellar: seen[2].some((v, i) => v && g.roomAt(2, i % W, Math.floor(i / W))) }; };
  s.again = () => { if (s.role !== 'host') return; const old = s.w.m, kit = new Map(s.seats.map((q, i) => [q.id, s.w.p.run(i, () => Object.keys(old.gear))])), plan = { ...old.plan, locked: false, bonus: false, why: '' }, asked = old.asked, { rooms, cellar } = s.learned(), found = { ...old.found, rooms, cellar }; const keep = s.seats.filter((q, i) => mine(q) || !s.w.p.agents[i].away); s.run = Math.random().toString(36).slice(2, 8); enter(keep); if (brief) { const { m } = s.w; m.scene = 'brief'; m.talk = { k: 'again' }; m.plan = plan; m.asked = asked; m.found = found; m.tried = [...old.tried]; m.questions = old.questions; m.conts = old.conts + (old.used?.length || 0); keep.forEach((q, i) => s.w.p.run(i, () => kit.get(q.id)?.forEach(n => m.sceneDo('buy', n)))); } logged = 0; n++; full(); };
  s.act = o => { if (!s.w) return; if (s.role === 'host') { const r = perform(s.w, s.squad && s.seats[o.as] ? o.as : s.me, o); flush = true; s.w.p.use(s.me); return r; } send({ t: 'o', id, o }); };

  function get(q) {
    if (s.role === 'out') return;
    const t = now(), who = q.id || q.host; if (who) { const back = t - (seen[who] ?? -1e9) > GONE; seen[who] = t; if (s.role === 'host' && back) { const i = s.seats.findIndex(x => x.id === who); if (i >= 0 && s.w.p.agents[i].away) { s.w.p.leave(i, false); resend = true; } } }
    if (q.t === 'full' || q.t === 's') {
      if (q.ep < s.ep || (q.host === id && s.role === 'host')) return; if (s.role === 'host') { if (q.ep === s.ep && q.host > id) return; s.role = 'watch'; ui.role?.(s); } // someone else is running it now
      s.ep = q.ep; lastHost = t; if (s.host !== q.host) { s.host = q.host; ui.role?.(s); }
      if (q.t === 'full') { if (!q.seats.some(x => x.id === id)) { if (s.role === 'seek' && (q.seats.length >= MAX || q.d.s.over)) { s.role = 'out'; ui.shut?.(q.d.s.over ? 'That mission is already over. Ask the host to start another.' : 'That team already has four agents.'); } if (s.role === 'seek' || s.role === 'out') { began = t; return; } } s.role = 'watch'; queue = [q]; n = q.n; if (document_hidden()) drain(true); return; }
      if (s.role !== 'watch' || !s.w && !queue.length) return; if (q.n !== n + 1 || q.run !== (queue.findLast?.(x => x.run)?.run ?? s.run)) { if (t - asked > 1000) { asked = t; send({ t: 'more', id }); } return; } n = q.n; queue.push(q); if (document_hidden()) drain(true); return;
    }
    if (q.t === 'bye') { seen[q.id] = -1e9; if (s.role === 'watch' && q.id === s.host) lastHost = Math.min(lastHost, t - GONE - 1); return; } // they left on purpose, so don't wait for them
    if (q.t === 'hi' && s.role === 'watch' && q.id === s.host) hostHi ||= t;
    if (s.role !== 'host') return; if (q.t === 'hi') { const i = seat(q.id, q.sheet); resend = true; if (i < 0) full(); } else if (q.t === 'more') resend = true;
    else if (q.t === 'o') { const i = s.seats.findIndex(x => x.id === q.id); if (i >= 0 && q.o) { perform(s.w, i, q.o); flush = true; s.w.p.use(s.me); } }
  }
  if (team?.length > 1) s.squad = squad(s); s.pick = i => { if (!s.squad || !s.seats[i] || i === s.me || s.w.m.agents[i]?.m.tied) return false; perform(s.w, s.me, { k: 'hold' }); s.w.p.sync(); s.me = s.w.p.me = i; s.w.p.use(i); s.squad.wait.delete(i); s.squad.at = null; s.w.m.news++; return true; };
  const document_hidden = () => ui.hidden?.() || false; if (net) net.on = get;

  // ---- the host: run the rules, then send what changed
  function gather() {
    const { m } = s.w; const add = m.log.filter(l => l.id > logged); if (add.length) { logged = m.said; events().log.push(...add.map(l => ({ t: l.t, k: l.k, by: l.by, id: l.id }))); } for (const q of m.fx) if (!q.sent) { q.sent = true; events().fx.push(strip(q)); } if (m.fx.length > 30) m.fx.splice(0, m.fx.length - 30); if (m.flash && !m.flash.sent) { m.flash.sent = true; events().flash = strip(m.flash); }
    const hold = !!m.fight || wasFight || !!m.hold; if (m.dice.length || m.rolled) { const dice = m.dice.splice(0), rolled = m.rolled; m.rolled = null; m.hold = false; ui.dice?.(dice, rolled, hold); const e = events(); e.dice.push(...dice); if (rolled) e.rolled = rolled; e.hold = hold || e.hold; flush = true; } wasFight = !!m.fight;
  }
  const strip = ({ sent, ...q }) => ({ ...q });
  function publish() { // no more than one message every EVERY milliseconds, whatever happens
    const t = now(); if (!net || t - lastSend < (flush ? 60 : EVERY)) return; if (resend) { full(); return; } const d = pack(s.w), out = {}; let any = false; for (const k in d) { const j = JSON.stringify(d[k]); if (j !== last[k]) { last[k] = j; out[k] = d[k]; any = true; } }
    if (!any && !ev && t - lastSend < BEAT) return; const q = { t: 's', n: ++n, run: s.run, ep: s.ep, host: id, d: out }; if (ev) q.ev = ev; ev = null; flush = false; lastSend = t; send(say(q));
  }
  // ---- everyone else: apply updates in order, waiting for the dice where the host did
  function drain(quick) {
    while (queue.length) {
      const q = queue[0]; if (!quick && queue.length < 14 && ui.busy?.()) return;
      if (q.t === 'full') { queue.shift(); if (!s.w || q.run !== s.run || q.seats.length < s.seats.length) { s.run = q.run; const rest = queue; enter(q.seats); queue = rest; } else for (let i = s.seats.length; i < q.seats.length; i++) { s.w.p.add(say(q.seats[i].sheet)); s.seats.push(q.seats[i]); } s.w.m.log.splice(0, 9, ...q.log); unpack(s.w, q.d, true); s.know = q.d.h; ui.role?.(s); continue; }
      if (q.ev && !q.shown) { q.shown = true; if (q.ev.dice.length || q.ev.rolled) { if (!quick) ui.dice?.(q.ev.dice, q.ev.rolled, q.ev.hold && queue.length < 6); if (!quick && ui.busy?.()) return; } }
      queue.shift(); const { m } = s.w; if (q.ev) { m.log.push(...q.ev.log); while (m.log.length > 5) m.log.shift(); m.fx.push(...q.ev.fx); if (m.fx.length > 30) m.fx.splice(0, m.fx.length - 30); if (q.ev.flash) m.flash = q.ev.flash; } unpack(s.w, q.d);
    }
  }
  const ranks = () => s.seats.filter(q => q.id !== s.host && (q.id === id || now() - (seen[q.id] ?? -1e9) < 5000)).findIndex(q => q.id === id);
  s.bye = () => { if (s.role === 'host') { resend = false; lastSend = -1e9; publish(); if (net?.save && (nightly || !s.w.m.over)) net.save(s.w.m.over ? { ep: s.ep, done: true } : say(whole())); } send({ t: 'bye', id }); s.role = 'out'; };
  s.present = i => { const q = s.seats[i]; return !!q && (mine(q) || !s.w.p.agents[i]?.away); };
  // Called every frame, and from a timer while the tab is hidden
  s.step = (dt, paused) => {
    const t = now();
    if (s.role === 'out') return; if (s.role === 'seek') { if (first || !net) { first = false; return host(null); } if (t - lastHi > 1000) { lastHi = t; send({ t: 'hi', id, sheet }); } if (t - began > 3500 && !queue.length && saved === undefined) { saved = null; const go = q => { if (s.role !== 'seek' || queue.length) return; const cells = Math.ceil(map.w * map.h / 6), fits = q?.v === SHAPE && q.d?.h?.known?.length === map.floors.length && q.d.h.known[0].length === cells; if (!fits && q?.ep) s.ep = q.ep; host(fits ? q : null); }, had = net.load?.(); if (had?.then) had.then(go, () => ui.shut?.('Couldn’t load the mission. Refresh the page to try again.')); else go(had); } return; }
    if (s.role === 'watch') {
      drain(document_hidden()); if (!s.w) return; if (t - lastPing > 2000) { lastPing = t; send({ t: 'ping', id }); } if (!ui.busy?.()) glide(s.w, dt); const quiet = t - lastHost;
      if ((hostHi && t - hostHi > 1500 && quiet > 1500 && ranks() === 0) || (quiet > GONE && quiet > GONE + 1500 * Math.max(0, ranks()))) { const { m, p } = s.w; hostHi = 0; m.all(() => {}); drain(true); const d = pack(s.w, true); d.h = { ...d.h, ...(s.know ? { going: true, odd: s.know.odd, watch: d.h.watch.map((w, i) => ({ ...s.know.watch[i], fooled: w.fooled })) } : {}) }; d.h.sounds = []; host({ run: s.run, ep: s.ep, seats: s.seats, d, log: m.log }); m.say('The host dropped out, so another player’s browser has taken over.'); p.use(s.me); } if (s.role === 'watch' && hostHi && quiet < 1000) hostHi = 0; return;
    }
    s.seats.forEach((q, i) => { if (!mine(q) && !s.w.p.agents[i].away && t - (seen[q.id] ?? -1e9) > GONE) { s.w.p.leave(i, true); s.w.p.run(i, () => s.w.m.say(`${q.sheet.name} has lost the connection. Their agent sits this out until they’re back.`, 'bad')); } });
    let up = 0; s.w.m.each(() => { up++; }); if (up || s.w.m.over) alone = t; else if (t - alone > 15000) s.w.m.end('Downed', 'Nobody still connected is on their feet.'); // the rest may be offline
    if (!paused) { if (s.w.m.paused == null) { s.squad?.tick(); s.w.p.tick(dt); } gather(); } publish(); if (net?.save && t - lastSave > SAVE && !s.w.m.over) { lastSave = t; net.save(say(whole())); }
  };
  return s;
}
// Two tabs of the same browser, for testing without the internet
export function tabs(code) { const c = new BroadcastChannel('dz-' + code), net = { on: null, send: q => c.postMessage(q), save: q => { try { localStorage.setItem('dz-save-' + code, JSON.stringify(q)); } catch { /* private window */ } }, load: () => { try { return JSON.parse(localStorage.getItem('dz-save-' + code)); } catch { return null; } }, close: () => c.close() }; c.onmessage = e => net.on?.(e.data); return net; }
