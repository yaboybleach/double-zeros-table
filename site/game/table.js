// The dice, the turn tracker and the character sheet. They show what happened; the rules live elsewhere.
import { GUNS, kitOf } from './fight.js';
import { ITEMS } from './kit.js';
import { AB, SKILL } from '../rules.js';
import { SKILLS, bonusOf } from './improvise.js';
import { AGENT } from './mission.js';

const $ = i => document.getElementById(i), el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }, sign = n => (n < 0 ? '−' : '+') + Math.abs(n);
const still = matchMedia('(prefers-reduced-motion: reduce)'), SPIN = 620, READ = 520;
// One die. It tumbles through random faces, then stops on its number.
function die(sides, value, lost) {
  const b = el('b', `die d${sides}`), n = el('i'); b.append(n); const stop = () => { n.textContent = value; b.classList.remove('spin'); if (lost) b.classList.add('lost'); if (sides === 20 && value === 20) b.classList.add('best'); if (sides === 20 && value === 1) b.classList.add('worst'); };
  if (still.matches) stop(); else { b.classList.add('spin'); const id = setInterval(() => { n.textContent = 1 + Math.floor(Math.random() * sides); }, 60); b.stop = () => { clearInterval(id); stop(); }; } return b;
}
const pair = (dice, keep) => { let used = false; return dice.map(v => { const mine = v === keep && !used; if (mine) used = true; return die(20, v, !mine); }); };
export function dicetray() {
  let timers = [], live = []; const later = (f, t) => timers.push(setTimeout(f, t)), clear = () => { timers.forEach(clearTimeout); timers = []; }, land = () => { live.forEach(d => d.stop?.()); live = []; };
  const box = $('dice'), api = { until: 0, busy: () => performance.now() < api.until };
  api.skip = () => { land(); box.querySelectorAll('.after').forEach(e => { e.style.visibility = 'visible'; }); api.until = 0; };
  api.roll = (list, hold) => { // hold: the game waits for these dice
    clear(); land(); box.replaceChildren(); box.hidden = false; const spin = still.matches ? 0 : SPIN;
    for (const q of list) { const r = el('p'), after = el('span', 'after'); r.append(el('span', 'who', `${q.who}: ${q.label}`)); if (q.secret) { const d = die(20, '?'); live.push(d); r.append(d); after.append(el('strong', q.ok ? 'bad' : 'good', q.ok ? 'Hit' : 'Miss')); } else { const ds = pair(q.dice, q.keep); live.push(...ds); r.append(...ds); after.append(` ${sign(q.mod)} = `, el('strong', '', q.total)); if (q.ok !== undefined) after.append(` ${q.ok ? 'hit' : 'miss'}`); }
      if (q.impact) { const d = die(6, q.impact); live.push(d); after.append(' ', d, ` ${q.result} damage`); } after.style.visibility = spin ? 'hidden' : 'visible'; r.append(after); box.append(r); }
    later(() => { land(); box.querySelectorAll('.after').forEach(e => { e.style.visibility = 'visible'; }); }, spin); api.until = hold ? performance.now() + spin + READ : 0; api.shown = performance.now() + spin; later(() => { box.hidden = true; }, spin + (hold ? 1300 : 1700));
  };
  api.initiative = ({ order, side, why }, name, face) => { // everyone rolls at once, then the list sorts itself
    clear(); land(); box.hidden = true; const card = $('init'), spin = still.matches ? 0 : 850, mixed = [...order].sort((a, b) => (b.i ?? -1) - (a.i ?? -1)); card.replaceChildren(el('h2', '', 'Roll for initiative')); const ul = el('ol'), says = el('p', 'after', `${side === 'players' ? 'Players' : 'Guards'} go first. ${why}`); says.style.visibility = 'hidden'; card.append(ul, says); card.hidden = false;
    const rows = mixed.map(o => { const li = el('li'), ds = pair(o.dice, o.keep), t = el('span', 'after', ` ${sign(o.mod)} = `); live.push(...ds); t.append(el('strong', '', o.init)); t.style.visibility = 'hidden'; li.append(face(o), el('span', 'who', name(o) + (o.surprised ? ', surprised' : ''))); li.append(...ds, t); ul.append(li); return [o, li, t]; });
    later(() => { land(); rows.forEach(([, , t]) => { t.style.visibility = 'visible'; }); }, spin); later(() => { ul.append(...order.map(o => rows.find(r => r[0] === o)[1])); ul.classList.add('sorted'); says.style.visibility = 'visible'; }, spin + 550);
    api.until = performance.now() + spin + 1900; api.shown = performance.now() + spin; later(() => { card.hidden = true; }, spin + 1900); api.endInit = () => { clear(); land(); card.hidden = true; api.until = 0; };
  };
  api.clear = () => { clear(); land(); box.hidden = true; $('init').hidden = true; api.until = 0; }; return api;
}
// A head-and-shoulders picture cut from the sprite sheet
export const portrait = (sheet, dim) => { const c = el('canvas', 'face'); c.width = 16; c.height = 16; const x = c.getContext('2d'); if (sheet) { if (dim) x.globalAlpha = 0.45; x.drawImage(sheet, 6, 1, 16, 16, 0, 0, 16, 16); } return c; };
let last = '';
export const forget = () => { last = ''; };
export function tracker(m, faces, team) { // both sides, in the margin, with the side whose turn it is lit up
  const q = m.tracker(), box = $('order'), mine = team && q && m.agents.map((a, i) => (i === m.cur ? { down: m.down, f: m.fight.mine } : { down: a.m.down, f: a.fight === m.fight ? a.f.mine : null })).filter(a => !a.down), key = JSON.stringify([q, mine && mine.map(a => !!a.f)]); if (key === last) return; last = key; box.hidden = !q; if (!q) return;
  $('round').textContent = `Round ${q.round}`; $('mood').textContent = q.quiet ? 'Sneaking' : 'Fighting';
  const side = (name, list) => { const on = q.side === name, s = el('section', on ? 'on' : ''), h = el('h3', '', name === 'players' ? 'Players' : 'Guards'); if (on) { s.setAttribute('aria-current', 'true'); h.append(el('small', '', 'Their turn')); if (name === 'players' && !list.find(p => p.me)?.out) h.lastChild.textContent = 'Your turn'; } const ul = el('ul'); for (const p of list) { const li = el('li', p.out || p.gone ? 'gone' : ''), t = el('div'); t.append(el('b', '', q.players.length + q.guards.length > 5 ? p.n.replace(/^The /, '') : p.n), el('span', '', [p.state, ...p.tags].filter(Boolean).join(', '))); li.append(portrait(p.i !== undefined ? faces.me(p.i) : p.met ? faces.guard() : null, p.out), t); ul.append(li); } s.append(h, ul); return s; };
  const seen = q.guards.filter(p => p.met), hid = q.guards.length - seen.length; $('cards').className = q.players.length + seen.length > 5 ? 'many' : ''; const ours = () => { const s = el('section', q.side === 'players' ? 'on' : ''), h = el('h3', '', 'Your squad'), done = mine.filter(a => !a.f).length; if (q.side === 'players') { s.setAttribute('aria-current', 'true'); h.append(el('small', '', 'Your turn')); } s.append(h, el('span', '', q.side === 'players' ? `${done} of ${mine.length} done` : 'Waiting for the guards')); return s; };
  $('cards').replaceChildren(team ? ours() : side('players', q.players), side('guards', hid ? [...seen, { n: hid > 1 ? `${hid} unseen` : 'Someone unseen', state: '', tags: [] }] : seen));
}
export function sheet(m, R, face) {
  const S = AGENT, saves = S.saves, box = $('sheetbody'), part = (t, ...k) => { const s = el('section'); s.append(el('h3', '', t), ...k); return s; }, rows = (...r) => { const d = el('dl'); r.forEach(([a, b]) => { const w = el('div'); w.append(el('dt', '', a), el('dd', '', b)); d.append(w); }); return d; };
  const head = el('header'), t = el('div'); t.append(el('h2', '', S.name), el('p', '', `${S.cls}, Clearance Level ${S.cl}. ${R.about}`)); head.append(portrait(face), t);
  const stats = el('ul', 'stats'); S.st.forEach((v, i) => { const li = el('li'); li.append(el('span', '', AB[i]), el('b', '', sign(S.mods[i])), el('small', '', `${v}, save ${sign(S.mods[i] + (saves.includes(i) ? S.pb : 0))}`)); if (saves.includes(i)) li.className = 'prof'; stats.append(li); });
  const top = rows(['HP', `${m.hp} of ${S.hp}`], ['Armor Class', m.armor()], ['Speed', `${S.speed} yards`], ['Initiative', sign(S.mods[1])], ['Spycraft Points', `${m.spy} of ${S.sp}`], ['Proficiency', sign(S.pb)]); top.className = 'top';
  const skills = el('ul', 'skills'); SKILLS.forEach(s => { const li = el('li', S.skills.includes(s) ? 'prof' : ''); li.append(el('span', '', s), el('small', '', AB[SKILL[s]]), el('b', '', sign(bonusOf(s)))); skills.append(li); });
  const now = [m.stun && 'Stunned', m.prone && 'Prone', m.wounds.length && `Bleeding, ${m.wounds.reduce((a, b) => a + b, 0)} a round`, m.fight?.hidden && 'Hidden'].filter(Boolean), guns = el('ul', 'gear');
  const kit = kitOf(S), arm = (n, q, more, quiet) => { const li = el('li'), k = q.stat === 'STR' ? S.mods[0] : q.stat === 'DEX' ? S.mods[1] : Math.max(S.mods[0], S.mods[1]); li.append(el('b', '', n + (m.gun === n ? ', in hand' : '')), el('span', '', `${sign(k + S.pb)} to hit, ${q.dice.join('d')}${k ? sign(k) : ''}${more}. ${quiet}.`)); guns.append(li); };
  for (const n of kit.guns) arm(n, GUNS[n], `, ${GUNS[n].near} yards, ${m.rounds[n]} of ${GUNS[n].mag} rounds`, GUNS[n].quiet ? 'Quiet' : 'Loud'); const b = m.blade(); arm(b.n, b, m.knives ? `, ${m.knives} to throw` : '', 'Silent');
  if (S.kit) for (const n of [kit.armor, kit.shield ? 'Riot shield' : '', ...Object.keys(kit.gear)].filter(Boolean)) { const li = el('li'); li.append(el('b', '', n), el('span', '', ITEMS[n].d)); guns.append(li); }
  const feats = el('ul', 'gear'); for (const [l, n, d] of R.features) { const li = el('li'); li.append(el('b', '', n), el('span', '', d)); feats.append(li); } for (const [n, d] of [['Perfect Shot', '2 Spycraft Points. Automatic hit. Used from the menu when you click a guard in a fight.'], ['Adrenaline Burst', '1 Spycraft Point. Heal 1d8 + 1.']]) { const li = el('li'); li.append(el('b', '', n), el('span', '', d)); feats.append(li); }
  const carry = rows(['Lockpicks', Math.max(0, m.picks + 1)], ['Spare magazines', m.spare], ['First aid uses', m.aid], ['Things to throw', m.coins], ...(m.pocket?.length ? [['Pocketed', m.pocket.join(', ')]] : []), ['The red folder', m.folder ? 'Yes' : 'Not yet'], ['The bug', m.bug ? 'Planted' : 'In your pocket'], ['Guard’s radio', m.radio ? 'Yes' : 'No']);
  const left = el('div'), right = el('div'); left.append(part('Skills', skills), part('Carrying', carry)); right.append(part(S.kit ? 'Kit' : 'Weapons', guns), part('Features', feats)); const cols = el('div', 'cols'); cols.append(left, right); box.replaceChildren(head, stats, top, el('p', 'conds', now.length ? `Conditions: ${now.join('. ')}.` : 'No conditions.'), cols);
}
