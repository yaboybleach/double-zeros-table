// Enemy files: a tab on the edge of every Spy Master screen that opens any stat block as a personnel file.
// It lists the enemies in the current fight, which can be played from right here, and every block in the book. Players never see it.
import { $, esc, b, R } from './app.js';
import { fill } from './live.js';
import { page, inTracker } from './foes.js';
import { foeStats, buildFoe, sign } from './rules.js';
const D = { open: false, pick: '', q: '' }, last = { t: null, boss: false }, repaint = () => paint(last.t, last.boss);
const TIERS = ['Mook', 'Professional', 'Elite', 'Named'];

export function paint(t, boss) {
  last.t = t; last.boss = boss; let e = $('#dossier');
  if (!boss || !t) { e?.remove(); return; }
  if (!e) { e = document.createElement('aside'); e.id = 'dossier'; e.setAttribute('aria-label', 'Enemy files'); document.body.append(e); }
  e.classList.toggle('open', D.open);
  fill(e, `${b('dsTab', 1, 'Enemy files', 'dtab', `aria-expanded="${D.open}" aria-controls="dwr"`)}${D.open ? `<div class="dwr idx" id="dwr">${D.pick ? file(t) : list(t)}</div>` : ''}`);
}

function list(t) {
  const live = (t.order || []).filter(c => c.foe), q = D.q.toLowerCase(), hit = (k, o) => !q || `${k} ${o.tier} ${o.about}`.toLowerCase().includes(q);
  const groups = TIERS.map(tier => [tier, Object.entries(R.foe).filter(([k, o]) => o.tier === tier && hit(k, o))]).filter(([, l]) => l.length);
  return `<div class="row dhd"><h2>Enemy files</h2>${b('dsShut', 1, 'Close', 'txt')}</div>
  <input id="ds-q" type="search" value="${esc(D.q)}" placeholder="Search the files" aria-label="Search the enemy files" autocomplete="off">
  <div class="blk">${live.length && !q ? `<h3>In this fight</h3>${live.map(c => b('dsPick', 'c:' + c.id, `<b>${esc(c.name)}</b><small>HP ${c.foe.hp} / ${c.foe.max_hp}${c.hidden ? ' · hidden from players' : ''}${c.is_out ? ' · out' : ''}</small>`, 'pk1')).join('')}` : ''}
  ${groups.map(([tier, l]) => `<h3>${tier}</h3>${l.map(([k, o]) => b('dsPick', k, `<b>${esc(k)}</b><small>HP ${o.hp}, AC ${o.ac}, attack ${sign(o.atk)}, Perception ${o.per}${o.marksman ? ', Marksman' : ''}</small>`, 'pk1')).join('')}`).join('') || '<p>No file matches that.</p>'}</div>`;
}

function file(t) {
  let f, name, id = null;
  if (D.pick.startsWith('c:')) { id = D.pick.slice(2); const c = (t.order || []).find(c => c.id === id && c.foe); if (!c) { D.pick = ''; return list(t); } f = c.foe; name = c.name; }
  else { if (!R.foe[D.pick]) { D.pick = ''; return list(t); } f = buildFoe(R, D.pick, {}); name = D.pick; }
  const s = foeStats(R, f), blk = f.block || D.pick, no = String(Math.max(1, Object.keys(R.foe).indexOf(blk) + 1)).padStart(2, '0');
  const kind = [s.v?.join(', '), blk !== name && blk, s.marksman && 'Marksman', id && 'in this fight'].filter(Boolean).join(' · ');
  return `<div class="row dhd">${b('dsBack', 1, '‹ All files', 'txt')}${b('dsShut', 1, 'Close', 'txt')}</div>
  <article class="dfold"><div class="dlbl">FILE 99-07${no} / ${esc(blk.toUpperCase())}</div><div class="dsheet">
  <div class="dtop"><div><small class="dfile">IBSO · Personnel of interest</small><h2>${esc(name)}</h2>${kind ? `<small>${esc(kind)}</small>` : ''}</div><span class="dstamp">${esc(s.tier || '')}</span></div>
  ${id ? inTracker(id) : `<div class="blk">${page(f)}</div>`}
  <p class="dfoot">Copy for the Spy Master · Do not show players</p></div></article>`;
}

export const actions = {
  dsTab: () => { D.open = !D.open; repaint(); if (D.open) setTimeout(() => $('#ds-q, #b-dsBack-1')?.focus({ preventScroll: true })); else $('#b-dsTab-1')?.focus({ preventScroll: true }); },
  dsShut: () => { D.open = false; repaint(); $('#b-dsTab-1')?.focus({ preventScroll: true }); },
  dsPick: x => { D.pick = x; repaint(); const e = $('#dwr'); if (e) e.scrollTop = 0; $('#b-dsBack-1')?.focus({ preventScroll: true }); },
  dsBack: () => { const was = D.pick; D.pick = ''; repaint(); $('#b-dsPick-' + was.replace(/[^\w-]/g, ''))?.focus({ preventScroll: true }); },
};
document.addEventListener('input', e => { if (e.target.id === 'ds-q') { D.q = e.target.value; repaint(); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && D.open && !document.querySelector('dialog[open]')) actions.dsShut(); });
