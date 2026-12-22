// The two scenes before a mission: Harker's briefing, and the planning table. They show the shared state and send orders; plan.js decides.
import { APPROACH, ENTRY, TASK, EXFIL, QUESTIONS, GEAR, SLOTS, budgetOf } from './plan.js';
import { AGENT } from './mission.js';

const $ = i => document.getElementById(i), NS = 'http://www.w3.org/2000/svg';
const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) if (k === 'data') Object.assign(e.dataset, v); else if (k in e) e[k] = v; else e.setAttribute(k, v); e.append(...kids.filter(k => k !== null && k !== undefined && k !== false)); return e; };
const svg = (tag, props, ...kids) => { const e = document.createElementNS(NS, tag); for (const k in props) e.setAttribute(k, props[k]); e.append(...kids); return e; };
const NUM = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'];

// The house as the architect drew it, from the same map the mission runs on
function blueprint(g, m, f) {
  const [x0, y0, x1, y1] = f ? [5, 5.4, 27, 19] : [1, 1, 31, 24], S = svg('svg', { viewBox: `${x0} ${y0} ${x1 - x0} ${y1 - y0}`, role: 'img', 'aria-label': f ? 'Plan of the upstairs floor' : 'Plan of the ground floor and garden' }), line = (a, b, c, d, cls) => S.append(svg('line', { x1: a, y1: b, x2: c, y2: d, class: cls })), P = m.plan, asked = k => m.asked.includes(k);
  const fl = g.map.floors[f], own = w => !(f && g.map.floors[0].walls.some(q => q.p.join() === w.p.join() && !g.inside(Math.floor(w.p[0]), Math.floor(w.p[1])) && !g.inside(Math.floor(w.p[0]) - 1, Math.floor(w.p[1])) && !g.inside(Math.floor(w.p[0]), Math.floor(w.p[1]) - 1)));
  for (const w of fl.walls) { const [a, b, c, d] = w.p; if (w.t === 'low') { S.append(svg('rect', { x: a, y: b, width: c - a, height: d - b, class: 'furn' })); continue; } if (!['wall', 'window', 'door'].includes(w.t) || !own(w)) continue; if (w.t === 'door') { const flat = b === d; line(a, b, flat ? a + (c - a) * 0.12 : a, flat ? b : b + (d - b) * 0.12, 'wall'); S.append(svg('path', { d: flat ? `M${a} ${b}L${a} ${b + 1}A1 1 0 0 0 ${a + 1} ${b}` : `M${a} ${b}L${a + 1} ${b}A1 1 0 0 1 ${a} ${b + 1}`, class: 'door' })); } else line(a, b, c, d, w.t); }
  const [sx, sy] = g.map.floors[0].stairs[0]; for (let i = 0; i < 4; i++) line(sx, sy + i * 0.35, sx + 2, sy + i * 0.35, 'thin');
  for (const s of fl.shapes) if (s.k === 'text' && !s.note && !/^Stairs/.test(s.txt)) S.append(svg('text', { x: s.p[0] + 0.5, y: s.p[1] + 0.5, class: 'room' }, s.txt));
  const note = (x, y, t) => S.append(svg('circle', { cx: x, cy: y, r: 0.35, class: 'mark' }), svg('text', { x: x + 0.6, y: y + 0.25, class: 'note' }, t)), route = w => S.append(svg('polyline', { points: w.beat.filter(b => b.f === f).map(b => `${b.x + 0.5},${b.y + 0.5}`).join(' '), class: 'route' }));
  if (asked('routes')) m.watch.forEach(w => w.kind === 'guard' && w.beat && route(w)); if (f && asked('code')) note(23, 14.6, 'code'); if (!f && asked('camera')) note(20, 12, 'cable'); if (f && asked('window')) note(7, 10.5, 'open'); if (!f && asked('key')) note(4.2, 19.4, 'key');
  const go = (x, y, u, v) => S.append(svg('path', { d: `M${x} ${y}l${u} ${v}`, class: 'way', 'marker-end': 'url(#tip' + f + ')' })), out = (x, y, u, v) => S.append(svg('path', { d: `M${x} ${y}l${u} ${v}`, class: 'way exit', 'marker-end': 'url(#tip' + f + ')' }));
  S.prepend(svg('defs', {}, svg('marker', { id: 'tip' + f, viewBox: '0 0 4 4', refX: 2, refY: 2, markerWidth: 3, markerHeight: 3, orient: 'auto-start-reverse' }, svg('path', { d: 'M0 0L4 2L0 4z', class: 'tip' }))));
  if (!f) { if (P.entry.includes('front')) go(16, 22.8, 0, -4); if (P.entry.includes('side')) go(29, 12, -3.2, 0); if (P.entry.includes('low')) go(3.4, 14, 2.8, 0); if (P.exfil === 'gate') out(17.4, 18.6, 0, 4); if (P.exfil === 'wall') out(14, 5, 0, -3); } else if (P.entry.includes('up')) go(5.3, 9, 1.6, 0);
  return el('figure', { className: 'print' }, S, el('figcaption', {}, f ? 'Upstairs' : 'Ground floor'));
}

let key = '', shown = '';
export function planroom(S, act) { // called every frame; redraws only when something changed
  const { g, m } = S.w, box = $('room_'); if (!m.scene || m.over) { if (!box.hidden) { box.hidden = true; key = shown = ''; document.body.classList.remove('before'); } return false; }
  const team = m.agents.map((a, i) => ({ n: i === S.me ? 'You' : a.sheet.name, i, away: a.away, gear: i === S.me ? m.gear : a.m.gear, ok: m.okay.includes(i) })).filter(a => !a.away), now = JSON.stringify([m.scene, m.plan, m.asked, m.questions, m.pool, m.points, team, m.watch.length, S.me]);
  if (now === key) return true; key = now; const focus = document.activeElement?.dataset?.f, top = box.scrollTop, scene = d => (v => () => act({ k: 'scene', d, v })), alone = team.length < 2; box.hidden = false; document.body.classList.add('before');
  const btn = (f, label, how, on, off, click) => el('button', { type: 'button', data: { f }, 'aria-pressed': String(!!on), disabled: !!off, onclick: click }, el('b', {}, label), how ? el('small', {}, how) : null);
  if (m.scene === 'brief') {
    const n = m.watch.length - 1;
    box.replaceChildren(el('article', { className: 'brief' }, el('header', {}, el('p', { className: 'stamp' }, 'Eyes only'), el('h1', {}, 'The Quiet House'), el('p', {}, 'Briefing by Harker, 21:40')),
      el('div', { className: 'says' }, el('p', {}, '“The owner is at the opera until half past ten. There’s a red folder in the safe in his study. Take it, leave our bug where it was, and be back on the street in ten minutes.'), el('p', {}, `He pays for ${NUM[n].toLowerCase()} guards and a camera, and he resents all of them, so they’re not the best. They do have guns.`), el('p', {}, 'If he comes home, hangs up his coat and notices nothing, you’ve done it properly. If he notices, I’ll hear about it, and then you’ll hear about it.”')),
      el('dl', {}, ...[['Objective', 'Swap the red folder for a bug, and get out'], ['Clean if', 'Nobody ever knows you were there'], ['Threat level', 'Medium'], ['Clock', '10 minutes, from your first step'], ['On site', `${NUM[n]} Security Guards, one camera`], ['Team', team.map(a => a.n).join(', ')]].map(([a, b]) => el('div', {}, el('dt', {}, a), el('dd', {}, b)))),
      el('footer', {}, btn('next', 'Plan the job', '', true, false, scene('next')()), alone ? btn('skip', 'Go in without a plan', '', false, false, scene('skip')()) : null, btn('menu', 'Menu', '', false, false, () => act({ k: 'pause', on: true })))));
  } else {
    const P = m.plan, pick = (d, list, cur) => el('div', { className: 'opts' }, ...Object.entries(list).map(([k, [n, how]]) => btn(d + k, n, how, Array.isArray(cur) ? cur.includes(k) : cur === k, d === 'task' && k === 'blow' && !team.some(a => 'Explosive pen' in a.gear), scene(d)(k)))), bonus = { Ghost: 'Stealth', Cover: 'talking', Breach: 'Breaching and Athletics' }, mine = Object.keys(m.gear).length, ok = m.okay.includes(S.me), full = m.planned();
    const sec = (n, t, how, ...k) => el('section', {}, el('h2', {}, t, how ? el('small', {}, how) : null), ...k);
    const lines = [['Approach', P.approach], ['Entry', P.entry.map(k => ENTRY[k][0]).join(' or ')], ['Objective', P.task && TASK[P.task][0]], ['Exfil', P.exfil && EXFIL[P.exfil][0]]];
    box.replaceChildren(el('article', { className: 'table' }, el('header', {}, el('h1', {}, 'The plan'), el('p', {}, 'Fill in all four and lock it: every check that follows it gets +2, until the plan breaks.'), btn('back', 'Briefing', '', false, false, scene('back')()), btn('menu', 'Menu', '', false, false, () => act({ k: 'pause', on: true }))),
      el('div', { className: 'left' }, el('div', { className: 'prints' }, blueprint(g, m, 0), blueprint(g, m, 1)),
        sec(1, 'Ask Harker', `${m.questions} truthful ${m.questions === 1 ? 'answer' : 'answers'} left`, el('div', { className: 'asks' }, ...Object.entries(QUESTIONS).map(([k, [q, a]]) => (m.asked.includes(k) ? el('p', { className: 'answer' }, el('b', {}, q), ` “${a}”`) : btn('ask' + k, q, '', false, !m.questions, scene('ask')(k))))))),
      el('div', { className: 'right' }, sec(2, 'Approach', '', pick('approach', APPROACH, P.approach)), sec(3, 'Entry', 'up to two', pick('entry', ENTRY, P.entry)), sec(4, 'The safe', '', pick('task', TASK, P.task)), sec(5, 'Exfil', '', pick('exfil', EXFIL, P.exfil)),
        sec(6, 'Requisition', `${m.points} points of your own, ${m.pool} shared. ${mine} of ${SLOTS} gadgets`, el('div', { className: 'gear' }, ...Object.entries(GEAR).map(([n, [cost, uses, how]]) => { const on = n in m.gear; return btn('buy' + n, `${n}, ${cost}`, `${how}${uses > 1 ? `. ${uses} uses` : ''}`, on, !on && (cost > m.points + m.pool || mine >= SLOTS), scene(on ? 'drop' : 'buy')(n)); })), ...team.filter(a => a.i !== S.me && Object.keys(a.gear).length).map(a => el('p', { className: 'carry' }, `${a.n}: ${Object.keys(a.gear).join(', ')}`)))),
      el('footer', {}, el('div', { className: 'three' }, ...lines.map(([a, b]) => el('p', {}, el('b', {}, a + ': '), b || '…')), el('p', {}, full ? `+2 to ${bonus[P.approach]}, and to every check the plan calls for. ${m.conts} contingencies to spend inside.` : 'Not finished yet. You can go without a plan, but there’s no +2.')),
        el('div', { className: 'go' }, alone ? null : el('p', {}, team.map(a => `${a.n}${a.ok ? ' ready' : ''}`).join(', ')), btn('ready', ok ? 'Not ready' : full ? (alone ? 'Lock the plan and go' : 'Lock it, I’m ready') : 'Go without a plan', '', !ok, false, scene('ready')(!ok))))));
  }
  if (shown === m.scene) { box.scrollTop = top; if (focus) box.querySelector(`[data-f="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true }); } else { shown = m.scene; box.scrollTop = 0; box.querySelector('footer button').focus({ preventScroll: true }); } return true;
}
