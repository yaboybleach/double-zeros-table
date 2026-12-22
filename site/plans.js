// Encounters written ahead of time. No map needed: pick enemies in groups, say when each group arrives, then run it in the combat tracker or place it on a map.
// Only the Spy Master ever gets any of this. While one is being played, the desk and the map say which reinforcements are still to come.
import { $, esc, b, opts, ask, db, toast, go, S, R, me, confirmBox, show, top } from './app.js';
import { table, act, rpc, fill, repaint, actions as LIVE } from './live.js';
import { placeAll } from './map.js';
import { page, training } from './foes.js';
import { ARRIVE, VARIANTS, CF, cleanPlan, heads, rate, agentCF, foeCF, readyFoe, due, sign } from './rules.js';
import { THREATS, ALARMS } from './alarm.js';
let P = {}, turn = 0, queue = null, mute = false; const wide = () => matchMedia('(min-width:1100px)').matches, nid = () => Math.random().toString(36).slice(2, 10), plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const group = id => P.cur?.data.groups.find(g => g.id === id), entry = id => P.cur?.data.groups.flatMap(g => g.foes).find(f => f.id === id), blank = (n = 'g0') => ({ id: n, name: '', when: 'start', n: 3, foes: [] });
const title = (g, i) => g.name || (g.when === 'start' ? 'At the start' : `Reinforcements${i > 1 ? ' ' + i : ''}`), when = g => (g.when === 'round' ? `at round ${g.n}` : g.when === 'alarm' ? `when the alarm reaches ${ALARMS[g.n]}` : g.when === 'start' ? 'at the start' : 'when you say so');
const who = g => g.foes.map(f => `${f.q > 1 ? f.q + ' × ' : ''}${f.name || f.block}`).join(', ');
// The team the Danger Rating is worked out for: set by hand, or else the campaign's agents.
const SKS = [...CF.light, 'Sharpshooter', 'Bruiser'].sort(), num1 = n => String(+(+n).toFixed(n > 0 && n < 1 ? 2 : 1));
const roster = l => (Array.isArray(l) ? l : []).filter(p => p.owner_id !== me.id && SKS.includes(p.skillset)).map(p => ({ sk: p.skillset, cl: Math.min(10, Math.max(1, p.level || 1)), name: p.codename || '' })).slice(0, 12);
const team = c => (c.data.team.length ? c.data.team : P.party?.length ? P.party : Array.from({ length: c.agents || 4 }, () => ({ sk: 'Faceman', cl: 1, name: '' })));
const own = c => { if (!c.data.team.length) c.data.team = team(c).map(t => ({ ...t })); return c.data.team; };

/* Opening, saving */
const COLS = 'id, name, threat, agents, data, run, v', tidy = r => ({ ...r, data: cleanPlan(r.data, R) });
export async function planScreen(cid) {
  const n = ++turn, [camps, rows, party] = await Promise.all([ask(db.from('campaign_members').select('role, campaigns(id, name)').eq('user_id', me.id).eq('role', 'sm')), ask(db.from('setups').select(COLS).eq('campaign_id', cid).order('created_at')), ask(db.rpc('campaign_party', { cid })).catch(() => [])]);
  if (n !== turn) return null; const c = camps.map(q => q.campaigns).find(q => q?.id === cid); if (!c) { toast('Only the Spy Master can open that'); go('#c=' + cid); return null; }
  let was = null; try { was = sessionStorage.getItem('dz-plan'); } catch { /* storage is blocked */ }
  P = { cid, camps: camps.map(q => q.campaigns).filter(q => q && q.id !== cid), list: rows.map(tidy), cur: null, pane: null, party: roster(party) }; P.cur = P.list.find(q => q.id === was) || P.list[0] || null; aim();
  return () => { show(top(`<a href="#c=${cid}" title="${esc(c.name)}">Back to campaign</a>`, `<small>${esc(c.name)}</small>`) + '<main id="plan" class="pln"></main>'); paint(); };
}
const aim = () => { P.pane = P.cur && wide() ? { k: 'add', g: P.cur.data.groups[0].id } : null; };
const status = t => { P.status = t; const e = $('#pnst'); if (e) { e.textContent = t; e.className = /^Not/.test(t) ? 'bad' : ''; } };
function changed(quiet) { P.cur.dirty = true; status('Saving…'); clearTimeout(P.timer); P.timer = setTimeout(() => save().catch(() => {}), 700); if (!quiet) paint(); }
async function save() {
  const p = P, c = p.cur; clearTimeout(p.timer); if (p.saving) { await p.saving; return save(); } if (!c?.dirty) return; c.dirty = false;
  p.saving = (async () => { const r = await ask(db.from('setups').update({ name: c.name.trim() || 'Encounter', threat: c.threat, agents: c.agents, data: c.data, v: c.v + 1 }).eq('id', c.id).eq('v', c.v).select('v')); if (r.length) c.v = r[0].v; else { const l = await ask(db.from('setups').select(COLS).eq('id', c.id)); if (l[0]) Object.assign(c, tidy(l[0])); else { p.list = p.list.filter(q => q !== c); if (p.cur === c) p.cur = p.list[0] || null; } toast('This encounter was changed in another tab, so your last change wasn\'t kept'); if (p === P) { aim(); paint(); } } })();
  try { await p.saving; if (p === P) status(c.dirty ? 'Saving…' : 'Saved'); } catch (e) { c.dirty = true; if (p === P) { status('Not saved'); toast('Not saved. ' + e.message); p.timer = setTimeout(() => save().catch(() => {}), 4000); } throw e; } finally { p.saving = null; }
}
export async function leavePlans() { try { await save(); } catch { if (!(await confirmBox('Your last change hasn\'t been saved. Leave anyway?', 'Leave'))) return false; } clearTimeout(P.timer); turn++; P = {}; return true; }
addEventListener('beforeunload', e => { if (P.cur?.dirty || P.saving) e.preventDefault(); });
async function open(id) { await save(); P.cur = P.list.find(q => q.id === id) || null; try { sessionStorage.setItem('dz-plan', id); } catch { /* storage is blocked */ } aim(); paint(); scrollTo(0, 0); }
async function create(v, cid = P.cid) { const r = tidy(await ask(db.from('setups').insert({ campaign_id: cid, ...v }).select(COLS).single())); if (cid === P.cid) { P.list.push(r); await open(r.id); } return r; }

/* The page */
let held = false, late = false; addEventListener('pointerdown', () => { held = true; }, true); for (const e of ['pointerup', 'pointercancel']) addEventListener(e, () => setTimeout(() => { held = false; if (late) { late = false; paint(); } }), true);
export function paint() {
  const e = $('#plan'); if (!e || !P.cid) return; if (held) { late = true; return; } const y = $('#pnside .bd')?.scrollTop, key = JSON.stringify(P.pane); e.classList.toggle('pane', !!P.pane); mute = true; try { fill(e, `${list()}${P.cur ? editor() : empty()}${P.cur && P.pane ? side() : ''}`); } finally { mute = false; } // taking a box away makes it report its old text
  const q = $('#pnside .bd'); if (q) q.scrollTop = key === P.was ? y || 0 : 0; P.was = key;
}
const empty = () => '<section class="paper pn"><h2>Plan your first encounter</h2><p>Pick the enemies, split them into groups and decide when reinforcements show up. When it\'s time, start the fight in one press or place everyone on a map.</p><div class="row">' + b('enNew', 1, 'New encounter', 'go') + '</div></section>';
const list = () => `<nav class="pnl" aria-label="Encounters">${P.list.map(q => `<button type="button" id="pn-${q.id}" data-a="enOpen" data-x="${q.id}" class="${q === P.cur ? 'on' : ''}" ${q === P.cur ? 'aria-current="true"' : ''}><b>${esc(q.name)}</b><small>${THREATS[q.threat]}, ${plural(q.data.groups.reduce((a, g) => a + heads(g), 0), 'enemy').replace('enemys', 'enemies')}${(k => (k >= 0 ? `, ${CF.bands[k][1]}` : ''))(rate(q.data, team(q)).all.band)}</small></button>`).join('')}${P.list.length ? b('enNew', 1, 'New encounter', 'nw') : ''}</nav>`;
function meter(c) {
  const r = rate(c.data, team(c)), { start: a, all: z } = r, top = Math.max(2.25, z.per * 1.04), pc = x => Math.min(100, x / top * 100), word = k => CF.bands[k][1];
  const ticks = CF.bands.slice(0, -1).map(([x, l]) => `<s style="left:${pc(x)}%" title="${l} ends at DR ${num1(x * r.n)}"></s>`).join(''), later = z.heads > a.heads;
  const line = (w, x) => `${w}DR ${num1(x.dr)}, ${word(x.band)}${x.many ? '. More than twice as many enemies as agents, so their CF counts 1.3 times' : ''}`;
  return `<div class="mtr"><div class="row"><b class="pts dr${z.band}">${z.heads ? `DR ${num1(z.dr)}` : 'DR 0'}</b><span>${z.heads ? `<b>${word(z.band)}</b> for ${plural(r.n, 'agent')}${later ? ' once everyone arrives' : ''}` : `No enemies yet. A DR of ${r.n} is a Hard fight for ${plural(r.n, 'agent')}`}</span></div>
  <div class="br dr" role="img" aria-label="${z.heads ? `${line('At the start: ', a)}. ${later ? line('With every reinforcement: ', z) : ''}` : 'No enemies'}">${a.heads ? `<i class="dr${a.band}" style="width:${pc(a.per)}%"></i>` : ''}${later ? `<i class="l dr${z.band}" style="width:${pc(z.per) - pc(a.per)}%"></i>` : ''}${ticks}</div>
  <small>${z.heads ? `${later ? `At the start: ${line('', a)}. With every reinforcement, enemy` : 'Enemy'} CF ${num1(z.cf)} against a team CF of ${num1(r.avg)}${z.many && !later ? '. More than twice as many enemies as agents, so their CF counts 1.3 times' : ''}. ${CF.bands[z.band][2]}${z.band >= 3 ? ' Too much for this team if it all goes loud.' : ''}` : 'Easy up to half the headcount, Medium up to three-quarters, Hard up to 1¼ times, Deadly up to 1¾ times, Suicidal beyond.'}</small></div>`;
}
function running(c) {
  const t = table(), r = t && mineNow(t).find(s => s.id === c.id); if (!r) return ''; const left = c.data.groups.filter(g => g.foes.length && !r.run.sent.includes(g.id)); return `<div class="plc"><span><b>Being played now.</b> ${left.length ? `Still to come: ${left.map(g => esc(title(g, c.data.groups.indexOf(g)))).join(', ')}.` : 'Everyone has arrived.'}</span>${b('enDone', c.id, 'Finish it')}</div>`;
}
function teamBox(c) {
  const l = team(c), mine = c.data.team.length > 0;
  return `<div class="tmx"><small>${mine ? 'Set by hand for this encounter.' : P.party.length ? 'Following the campaign\'s agents. Changing anything here sets the team by hand.' : 'No agents in the campaign yet, so this assumes CL1 agents.'} Team CF is the average of everyone's CF.</small>${l.map((t, i) => `<div class="tm1"><span>${esc(t.name || `Agent ${i + 1}`)}</span><select id="tsk-${i}" data-pn="tsk|${i}" aria-label="Skillset of ${esc(t.name || `agent ${i + 1}`)}">${opts(SKS.map(k => [k, k]), t.sk)}</select><select id="tcl-${i}" data-pn="tcl|${i}" aria-label="Clearance Level of ${esc(t.name || `agent ${i + 1}`)}">${opts(Array.from({ length: 10 }, (_, k) => [k + 1, 'CL' + (k + 1)]), t.cl)}</select><small>CF ${num1(agentCF(t.sk, t.cl))}</small>${l.length > 1 ? b('enTGone', i, 'Remove', 'txt', `aria-label="Remove ${esc(t.name || `agent ${i + 1}`)}"`) : ''}</div>`).join('')}<div class="row">${l.length < 12 ? b('enTAdd', 1, 'Add an agent', 'txt') : ''}${mine && P.party.length ? b('enTReset', 1, 'Use the campaign\'s agents', 'txt') : ''}</div></div>`;
}
function editor() {
  const c = P.cur, d = c.data, t = table(), first = d.groups.filter(g => g.when === 'start' && g.foes.length).length, fight = t?.fight;
  return `<section class="paper pn">${running(c)}<div class="pnh"><label class="f nm2"><span>Encounter</span><input id="pn-name" data-pn="name" maxlength="80" value="${esc(c.name)}"></label><label class="f"><span>Threat level</span><select id="pn-threat" data-pn="threat">${opts(THREATS.map((n, i) => [i, n]), c.threat)}</select></label><label class="f"><span>Team</span>${b('enTeam', 1, `${plural(team(c).length, 'agent')} ${P.teamOpen ? '▴' : '▾'}`, 'tmb', `aria-expanded="${!!P.teamOpen}"`)}</label></div>
  ${P.teamOpen ? teamBox(c) : ''}${meter(c)}
  <div class="row act">${b('enFight', 1, fight ? 'Add to the fight' : 'Start the fight', 'go', first ? '' : 'disabled')}${b('enMap', 1, 'Place on the map', '', first ? '' : 'disabled')}<small id="pnst" class="${/^Not/.test(P.status || '') ? 'bad' : ''}">${P.status || ''}</small><span class="sp row">${b('enCopy', 1, 'Duplicate', 'txt')}${b('enDel', 1, 'Delete', 'txt')}</span></div>
  ${d.groups.map((g, i) => card(g, i)).join('')}<div class="row act">${d.groups.length < 12 ? b('enGroup', 1, 'Add reinforcements') : ''}</div>
  <h2 class="sec">Your notes</h2><div class="pnn">${[['setup', 'Setup', 'Where everyone is and what they\'re doing'], ['tactics', 'Tactics', 'Who shoots, who runs, who calls it in'], ['ends', 'How it ends', 'What makes them flee, surrender or win'], ['loot', 'Loot and intel', 'What the team can find or learn']].map(([k, l, h]) => `<label class="f"><span>${l}</span><textarea id="pn-${k}" data-pn="note|${k}" rows="3" maxlength="2000" placeholder="${h}">${esc(d.notes[k])}</textarea></label>`).join('')}</div>
  ${P.camps.length ? `<div class="row act"><label class="mini2">Copy to another campaign <select id="pn-to">${opts(P.camps.map(q => [q.id, q.name]), '')}</select></label>${b('enSend', 1, 'Copy it there')}</div>` : ''}</section>`;
}
function card(g, i) {
  const on = P.pane?.g === g.id;
  return `<div class="grp${on ? ' on' : ''}"><div class="row"><input id="gn-${g.id}" class="gnm" data-pn="gname|${g.id}" maxlength="60" value="${esc(g.name)}" placeholder="${title({ ...g, name: '' }, i)}" aria-label="Name of this group"><small>CF ${num1(g.foes.reduce((a, f) => a + f.q * foeCF(f.block, f.v), 0))}</small>${P.cur.data.groups.length > 1 ? b('enGone', g.id, 'Remove', 'txt') : ''}</div>
  <div class="row"><label class="mini2">Arrives <select id="gw-${g.id}" data-pn="when|${g.id}">${opts(Object.entries(ARRIVE), g.when)}</select></label>${g.when === 'round' ? `<input id="gr-${g.id}" data-pn="gn|${g.id}" type="number" inputmode="numeric" min="1" max="99" value="${g.n}" aria-label="Round">` : g.when === 'alarm' ? `<select id="ga-${g.id}" data-pn="gn|${g.id}" aria-label="Alarm level">${opts([1, 2, 3].map(n => [n, ALARMS[n]]), g.n)}</select>` : ''}</div>
  ${g.foes.map(f => `<div class="en1${P.pane?.f === f.id ? ' on' : ''}"><button type="button" class="enm" id="en-${f.id}" data-a="enEdit" data-x="${g.id}|${f.id}"><b>${esc(f.name || f.block)}</b><small>${[f.name && f.name !== f.block && f.block, ...f.v.map(v => (v === 'Armored' ? `Armored (${f.armor})` : v)), f.hidden && 'hidden', f.state?.sk].filter(Boolean).join(', ') || R.foe[f.block].tier}</small></button><span class="qty">${b('enQ', f.id + '|-1', '−', '', `aria-label="One ${esc(f.name || f.block)} less"`)}<b>${f.q}</b>${b('enQ', f.id + '|1', '+', '', `aria-label="One ${esc(f.name || f.block)} more" ${f.q > 11 ? 'disabled' : ''}`)}</span><small class="cst">CF ${num1(f.q * foeCF(f.block, f.v))}</small></div>`).join('') || '<p class="none">No one here yet.</p>'}
  <div class="row">${b('enPane', g.id, on && P.pane.k === 'add' ? 'Adding here' : 'Add enemies', on && P.pane.k === 'add' ? 'on' : '')}</div></div>`;
}
// The panel: every enemy to pick from, or the one you're changing.
function side() {
  const { k, g: gid, f: fid, n } = P.pane, g = group(gid), shut = b('enShut', 1, 'Close', 'txt sp'); if (!g) return '';
  if (k === 'edit') { const f = entry(fid); if (!f) return ''; const q = readyFoe(R, f);
    return `<aside id="pnside" class="paper"><div class="hd2"><div class="row">${b('enPane', gid, '‹ All enemies', 'txt')}${shut}</div><b class="who2">${esc(f.name || f.block)}</b><small>Variants, up to two</small><div class="chips">${VARIANTS.filter(v => !(v === 'Bulky' && f.block === 'Bulky Thug')).map(v => b('enVar', v, v, f.v.includes(v) ? 'on' : '', `aria-pressed="${f.v.includes(v)}" ${f.v.length > 1 && !f.v.includes(v) ? 'disabled' : ''} title="${esc(R.fvar[v].t.replace(/<[^>]*>/g, ''))}"`)).join('')}</div>${f.v.includes('Armored') ? `<label class="lb1">Armor <select id="pe-armor" data-pn="armor|${fid}">${opts(Object.keys(R.armor).filter(a => a !== 'Riot shield').map(a => [a, a]), f.armor)}</select></label>` : ''}<label class="lb1">Name players see <input id="pe-name" data-pn="fname|${fid}" maxlength="50" value="${esc(f.name || f.block)}"></label><label class="chk"><input type="checkbox" id="pe-hide" data-pn="hide|${fid}" ${f.hidden ? 'checked' : ''}>Hidden from players at first</label></div><div class="bd blk">${f.state ? training(f.state, fid, 'pn') : ''}${page(q)}</div></aside>`; }
  if (n) return `<aside id="pnside" class="paper"><div class="hd2"><div class="row">${b('enPane', gid, '‹ All enemies', 'txt')}${shut}</div><div class="row"><b class="who2">${esc(n)}</b>${b('enAdd', n, 'Add', 'go')}</div></div><div class="bd blk">${page(readyFoe(R, { block: n, v: [] }))}</div></aside>`;
  const tiers = {}; for (const [x, o] of Object.entries(R.foe)) (tiers[o.tier] ||= []).push([x, o]); const has = x => g.foes.filter(f => f.block === x).reduce((a, f) => a + f.q, 0);
  return `<aside id="pnside" class="paper"><div class="hd2"><div class="row"><b class="who2">Add enemies</b>${shut}</div><small>To: ${esc(title(g, P.cur.data.groups.indexOf(g)))}</small></div><div class="bd blk">${Object.entries(tiers).map(([t, l]) => `<h3>${t}</h3>${l.map(([x, o]) => `<div class="pk2">${b('enAdd', x, `<b>${x}${has(x) ? ` <i>× ${has(x)}</i>` : ''}</b><small>HP ${o.hp}, AC ${o.ac}, attack ${sign(o.atk)}. CF ${num1(foeCF(x))}</small>`, 'pk1', `aria-label="Add a ${x}"`)}${b('enRead', x, 'Read', 'txt')}</div>`).join('')}`).join('')}</div></aside>`;
}

/* Playing one. run says which fight it belongs to and which groups have arrived. It's over when that fight is. */
export const mineNow = t => (t?.sm ? t.setups || [] : []).filter(s => !s.run.fight || s.run.fight === t.fight?.id);
const mark = (id, fight, sent) => ask(db.from('setups').update({ run: { fight: fight || null, sent: [...new Set(sent)] } }).eq('id', id)), sentOf = id => mineNow(table()).find(s => s.id === id)?.run.sent || [];
const camp = () => S.cid || S.id, players = () => table().party.filter(p => p.owner_id !== me.id).map(p => p.id);
async function intoFight(s, gs) {
  const n = gs.reduce((a, g) => a + heads(g), 0); if (table().order.length + n > 60) throw new Error('A fight can hold 60. Split this one up'); const cid = camp(), sent = sentOf(s.id);
  await act(async () => { const id = table().fight?.id || await rpc('start_combat', { cid, agents: players() }); for (const g of gs) for (const f of g.foes) { const { max, ...q } = readyFoe(R, f); await rpc('add_foes', { cid, f: { ...q, name: f.name || f.block, hidden: f.hidden }, howmany: f.q }); } await mark(s.id, id, [...sent, ...gs.map(g => g.id)]); });
  if (table().fight?.round) await LIVE.lvInit();
}
function ontoMap(s, gs) {
  const foes = gs.flatMap(g => g.foes.flatMap(f => Array.from({ length: f.q }, () => ({ block: f.name || f.block, hidden: f.hidden, foe: readyFoe(R, f) })))), sent = sentOf(s.id), job = { cid: camp(), foes, begin: () => act(() => mark(s.id, table()?.fight?.id, [...sent, ...gs.map(g => g.id)])) };
  if (S.at === 'map') return placeAll(job); queue = job; go('#m=' + job.cid);
}
export const waiting = cid => { const q = queue; queue = null; return q?.cid === cid ? q : null; };
// A map can be set up before the fight starts. Once it does, the encounter belongs to that fight.
const tied = new Set();
export function tie(t) { if (t?.sm && t.fight) for (const s of t.setups || []) if (!s.run.fight && !tied.has(s.id + t.fight.id)) { tied.add(s.id + t.fight.id); s.run.fight = t.fight.id; mark(s.id, t.fight.id, s.run.sent).catch(() => {}); } }
const coming = t => mineNow(t).map(s => { const d = cleanPlan(s.data, R); return [s, d, d.groups.filter(g => g.foes.length && !s.run.sent.includes(g.id))]; }), ripe = (g, t) => due(g, t.fight?.round || 0, t.mission?.desk?.alarm || 0);
export const news = t => (coming(t).some(([, , l]) => l.some(g => ripe(g, t))) ? 'Reinforcements are due' : '');
const seen = {}, NOTES = [['setup', 'Setup'], ['tactics', 'Tactics'], ['ends', 'How it ends'], ['loot', 'Loot and intel']];
export function strip(t) {
  return coming(t).map(([s, d, l]) => { const notes = NOTES.filter(([k]) => d.notes[k].trim()); if (!l.length && !notes.length) return ''; return `<div class="rf"><div class="row"><div class="lbl">${esc(s.name)}</div><span class="sp row">${notes.length ? b('enNotes', s.id, seen[s.id] ? 'Hide notes' : 'Your notes', 'txt', `aria-expanded="${!!seen[s.id]}"`) : ''}${b('enDone', s.id, 'Finish', 'txt')}</span></div>${seen[s.id] ? notes.map(([k, n]) => `<p class="txt0"><b>${n}.</b> ${esc(d.notes[k])}</p>`).join('') : ''}${l.map(g => { const on = ripe(g, t), x = `${s.id}|${g.id}`; return `<div class="${on ? 'call' : 'mi'}"><p class="grow"><b>${esc(title(g, d.groups.indexOf(g)))}</b>${on ? ' <b class="say">due now</b>' : ''}<br><small>${esc(who(g))}${on ? '' : `, ${when(g)}`}</small></p><span class="row">${b('enIn', x, t.fight ? 'Into the fight' : 'Start a fight with them', on && S.at !== 'map' ? 'go' : '')}${b('enOn', x, 'Place on the map', on && S.at === 'map' ? 'go' : '')}</span></div>`; }).join('')}</div>`; }).join('');
}
const pickup = x => { const [id, g] = x.split('|'), s = mineNow(table()).find(s => s.id === id), q = s && cleanPlan(s.data, R).groups.find(q => q.id === g); if (!q || s.run.sent.includes(g)) throw new Error('They\'ve already arrived'); return [s, [q]]; };

const starters = () => P.cur.data.groups.filter(g => g.when === 'start' && g.foes.length);
export const planActions = {
  plans: x => go('#n=' + (x || S.cid || S.id)), enOpen: open, enNew: async () => { const n = P.party.length; await save(); await create({ name: `Encounter ${P.list.length + 1}`, threat: table()?.mission?.threat ?? 1, agents: Math.min(12, n || 4), data: { groups: [blank()] } }); setTimeout(() => $('#pn-name')?.select(), 30); },
  enCopy: async () => { const { name, threat, agents, data } = P.cur; await create({ name: (name + ' copy').slice(0, 80), threat, agents, data }); toast('Copied'); }, enSend: async () => { const { name, threat, agents, data } = P.cur, to = P.camps.find(q => q.id === $('#pn-to').value); await create({ name: name.trim() || 'Encounter', threat, agents, data }, to.id); toast(`Copied to ${to.name}`); },
  enDel: async () => { const c = P.cur; if (!(await confirmBox(`Permanently delete ${c.name}? Enemies already in a fight or on a map stay there.`, 'Delete for good'))) return; clearTimeout(P.timer); c.dirty = false; await ask(db.from('setups').delete().eq('id', c.id)); P.list = P.list.filter(q => q !== c); P.cur = P.list[0] || null; P.status = ''; aim(); paint(); },
  enGroup: () => { const g = { ...blank(nid()), when: 'round' }; P.cur.data.groups.push(g); P.pane = wide() ? { k: 'add', g: g.id } : null; changed(); setTimeout(() => $('#gn-' + g.id)?.focus(), 30); }, enGone: async x => { const g = group(x); if (g.foes.length && !(await confirmBox(`Remove ${title(g, P.cur.data.groups.indexOf(g))} and its ${heads(g)} enemies from this encounter?`, 'Remove'))) return; P.cur.data.groups = P.cur.data.groups.filter(q => q.id !== x); if (P.pane?.g === x) aim(); changed(); },
  enTeam: () => { P.teamOpen = !P.teamOpen; paint(); }, enTAdd: () => { const l = own(P.cur); l.push({ ...(l.at(-1) || { sk: 'Faceman', cl: 1 }), name: '' }); P.cur.agents = l.length; changed(); },
  enTGone: x => { const l = own(P.cur); l.splice(+x, 1); P.cur.agents = l.length; changed(); }, enTReset: () => { P.cur.data.team = []; P.cur.agents = team(P.cur).length; changed(); },
  enPane: x => { P.pane = { k: 'add', g: x }; paint(); }, enRead: x => { P.pane = { k: 'add', g: P.pane.g, n: x }; paint(); }, enShut: () => { P.pane = null; paint(); }, enEdit: x => { const [g, f] = x.split('|'); P.pane = { k: 'edit', g, f }; paint(); },
  enAdd: x => { const g = group(P.pane.g), f = g.foes.find(f => f.block === x && !f.v.length && !f.name && !f.hidden && !f.state && f.q < 12); if (f) f.q++; else { if (g.foes.length > 19) return toast('That\'s the limit of 20 lines in a group. Start another group'); g.foes.push({ id: nid(), block: x, name: '', q: 1, v: [], armor: 'Kevlar vest', hidden: false, ...(x === 'Rogue Agent' ? { state: { sk: '', spec: '', arms: ['', '', ''] } } : {}) }); } if (!wide()) toast(`${x} added`); changed(); },
  enQ: x => { const [id, n] = x.split('|'), f = entry(id); f.q = Math.min(12, f.q + +n); if (f.q < 1) { for (const g of P.cur.data.groups) g.foes = g.foes.filter(q => q !== f); if (P.pane?.f === id) P.pane = wide() ? { k: 'add', g: P.pane.g } : null; } changed(); },
  enVar: x => { const f = entry(P.pane.f); f.v = f.v.includes(x) ? f.v.filter(v => v !== x) : [...f.v, x].slice(0, 2); changed(); },
  enFight: async () => { await save(); const on = table()?.fight; if (!table()) throw new Error('Still connecting to the table'); if (on && !(await confirmBox('A fight is already running. Add these enemies to it?', 'Add them'))) return; await intoFight(P.cur, starters()); go('#c=' + P.cid); toast(on ? 'They\'re in the fight' : 'The fight is on. Roll initiative'); }, enMap: async () => { await save(); ontoMap(P.cur, starters()); },
  enNotes: x => { seen[x] = !seen[x]; repaint(); }, enIn: async x => { const q = pickup(x); await intoFight(...q); toast('They\'re in the fight'); }, enOn: x => ontoMap(...pickup(x)), enDone: x => act(() => ask(db.from('setups').update({ run: null }).eq('id', x))).then(paint),
};
// Typing is kept as it happens, so a redraw never loses it.
const set = t => {
  const [k, id] = t.dataset.pn.split('|'), c = P.cur, v = t.value, n = () => Math.min(+t.max || 99, Math.max(+t.min || 0, Math.round(+v) || 1)); if (!c) return;
  if (k === 'name') c.name = v; else if (k === 'threat') c.threat = +v; else if (k === 'agents') c.agents = n(); else if (k === 'tsk' || k === 'tcl') { const l = own(c); if (l[+id]) l[+id][k === 'tsk' ? 'sk' : 'cl'] = k === 'tsk' ? v : +v; c.agents = l.length; } else if (k === 'note') c.data.notes[id] = v; else if (k === 'gname') group(id).name = v.trim(); else if (k === 'when') { const g = group(id); g.when = v; g.n = v === 'alarm' ? 2 : 3; } else if (k === 'gn') group(id).n = t.max ? n() : +v;
  else { const f = entry(id); if (!f) return; if (k === 'fname') f.name = v.trim() === f.block ? '' : v.trim(); else if (k === 'armor') f.armor = v; else if (k === 'hide') f.hidden = t.checked; else if (k === 'sk') Object.assign(f.state, { sk: v, spec: '' }); else if (k === 'spec') f.state.spec = v; else if (/^arm\d/.test(k)) f.state.arms[+k[3]] = v; }
  return true;
};
// Only what the typing changes is redrawn, so the box you've just moved to keeps its selection.
const typing = t => t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && /^(text|number)$/.test(t.type)), soft = () => { const c = P.cur, m = $('#plan .mtr'), l = $('#pn-' + c.id); if (m) m.outerHTML = meter(c); if (l) l.querySelector('b').textContent = c.name; changed(true); };
document.addEventListener('input', e => { const t = e.target; if (t.dataset?.pn && typing(t) && (t.value || t.type !== 'number') && set(t)) soft(); });
document.addEventListener('change', e => { const t = e.target; if (mute || !t.dataset?.pn || !set(t)) return; if (!typing(t)) { changed(true); setTimeout(paint); return; } const [k, id] = t.dataset.pn.split('|'); if (k === 'agents') t.value = P.cur.agents; if (k === 'gn') t.value = group(id).n; soft(); });
