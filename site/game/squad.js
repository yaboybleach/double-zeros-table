// Playing alone with several agents: who you're controlling, who follows, and the cards down the left side.
// The rules treat each of them as a teammate. This file only decides who gets the next order, and walks the followers.
const FACE = { Infiltrator: 'infiltrator', Bruiser: 'bruiser', Faceman: 'faceman', Handler: 'handler', Sharpshooter: 'sharpshooter', 'Tech Operative': 'tech', Recruit: 'recruit' };
export const bust = q => new URL(`art/agent-${q?.face || FACE[q?.cls || q] || 'infiltrator'}.png`, import.meta.url).href; // an agent's sheet, or just a skillset
export const short = n => n.replace(/^The /, '');

// ---- moving together. Followers go where the leader has been: only through doors the squad has used, never into a guard's view.
export function squad(s) {
  const q = { split: false, wait: new Set(), doors: new Set(), why: [], at: null };
  q.reset = () => { q.split = false; q.wait.clear(); q.doors.clear(); q.why = []; q.at = null; };
  q.follows = i => !q.split && i !== s.me && !q.wait.has(i);
  q.tick = () => {
    const { g, m, p } = s.w; if (m.scene || m.over || m.paused != null) return; p.use(s.me);
    const lead = { x: g.x, y: g.y, f: g.f, sneak: g.sneak }, was = q.at; q.at = lead; if (was && was.f === lead.f && Math.max(Math.abs(was.x - lead.x), Math.abs(was.y - lead.y)) === 1) { const d = g.doorAt(lead.f, was.x, was.y, lead.x, lead.y); if (d) q.doors.add(d.id); }
    if (m.fight || q.split || m.down || p.frozen()) return; p.sync();
    const W = g.map.w, danger = (f, x, y) => m.watch.some(w => !w.out && !w.grip && !(w.fooled > 0) && !m.off?.[w.kind] && w.f === f && w.cells.has(y * W + x)), ends = m.agents.filter((a, i) => i !== s.me && !a.away).map(a => { const e = a.g.path.at(-1) || [a.g.x, a.g.y]; return [a, e[0], e[1], a.g.f]; });
    m.agents.forEach((a, i) => { if (!q.follows(i) || a.away || a.m.down || a.m.ask || a.m.load) return; p.run(i, () => {
      if (g.job || g.then || g.next || g.wait > 0) return; if (g.sneak !== lead.sneak) m.setSneak(lead.sneak);
      if (g.path.length) { if (g.path.some(([x, y]) => danger(g.f, x, y))) { g.path = g.path.slice(0, +g.moving); q.why[i] = 'Holding back'; } return; } if (g.moving) return;
      let way; if (g.f === lead.f) { way = g.path2(g.f, g.x, g.y, lead.x, lead.y); if (way && way.length <= 2) { q.why[i] = ''; return; } }
      else for (const id of g.stairs) { const link = g.linkAt(g.f, id % W, Math.floor(id / W)); if (Math.sign(g.map.level[link[0]] - g.map.level[g.f]) !== Math.sign(g.map.level[lead.f] - g.map.level[g.f])) continue; const t = g.path2(g.f, g.x, g.y, id % W, Math.floor(id / W)); if (t && (!way || t.length < way.length)) way = t; }
      if (!way) { q.why[i] = 'Can’t follow'; return; }
      let [x, y] = [g.x, g.y]; for (const [u, v] of way) { const d = g.doorAt(g.f, x, y, u, v); if (d && !q.doors.has(d.id)) { q.why[i] = 'Can’t follow'; return; } x = u; y = v; }
      if (g.f === lead.f) { way.pop(); while (way.length && ends.some(([o, u, v, f]) => o !== a && f === g.f && u === way.at(-1)[0] && v === way.at(-1)[1])) way.pop(); } if (!way.length) { q.why[i] = ''; return; }
      const stop = way.findIndex(([u, v]) => danger(g.f, u, v)); if (stop >= 0) { way.length = stop; q.why[i] = 'Holding back'; if (!way.length) return; } else q.why[i] = '';
      g.hid = null; g.path = way; const mine = ends.find(e => e[0] === a); if (mine) [mine[1], mine[2]] = way.at(-1);
    }); });
  };
  return q;
}

// ---- the cards
const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); Object.assign(e, props); e.append(...kids.filter(Boolean)); return e; };
export function cards(box, s, pick) {
  let shown = '', at = -1e9; const list = el('div', { className: 'mates' }), modes = el('div', { className: 'modes' }), mode = (t, k, v) => { const b = el('button', { type: 'button' }, t, k && el('kbd', {}, k)); b.onclick = () => { s.squad.split = v; s.squad.wait.clear(); shown = ''; b.blur(); }; return b; }, both = [mode('Together', '', false), mode('Split up', 'G', true)]; modes.setAttribute('role', 'group'); modes.setAttribute('aria-label', 'How the squad moves'); modes.append(...both); box.replaceChildren(modes, list);
  const state = i => {
    const { g, m, p } = s.w, a = m.agents[i], on = i === s.me, q = s.squad, f = m.fight, where = () => p.run(i, () => (g.f && g.inside(g.x, g.y) ? g.map.floors[g.f].name + ', ' : '') + g.room()); const n = on ? m : a.m, b = on ? g : a.g;
    if (n.dead) return 'Dead'; if (n.tied) return 'Held prisoner'; if (n.down) return `Down, ${n.temp} left`; if (n.ask) return 'About to be seen';
    if (f) { const mine = on ? f.mine : a.fight === f ? a.f.mine : null; return mine ? (on ? `${mine.move} yards, ${mine.act ? '1 action' : 'no action'}` : 'Ready') : f.side === 'players' ? 'Done' : where(); }
    if (b.job) return b.job.label; if (b.hid) return 'Hidden'; if (q.split) return where(); return on ? 'Leading' : q.wait.has(i) ? 'Waiting here' : q.why[i] || 'Following';
  };
  return now => {
    if (now - at < 120) return; at = now; const { m } = s.w, f = m.fight, rows = m.agents.map((a, i) => { const n = i === s.me ? m : a.m; return { i, n: short(a.sheet.name), cls: { cls: a.sheet.cls, face: a.sheet.face }, hp: Math.max(0, n.hp), max: a.sheet.hp, now: state(i), on: i === s.me, off: n.down || (f?.side === 'players' && !(i === s.me ? f.mine : a.fight === f && a.f.mine)), hot: !!n.ask || (n.down && !n.tied) || n.wounds.length > 0, wait: !f && !s.squad.split && i !== s.me && !n.down ? (s.squad.wait.has(i) ? 'Follow' : 'Wait') : '' }; }), key = JSON.stringify([rows, s.squad.split, !!f]);
    if (key === shown) return; shown = key; modes.hidden = !!f; both.forEach((b, k) => b.setAttribute('aria-pressed', String(s.squad.split === !!k))); const focus = document.activeElement?.closest?.('#squad') ? document.activeElement.dataset.f : null;
    list.replaceChildren(...rows.map(r => { const c = el('div', { className: 'mate_' + (r.on ? ' on' : '') + (r.off ? ' off' : '') }), b = el('button', { type: 'button', className: 'who_' }, el('span', { className: 'pic' }, el('img', { src: bust(r.cls), alt: '' }), el('i', {}, r.i + 1)), el('span', { className: 'txt' }, el('b', {}, r.n), el('span', { className: 'hp' + (r.hp <= r.max / 2 ? ' low' : '') }, el('u', { style: `width:${Math.round(100 * r.hp / r.max)}%` })), el('span', { className: 'now' + (r.hot ? ' hot' : '') }, r.now))); b.dataset.f = 'm' + r.i; b.setAttribute('aria-pressed', String(r.on)); b.setAttribute('aria-label', `Switch to ${r.n}, key ${r.i + 1}. HP ${r.hp} of ${r.max}. ${r.now}`); b.title = `HP ${r.hp} of ${r.max}`; b.onclick = () => { pick(r.i); b.blur(); }; c.append(b);
      if (r.wait) { const w = el('button', { type: 'button', className: 'hold' }, r.wait); w.dataset.f = 'w' + r.i; w.setAttribute('aria-label', `${r.wait}: ${r.n}`); w.onclick = () => { const q = s.squad.wait; q.has(r.i) ? q.delete(r.i) : q.add(r.i); if (q.has(r.i)) s.w.p.run(r.i, () => { const { g } = s.w; if (!g.job) g.path = g.path.slice(0, +g.moving); }); shown = ''; w.blur(); }; c.append(w); } return c; }));
    if (focus) list.querySelector(`[data-f="${focus}"]`)?.focus({ preventScroll: true });
  };
}

// ---- before the mission: choose one to four agents
const WHAT = { Recruit: 'No skillset, no features, no complaints.', Infiltrator: 'Slips past people and through locks. Quiet takedowns.', Bruiser: 'Breaks doors and holds people. Hard to put down.', Faceman: 'Talks to guards, and gets believed.', Handler: 'Directs the team and calls in favors.', Sharpshooter: 'Finds a spot and watches over everyone else.', 'Tech Operative': 'Cameras, codes and anything with a wire in it.' };
export function choose(box, agents, { start, back, note, had = [], max = 4, loose = false }) {
  let team = had.filter(i => agents[i]).slice(0, max); if (!team.length) team = [0]; const slots = el('div', { className: 'slots' }), grid = el('div', { className: 'six' }), count = el('p', {}), go = el('button', { type: 'button', className: 'go' }, 'Meet Harker'); count.setAttribute('aria-live', 'polite'); go.onclick = () => team.length && start(team.map(i => agents[i]), team);
  const face = a => el('img', { src: bust(a.sheet), alt: '' }), sign = n => (n < 0 ? '−' : '+') + Math.abs(n), all = agents.map((a, i) => { const b = el('button', { type: 'button', className: 'agent_' }, el('span', { className: 'photo_' }, face(a)), el('span', {}, el('b', {}, a.sheet.name), el('strong', {}, `HP ${a.sheet.hp}, Stealth ${sign(a.sheet.stealth)}`), el('span', {}, `${a.id || a.sheet.kit ? `${a.sheet.cls}. ` : ''}${WHAT[a.sheet.cls] || ''}`)), el('i', {})); b.onclick = () => { team = team.includes(i) ? team.filter(k => k !== i) : team.length >= max ? team : [...team, i]; draw(); }; return b; }); grid.append(...all);
  const draw = () => { all.forEach((b, i) => { const n = team.indexOf(i); b.setAttribute('aria-pressed', String(n >= 0)); b.classList.toggle('full', team.length >= max && n < 0); b.lastChild.textContent = n >= 0 ? n + 1 : ''; }); slots.replaceChildren(...[0, 1, 2, 3].slice(0, max).map(k => el('span', { className: team[k] === undefined ? 'free' : '' }, team[k] === undefined ? k + 1 : face(agents[team[k]])))); go.disabled = !team.length; count.replaceChildren(el('b', {}, team.length ? `${team.length} ${team.length > 1 ? 'agents' : 'agent'}, ${loose ? 'about ' : ''}${team.length * 2} guards. ` : 'Pick someone.'), !team.length ? '' : loose ? 'It changes every night.' : 'Two guards for every agent.'); };
  draw(); box.className = 'team_'; box.replaceChildren(el('div', { className: 'head_' }, el('div', {}, el('h1', {}, 'Who’s going in?'), el('p', {}, `Playing alone, you run the whole team. Pick ${['', 'one', 'one or two', 'one to three', 'one to four'][max]}.`)), slots), grid, el('div', { className: 'foot_' }, go, back && (() => { const b = el('button', { type: 'button', className: 'back_' }, 'Back'); b.onclick = back; return b; })(), count, note && el('p', { className: 'note_' }, note)));
}
