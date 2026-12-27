// The live table: dice, the campaign log, calls for checks and the combat tracker. It sits beside whatever screen is open.
// Dice are rolled by the database, and the database decides what each person may see. Nothing secret is ever sent to a player's browser.
import { swap, $, esc, b, opts, ask, db, toast, go, die, S, R, me, changed, once, confirmBox } from './app.js';
import { LIVE_TABLE } from './config.js';
import { sync, bars } from './map.js';
import { AB, SKILL, derive, sign, hurt, parseDice, modes, modeText, unarmed, shoot, impact, endRounds, hasVest, foeStats, buildFoe, marksman, shaved, halved, SHAVE } from './rules.js';
import * as MS from './mission.js';
import * as FX from './files.js';
import * as CX from './pursuit.js';
import * as EN from './plans.js';
import * as DS from './dossier.js';
import { foeOf, attacks, spend, useUp, condsOf, inTracker, foeActions } from './foes.js';
let L = { cid: null }, want = null, D = null, held = false, late = false; // L: the table we're connected to. D: the open roll. want: a call to answer once the sheet opens.
export const P = { open: false, hid: true, mini: false }, kept = new Map(), repaint = all => { if (all) for (const q of ['#desk', '#board', '#live']) if ($(q)) $(q).was = ''; paint(); }; // kept: half-typed boxes, so news from the table never wipes them
// What a player's browser would get, worked out from the Spy Master's copy. It mirrors the row level security rules, and the browser tests compare the two. Anything new that players can see (a map, say) belongs here too.
export const asPlayer = (t, who, boss) => {
  const party = t.party.filter(p => p.owner_id !== boss), own = id => party.some(p => p.id === id && p.owner_id === who);
  return { ...t, sm: false, mission: t.mission && !t.mission.hidden ? { ...t.mission, desk: null, items: t.mission.items.filter(i => !i.hidden) } : null, past: t.past.filter(m => !m.hidden),
    handouts: t.handouts.map(h => ({ ...h, to: h.to.filter(own), readers: h.readers.filter(u => u === who) })).filter(h => !h.hidden && (h.to_all || h.to.length)), whispers: t.whispers.filter(w => own(w.character_id)),
    chase: t.chase && !t.chase.hidden ? { ...t.chase, runners: t.chase.runners.map(r => (r.character_id ? (({ dc, ...q }) => q)(r) : Object.fromEntries(['id', 'side', 'after', 'character_id', 'name', 'gap', 'out', 'man', 'car', 'moved'].map(k => [k, r[k]])))) } : null, party, secrets: {}, waiting: [], setups: [], rolls: t.rolls.filter(r => !r.secret), order: t.order.filter(c => !c.hidden).map(c => ({ ...c, foe: null })), calls: t.calls.filter(c => party.some(p => p.id === c.character_id && p.owner_id === who)).map(c => ({ ...c, hidden_dc: null })) };
};
const look = l => { l.t = l.raw && S.as ? asPlayer(l.raw, S.who || S.as, me.id) : l.raw; }, viewer_ = () => S.who || S.as || me.id;
export const table = () => L.raw, poke = () => soon(L, 0);
export const state = () => L.t, viewer = () => viewer_();
const order = () => L.t?.order || [], sm = () => !!L.t?.sm, agentHere = () => !!S.d && S.mine && !S.edit; // an agent's own sheet is open, on its page or beside the map
const mine = () => (agentHere() ? order().find(c => c.character_id === S.id) : null), val = id => $('#' + id)?.value.trim() ?? '', on = id => !!$('#' + id)?.checked;
export const inFight = () => (mine() ? L.t.fight : null);
const here = () => (LIVE_TABLE && me && !me.guest ? (S.at === 'camp' || S.at === 'plan' ? S.id : S.at === 'map' ? S.map : S.at === 'agent' && !S.edit ? S.cid : null) : null) || null;
export const rpc = (fn, a) => ask(db.rpc(fn, a));

/* Staying in touch. Supabase tells us that something changed, and we ask for what we may see. If that line drops, we check every few seconds instead. */
export function live() {
  const cid = here(); if (cid !== L.cid) { if (L.ch) db.removeChannel(L.ch); clearTimeout(L.timer); kept.clear(); shut(); L = { cid, open: {} }; if (cid) connect(L); } else if (cid && L.at_ !== S.at) soon(L, 0); // a new screen starts with fresh news
  L.at_ = S.at;
  if (want && S.at === 'agent' && L.t) { const w = want; want = null; if (L.t.calls.some(c => c.id === w && c.character_id === S.id)) setTimeout(() => open('c:' + w)?.catch?.(e => toast(e.message))); }
  look(L); paint();
}
function connect(l) {
  try { l.ch = db.channel('table:' + l.cid).on('postgres_changes', { event: '*', schema: 'public', table: 'live_pulse', filter: 'campaign_id=eq.' + l.cid }, () => soon(l, 150)).subscribe(s => { if (l !== L) return; l.up = s === 'SUBSCRIBED'; soon(l, 0); paint(); }); } catch { l.up = false; }
  soon(l, 0);
}
function soon(l, ms) { if (l !== L || !l.cid) return; const at = Date.now() + ms; if (l.timer && l.at <= at) return; clearTimeout(l.timer); l.at = at; l.timer = setTimeout(() => { l.timer = null; refresh(l); }, ms); }
function refresh(l = L) {
  if (l !== L || !l.cid) return; if (l.busy) return (l.next ??= l.busy.then(() => { l.next = null; return refresh(l); })); // an answer already on its way may be older than what we just did
  return (l.busy = (async () => {
    try {
      const was = sig(), t = await ask(db.rpc('table_state', { cid: l.cid })); if (l !== L) return; l.raw = t; look(l); l.lost = false; EN.tie(t);
      for (const p of t.party) { const e = document.querySelector(`[data-hp="${p.id}"]`); if (e && p.max_hp) e.textContent = `HP ${p.hp} / ${p.max_hp}, AC ${p.ac}`; }
      if (agentHere() && was !== sig()) once.redraw(); live(); settle(); if (S.at === 'map') { bars(); await sync(); }
    } catch (e) { if (l === L) { l.lost = true; l.why = e.message; paint(); } } finally { l.busy = null; soon(l, document.hidden ? 20000 : l.up && !l.lost ? 45000 : 4000); }
  })());
}
const sig = () => { const f = inFight(); return f ? f.id + f.round : ''; };
for (const e of ['focus', 'online']) addEventListener(e, () => soon(L, 0)); document.addEventListener('visibilitychange', () => { if (!document.hidden) soon(L, 0); });
// Every change goes through here, so the screen always shows what the database really did.
export const act = async f => { try { return await f(); } finally { await refresh(); } };

/* Bleeding on the agent's own sheet, when a round has ended */
let settling = false;
async function settle() {
  const c = mine(), f = L.t.fight; if (!c || !f || settling || S.stale) return; const tell = S.d.state.bled.f !== f.id ? 0 : S.d.state.bled.r;
  if (!endRounds(structuredClone(S.d), f, c.from_round, R)) { endRounds(S.d, f, c.from_round, R); return; }
  settling = true; let lost = 0, name = S.name;
  try { const ok = await once(d => (lost = endRounds(d, f, c.from_round, R))); if (ok) { const n = f.round - 1 - tell, x = derive(S.d, R); L.notice = `${n > 1 && tell ? `Rounds ${tell + 1} to ${f.round - 1}` : `Round ${f.round - 1}`} ended. ${name} lost ${ok} HP to bleeding.${x.dead ? ` ${name} is dead.` : x.hp ? '' : ` ${name} is down, with ${x.downLeft} HP before it's over.`}`; toast(L.notice); } else if (S.name === name && S.d?.state.bled.f === f.id && S.d.state.bled.r > tell) L.notice = `Round ${f.round - 1} ended. ${name}'s bleeding was already taken off in another window.`; else soon(L, 3000); paint(); }
  catch { soon(L, 4000); } finally { settling = false; }
}

/* Drawing. fill() swaps in new HTML but keeps anything half-typed, and waits while a button is being pressed. */
addEventListener('pointerdown', () => { held = true; }, true); const free = () => setTimeout(() => { held = false; if (late) { late = false; paint(); } }); for (const e of ['pointerup', 'pointercancel']) addEventListener(e, free, true);
document.addEventListener('input', e => { const t = e.target; if (t.id && t.type !== 'file' && (t.closest('#desk,#live,#board,#files,#foe') || /^it[nt]$/.test(t.id))) kept.set(t.id, t.type === 'checkbox' ? t.checked : t.value); });
export function fill(e, h) {
  if (e.was === h) return; e.was = h; const a = document.activeElement, id = e.contains(a) ? a.id : '', y = e.querySelector('.log')?.scrollTop; let sel; try { sel = a.selectionStart; } catch { /* number boxes */ } e.innerHTML = h;
  for (const [k, v] of kept) { const n = e.querySelector('#' + CSS.escape(k)); if (n) { if (n.type === 'checkbox') n.checked = v; else n.value = v; } } if (y) e.querySelector('.log').scrollTop = y;
  if (id) { const n = document.getElementById(id); n?.focus({ preventScroll: true }); try { if (typeof sel === 'number') n.setSelectionRange(sel, sel); } catch { /* number boxes */ } }
}
function paint() {
  if (held) { late = true; return; } DS.paint(L.t, !!L.cid && sm()); let e = $('#live'); const off = !L.cid || S.at === 'plan'; document.body.classList.toggle('tabled', !off); if (off) { e?.remove(); return S.at === 'plan' ? EN.paint() : undefined; }
  if (!e) { e = document.createElement('aside'); e.id = 'live'; e.className = 'idx'; e.setAttribute('aria-label', 'The table'); document.body.append(e); } e.classList.toggle('open', P.open); e.classList.toggle('mini', P.mini); document.body.classList.toggle('mini', P.mini); fill(e, panel()); const k = $('#desk'); if (k && L.t) fill(k, desk()); const q = $('#board'); if (q && L.t) { q.className = L.t.mission ? 'paper dk' : ''; fill(q, MS.board(L.t)); } FX.paintFiles(L.t);
}
const wide = () => matchMedia('(min-width:1200px)').matches;
function tuck(v) { P.mini = v; P.open = false; try { localStorage.setItem('dz-log', v ? 'hidden' : ''); } catch { /* storage is blocked */ } paint(); $(v ? '#b-peek' : '#b-lvPanel-1')?.focus({ preventScroll: true }); }
try { P.mini = localStorage.getItem('dz-log') === 'hidden'; } catch { /* storage is blocked */ }
const num = (id, v, label, x = '') => `<input id="${id}" type="number" inputmode="numeric" value="${v ?? ''}" aria-label="${esc(label)}" ${x}>`;
const name = id => order().find(c => c.id === id)?.name, party = id => L.t.party.find(p => p.id === id);

/* The log */
const face = (one, dim) => `<span class="${dim ? 'dim' : ''}">${one.join(' + ')}</span>`;
function dice(r) {
  const q = r.dice, m = r.mod ? ` ${r.mod < 0 ? '−' : '+'} ${Math.abs(r.mod)}` : ''; if (!q.d) return ''; const many = q.sets.length > 1, got = q.typed ? `${q.sum} on their own dice` : q.sum || q.d.length ? many ? q.sets.map((s, i) => face(s, i !== q.keep)).join(' and ') : face(q.sets[0]) : '';
  const set = (q.d.length ? q.d.map(([n, f]) => `${n > 1 ? n : ''}d${f}`).join(' + ') + ': ' : '') + (q.mult > 1 && !q.typed && q.sets[q.keep].length > 1 && !many ? `(${got})` : got) + (q.mult > 1 ? ` × ${q.mult}` : '');
  return `${set}${m}${q.adv ? `, ${q.adv > 0 ? 'advantage' : 'disadvantage'}` : ''}${r.parts ? ` <i>(${esc(r.parts)})</i>` : ''}`;
}
const hitText = r => { const q = r.dice, t = impact(q, r.mod); return `Impact ${q.imp.length > 1 ? `${q.imp.join(' and ')}, kept ${q.hit}` : q.hit}${q.chosen ? ' (entered)' : ''}: ${t.name}${q.nohead ? ' (not a marksman, so no headshot)' : ''}${q.hit === 6 && !q.gun ? ', a knockout or a lethal blow' : ''}. ${q.crit ? 'Critical hit. ' : ''}`; };
function entry(r) {
  if (r.kind === 'event') return `<div class="ent ev${r.secret ? ' prv' : ''}">${r.who === 'Spy Master' ? '' : `<b>${esc(r.who)}</b> `}${esc(r.label)}</div>`;
  const s = L.t.secrets[r.id], own = agentHere() && r.character_id === S.id, me_ = mine(), dmg = r.kind === 'damage', atk = r.kind === 'attack'; let x = '';
  if (sm()) {
    const dc = r.dc ?? s?.dc, vs = atk ? s?.ac : dc, words = atk ? ['Hit', 'Miss'] : ['Success', 'Failure'], call = L.t.calls.find(c => c.roll_id === r.id);
    if (atk || r.kind === 'check') x = `<div class="vs">${vs != null ? `<b>${r.total} against ${atk ? 'AC' : 'DC'} ${vs}</b>${atk ? ` <small>${esc(name(s.target_id) || '')}</small>` : r.dc ? '<small>DC shown</small>' : '<small>DC hidden</small>'}` : atk && order().length ? `<select id="vs-${r.id}" data-vs="${r.id}" aria-label="Compare with">${opts([['', 'Compare with…'], ...order().map(c => [c.id, c.name])], '')}</select>` : ''}
      <span class="row">${r.ruling ? `<small>Players see: ${esc(r.ruling)}</small>${b('lvTell', r.id + '|', 'Take back', 'txt')}` : words.map(w => b('lvRule', `${r.id}|${w}`, w, s?.ruling === w ? 'on' : '', `aria-pressed="${s?.ruling === w}"`)).join('') + (s?.ruling && !r.secret ? b('lvTell', `${r.id}|${s.ruling}`, 'Tell players', 'go') : '')}${call && s?.dc && !r.dc ? b('lvDc', call.group_id, 'Show DC', 'txt') : ''}</span></div>`;
    if (dmg) { const foes = order().filter(c => c.foe); x = s?.applied ? '<div class="vs"><small>Applied</small></div>' : foes.length && !(s?.target_id && !foes.some(f => f.id === s.target_id)) ? `<div class="vs"><span class="row"><select id="to-${r.id}" aria-label="Who takes it">${opts([...(s?.target_id ? [] : [['', 'Who takes it?']]), ...foes.map(f => [f.id, f.name])], s?.target_id || '')}</select>${b('lvHit', r.id, 'Apply damage', 'go')}</span>${effect(r, s?.target_id)}</div>` : ''; }
    if (r.secret) x += `<div class="row">${b('lvSend', r.id, 'Send to log')}</div>`;
  } else {
    if (r.ruling || r.dc) x += `<div class="vs">${r.ruling ? `<b class="say">${esc(r.ruling)}</b>` : ''}${r.dc ? `<small>DC ${r.dc}</small>` : ''}</div>`;
    if (own && atk && r.ruling !== 'Miss' && r.dice.key && r.id === last('attack')) x += `<div class="row">${b('lvDmg', r.id, 'Roll damage and impact')}</div>`;
  }
  if (blastOf(r)) { x += blast(r); if (agentHere()) x += S.d.state.took.includes(r.id) ? '<div class="vs"><small>On your sheet</small></div>' : r.id === L.t.rolls.filter(blastOf).at(-1)?.id ? `<div class="row"><small>Caught in it?</small>${b('lvCaught', r.id + '|full', `Failed: take ${r.total}`)}${b('lvCaught', r.id + '|half', `Passed: take ${half(r.total)}`)}</div>` : ''; }
  if (atk) x += shaveRow(r, me_);
  const cs = dmg && r.target_id && order().find(c => c.id === r.target_id)?.character_id ? shaveFor(r) : null; if (cs) x += `<div class="vs"><small>${cs.ok ? `${SHAVE} passed: half damage${decisive(r) ? '. The decisive blow doesn\'t knock them out or down them: only 0 HP does' : ''}` : `${SHAVE} failed: full damage`}.</small></div>`;
  if (dmg && me_ && r.target_id === me_.id) { const t = impact(r.dice, r.mod, { vest: hasVest(S.d) }); x += S.d.state.took.includes(r.id) ? '<div class="vs"><small>On your sheet</small></div>' : `<div class="row">${b('lvTake', r.id, cs?.ok ? `Take ${halved(t.dmg)} damage, halved by ${SHAVE}` : `Take ${t.dmg} damage`, 'go')}</div>`; }
  return `<div class="ent${r.secret ? ' prv' : ''}"><div class="hd"><div><b>${esc(r.who)}</b> ${esc(r.label)}${r.target ? ` <small>at ${esc(r.target)}</small>` : ''}${r.secret ? ' <small class="tag">Only you see this</small>' : ''}</div><b class="tot" aria-label="Total">${r.total}</b></div><small>${dice(r)}${dmg ? `. ${hitText(r)}` : ''}</small>${x}</div>`;
}
// A blast is one roll for everyone in it. Whoever was caught takes all of it or half.
const blastOf = r => (r.kind === 'dice' && /^blast\|/.test(r.dice.key || '') ? r.dice.key.slice(6) : null), half = n => Math.floor(n / 2);
function blast(r) {
  const s = L.t.secrets[r.id]; if (sm()) { const foes = order().filter(c => c.foe && !c.is_out); return s?.applied ? '<div class="vs"><small>Applied</small></div>' : foes.length ? `<div class="vs"><small>Who was caught? Full for a failed save, half for a pass.</small>${foes.map(f => `<label class="row">${esc(f.name)}<select class="sp" id="bl-${r.id}-${f.id}" aria-label="${esc(f.name)}">${opts([['', 'Not caught'], ['full', `Full, ${r.total}`], ['half', `Half, ${half(r.total)}`]], '')}</select></label>`).join('')}${b('lvBlast', r.id, 'Apply to them', 'go')}</div>` : ''; }
  return '';
}
const last = k => L.t.rolls.filter(r => r.kind === k && r.character_id === S.id).at(-1)?.id;
/* Close Shave: a CL5 reaction. The save's key names the attack it answers, so every browser reads it from the log. */
const shaveOf = atk => L.t.rolls.find(q => q.kind === 'check' && q.dice?.key === 'shave|' + atk.id), decisive = r => r.dice.hit === 6 && !r.dice.gun;
// The Close Shave that covers this damage roll: one made against the last attack on the same target, by the same attacker, with no damage rolled for it yet.
function shaveFor(r) {
  const l = L.t.rolls, i = l.indexOf(r), atk = l.slice(0, i).reverse().find(q => q.kind === 'attack' && q.target_id === r.target_id); if (!atk || (atk.dice.key && r.dice.key && atk.dice.key !== r.dice.key)) return null;
  if (l.slice(l.indexOf(atk) + 1, i).some(q => q.kind === 'damage' && q.target_id === r.target_id)) return null; const sv = shaveOf(atk); return sv ? { ok: shaved(sv, atk), sv, atk } : null;
}
// Offered on an attack at your agent once the Spy Master tells you it hit, before any damage is rolled for it.
function shaveRow(r, me_) {
  const sv = shaveOf(r); if (sv) return `<div class="vs"><small>${SHAVE}: ${esc(sv.label.replace(/^Close Shave, /, ''))}, rolled ${sv.total}. ${shaved(sv, r) ? 'Passed: half damage from this hit' : 'Failed'}.</small></div>`;
  if (!me_ || r.target_id !== me_.id || r.ruling !== 'Hit' || !agentHere()) return ''; const x = derive(S.d, R); if (!x.shave || !x.hp) return '';
  const l = L.t.rolls; if (l.slice(l.indexOf(r) + 1).some(q => q.kind === 'damage' && q.target_id === r.target_id)) return '';
  const f = L.t.fight, used = f && S.d.state.shave.f === f.id && S.d.state.shave.r === f.round; if (used) return `<div class="vs"><small>You've used your reaction this round, so no ${SHAVE}.</small></div>`;
  const best = x.saves[2] > x.saves[1] ? 'CON' : 'DEX';
  return `<div class="row"><small>${SHAVE}? A reaction: beat ${r.total} to take half.</small>${['DEX', 'CON'].map(a => b('lvShave', `${r.id}|${a}`, `${a} save ${sign(x.saves[AB.indexOf(a)])}`, a === best ? 'go' : '')).join('')}</div>`;
}
const effect = (r, id) => { const f = order().find(c => c.id === id)?.foe; if (!f) return ''; const t = impact(r.dice, r.mod, f); return `<small>${t.kill ? 'A headshot kills a Mook outright' : `${t.dmg} damage${t.bleed ? ` and a 1d${t.bleed} bleed` : ', no bleeding'}${t.name === 'stopped by the vest' ? '. The vest stops the vital hit' : ''}`}${r.dice.hit === 6 && !r.dice.gun ? '. On a decisive blow you can drop them instead' : ''}.</small>`; };
function panel() {
  const t = L.t, n = t?.rolls.at(-1), calls = t ? t.calls.filter(c => !c.roll_id && c.character_id && (agentHere() && S.at === 'agent' ? c.character_id === S.id : !sm() && party(c.character_id)?.owner_id === viewer())) : [], c = mine(), own = agentHere(), hits = c ? t.rolls.filter(r => r.kind === 'damage' && r.target_id === c.id && !S.d.state.took.includes(r.id)).length : 0, news = calls.length ? `Roll called: ${calls[0].label}` : c && c.init == null ? 'Roll initiative' : L.notice && !P.open ? L.notice : sm() && EN.news(t) ? EN.news(t) : hits ? 'You\'re hit. Open to take the damage' : t ? CX.news(t) || FX.news(t) : '';
  const bar = `<button type="button" class="peek" id="b-peek" data-a="lvPeek" aria-expanded="${P.open}">${news ? `<b class="say">${esc(news)}</b>` : n ? `<span>${esc(n.who)}: ${esc(n.label)}</span>${n.total != null ? `<b>${n.total}</b>` : ''}` : '<span>Dice and log</span>'}<span>${P.open ? 'Close' : 'Open'}</span></button>`;
  if (!t) return bar + `<div class="in"><p>${L.lost ? `Can't reach the table. ${esc(L.why || '')}. Trying again` : 'Connecting to the table…'}</p></div>`;
  return bar + `<div class="in"><div class="hd"><h2>The table</h2><small class="${L.lost ? 'bad' : ''}">${L.lost ? 'Connection lost. Trying again' : L.up ? 'Live' : 'Updates every few seconds'}</small>${b('lvPanel', 1, 'Hide', 'txt tuck')}</div>
  ${L.notice ? `<div class="call"><p>${esc(L.notice)}</p>${b('lvOk', 1, 'OK')}</div>` : ''}
  ${calls.map(c => `<div class="call"><p>The Spy Master calls for <b>${esc(c.label)}</b>${c.adv ? ` with ${c.adv > 0 ? 'advantage' : 'disadvantage'}` : ''}${own && c.character_id === S.id ? '' : ` from ${esc(party(c.character_id)?.codename)}`}${c.dc ? `, DC ${c.dc}` : ''}</p>${b('lvCall', c.id, own && (c.character_id === S.id || S.team?.some(a => a.id === c.character_id)) ? 'Roll' : 'Open sheet to roll', 'go')}</div>`).join('')}
  ${c && c.init == null ? `<div class="call"><p>A fight has started</p>${b('rl', 'i', 'Roll initiative', 'go')}</div>` : ''}
  ${FX.strip(t)}${MS.strip(t, sm())}${sm() && S.at === 'camp' ? '' : EN.strip(t) + CX.view(t, sm())}
  ${t.fight && !(sm() && S.at === 'camp') ? `<div class="turns"><div class="lbl">${t.fight.round ? `Round ${t.fight.round}` : 'Rolling initiative'}</div>${order().map(o => `<div class="${o.acting ? 'now' : ''}${o.is_out ? ' out' : ''}"><span>${o.acting ? '▸ ' : ''}${esc(o.name)}${o.hidden ? ' <small>(hidden)</small>' : ''}</span><span>${o.init ?? '—'}</span></div>`).join('')}</div>` : ''}
  <div class="row">${b('rl', 'free', 'Roll dice')}${FX.button(t)}${t.map && S.at !== 'map' ? b('lvMap', 1, 'Open the map') : ''}${own ? '<small>Or press a boxed number on your sheet. Right-click it for advantage and more. On a phone, hold it.</small>' : ''}</div>
  <div class="log" role="log" tabindex="0" aria-label="Campaign log">${t.rolls.slice().reverse().map(entry).join('') || '<p><small>No rolls yet.</small></p>'}</div></div>`;
}

/* Rolling: one card for every kind of roll */
function open(key) {
  const [k, ...rest] = key.split(':'), a = rest.join(':'), own = agentHere(), x = own ? derive(S.d, R) : null, s = own ? S.d.state : null, t = L.t; if (!t) return toast('Still connecting to the table'); if (D?.wait || (!spot && key === tap.key && Date.now() - tap.at < 500)) return; tap = { key, at: Date.now() }; shut();
  const base = { adv: 0, extra: 0, typed: '', target: '', parts: [], who: own ? { agent: S.id } : {}, d20: true, mi: 0, impact: 'roll', crit: false, hide: false, stage: 'ask' }, pb = n => (n ? [['proficiency', n]] : []);
  if (k === 'free') D = { ...base, kind: 'dice', label: 'Dice', d20: false, text: '1d20' };
  else if (k[0] === 'f' && sm()) { // an enemy: fa attacks, fd rolls damage, fs saves or looks around, fx is an attack that only has an effect, fr is plain dice
    const [id, w, m] = a.split('|'), q = foeOf(id); if (!q) return; const away = t => (q.fight || q.hidden ? t : `${q.name}: ${t}`), n = t => ({ ...base, npc: id, who: q.fight ? { foe: id } : {}, name: q.name, hide: P.hid, key: id, label: t }), st = foeStats(R, q.f); // out of a fight there's nobody for the database to roll as, so the label says who it is
    if (k === 'fs') { const v = w === 'per' ? st.per : st.saves[w === 'break' ? 'WIS' : w]; D = { ...n(w === 'per' ? 'Perception' : w === 'break' ? 'WIS save to hold their nerve, DC 12' : w + ' save'), kind: 'check', parts: [[w === 'per' ? 'Perception' : w === 'break' ? 'WIS' : w, v]] }; }
    else if (k === 'fr') D = { ...n(m), kind: 'dice', d20: false, text: w, fixed: true };
    else if (k === 'fx') D = { ...n(w), kind: 'attack', parts: [['attack', q.f.atk]], uses: w };
    else { const l = attacks(id, k === 'fd'), i = w == null ? -1 : l.findIndex(x => x.at === `${w}|${m}`), last_ = l.findIndex(x => x.t === L.arm?.[id] && (k === 'fd' || x.left)); D = { ...n(k === 'fa' ? 'attack' : 'damage'), kind: k === 'fa' ? 'attack' : 'damage', d20: k === 'fa', parts: k === 'fa' ? [['attack', q.f.atk]] : [], modes: [...l, { t: 'Something else', other: true, gun: true }], text: '1d6+1' }; D.mi = i >= 0 ? i : last_ >= 0 ? last_ : Math.max(0, l.findIndex(x => x.left)); if (k === 'fa') D.adv = D.modes[D.mi].adv || 0; }
    D.target = L.aim?.[id] || ''; D.say = away;
  }
  else if (!own) return;
  else if (k === 'w' || k === 'd') { const w = a === 'Unarmed strike' ? unarmed(S.d, x, R) : x.weapons.find(w => w.n === a); if (!w) return; const m = modes(w, S.d); if (w.rounds) { const q = m.find(q => q.t === w.mode); if (!q.dice.length) return toast(`${q.t} rounds do no damage`); D = { ...base, kind: 'dice', d20: false, text: modeText(q), blast: q.t, label: `${a}, ${q.t.toLowerCase()} blast, DC ${w.dc}` }; return launch(); } const gun = w.mag > 0; if (gun && k === 'w' && !w.left) return toast(`The ${a} is empty. Reload first`); const want_ = k === 'd' && L.shot?.n === a ? L.shot.mode : w.mode, mi = Math.max(0, m.findIndex(q => q.t === want_)); D = { ...base, kind: k === 'w' ? 'attack' : 'damage', d20: k === 'w', key: a, label: a + (k === 'w' ? ' attack' : ' damage'), parts: k === 'w' ? [[w.stat, w.mod], ...pb(w.hit - w.mod)] : [], modes: m, stat: w.stat, hint: w.w.Properties, target: L.aim?.me || '', mi, adv: k === 'w' ? m[mi]?.adv || 0 : 0, gun: gun && k === 'w' ? a : null, left: w.left }; }
  else {
    let kind = 'check', label, parts, call, adv = 0, what = k === 's' ? 'skill:' + a : k === 'v' ? 'save:' + AB[a] : ''; if (k === 'c') { call = t.calls.find(c => c.id === a && !c.roll_id); if (!call) return; what = call.what; adv = call.adv; }
    const [wk, wn] = [what.split(':')[0], what.split(':').slice(1).join(':')];
    if (wk === 'skill' && wn in SKILL) { const i = SKILL[wn]; label = wn; parts = [[AB[i], x.m[i]], ...pb(x.skill(wn) - x.m[i])]; } else if (wk === 'save' && AB.includes(wn)) { const i = AB.indexOf(wn); label = wn + ' save'; parts = [[wn, x.m[i]], ...pb(x.saves[i] - x.m[i])]; }
    else if (k === 'i') { kind = 'init'; label = 'Initiative'; parts = [['DEX', x.m[1]], ...(x.init > x.m[1] ? [['Alert', x.init - x.m[1]]] : [])]; } else if (k === 'k') { const q = x.kits.find(q => q.n === a), m = x.m[AB.indexOf(q.stat)]; label = a; parts = [[q.stat, m], ...pb(q.mod - m)]; } else { label = 'Check'; parts = []; }
    D = { ...base, kind, label: call?.label || label, parts, adv, call: call?.id, custom: call && !/^(skill|save):/.test(what), tie: x.st[1] };
  }
  if (s?.exh && s.exh < 4 && D.d20) D.parts.push([`Exhausted level ${s.exh}`, -2 * s.exh]);
  if (own && D.d20) D.conds = [...x.conds].filter(c => c !== 'Exhausted' && /dvantage|fail/.test(R.cond[c]));
  if (D.npc && D.d20) D.conds = condsOf(D.npc).filter(c => /dvantage|fail/.test(R.cond[c]));
  if (D.npc && D.kind === 'damage') { const r = t.rolls.filter(r => r.kind === 'attack' && r.dice.key === D.npc).at(-1); D.crit = r?.dice.sum === 20; }
  if (D.kind === 'damage' && own && !D.npc) { const r = t.rolls.filter(r => r.kind === 'attack' && r.character_id === S.id).at(-1); D.crit = r?.dice.key === D.key && r.dice.sum === 20; }
  return launch();
}
// Rolls something that isn't on the sheet in front of you. after gets the roll's id once it's made.
export const rollFor = o => { if (D?.wait) return; shut(); D = { adv: 0, extra: 0, typed: '', target: '', who: {}, d20: true, mi: 0, impact: 'roll', crit: false, hide: false, stage: 'ask', kind: 'check', ...o }; return launch(); };
const total = () => D.parts.reduce((a, p) => a + p[1], 0) + (D.extra || 0), mode = () => D.modes?.[D.mi];
// A click rolls at once. A right-click, or a long press, opens the choices first.
let spot = null, tap = {}, fade = 0; export const choose = p => { spot = p; };
const unmenu = () => { $('#rmenu')?.remove(); };
export function shut() { clearTimeout(fade); unmenu(); $('#roll')?.close(); D = null; }
function launch() {
  const p = spot; spot = null; if (D.target && !order().some(c => c.id === D.target)) D.target = '';
  if (/attack|damage/.test(D.kind) && !D.target) { const l = order().filter(c => !c.is_out && (D.npc ? c.character_id : !c.character_id)); if (l.length === 1) D.target = l[0].id; }
  if (D.custom || (D.kind === 'dice' && !D.blast && !D.fixed) || (D.kind === 'damage' && mode()?.other)) return show(); // these need something typed in
  if (p || D.conds?.length) return menu(p || press); return quick();
}
const quick = () => { unmenu(); D.quick = true; return send(); };
let press = { x: 200, y: 200 }; addEventListener('pointerdown', e => { press = { x: e.clientX, y: e.clientY }; if (D && !D.wait && $('#rmenu') && !e.target.closest('#rmenu')) { unmenu(); D = null; } }, true);
addEventListener('hashchange', () => shut());
addEventListener('keydown', e => { if (e.key !== 'Escape' || document.querySelector('dialog:modal')) return; if ($('#rmenu') || $('#roll[open]')) shut(); });
function menu(p) {
  let e = $('#rmenu'); const fresh = !e, at = document.activeElement?.id; if (fresh) { e = document.createElement('div'); e.id = 'rmenu'; e.className = 'idx'; e.setAttribute('role', 'dialog'); e.setAttribute('aria-label', 'Roll options'); document.body.append(e); }
  const dmg = D.kind === 'damage', m = mode(), tg = /attack|damage/.test(D.kind) && !m?.blast ? order().filter(c => c.id !== D.npc && (!D.who.agent || c.character_id !== D.who.agent) && !c.is_out) : [], o = (x, t, on) => b('rm', x, t, on ? 'on' : '', `aria-pressed="${!!on}"`);
  e.innerHTML = `<b>${esc(D.name ? `${D.name}: ${D.label}` : D.label)}</b>${D.conds?.length ? `<div class="warn">${D.conds.map(c => `<p><b>${c}.</b> ${R.cond[c].split(' <i>')[0]}</p>`).join('')}</div>` : ''}
  <div class="go3">${dmg ? b('rm', 'go', 'Roll', 'go') + (m?.blast ? '' : b('rm', 'twice', 'Roll impact twice, keep the higher')) : b('rm', 'adv|0', 'Normal', D.adv === 0 ? 'go' : '') + b('rm', 'adv|1', 'Advantage', D.adv > 0 ? 'go' : '') + b('rm', 'adv|-1', 'Disadvantage', D.adv < 0 ? 'go' : '')}</div>
  ${D.npc && D.modes?.length > 1 ? `<small>Weapon</small><div class="chips">${D.modes.map((q, i) => o('m|' + i, esc(q.t), i === D.mi)).join('')}</div>` : ''}
  ${tg.length ? `<small>Target</small><div class="chips">${tg.map(c => o('t|' + c.id, esc(c.name), c.id === D.target)).join('')}</div>` : ''}
  <div class="chips">${dmg ? o('crit', 'Critical hit', D.crit) : ''}${sm() && !D.call ? o('hide', 'Only I see it', D.hide) : ''}${b('rm', 'more', 'More options', 'txt')}</div>`;
  if (fresh) { D.at = p; } const w = e.offsetWidth, h = e.offsetHeight; e.style.left = Math.max(8, Math.min(D.at.x, innerWidth - w - 8)) + 'px'; e.style.top = Math.max(8, Math.min(D.at.y, innerHeight - h - 8)) + 'px'; (fresh ? e.querySelector('.go') : at && document.getElementById(at))?.focus({ preventScroll: true });
}
function chose(x) {
  if (!D || D.wait) return; const [k, v] = x.split('|');
  if (k === 'adv') D.adv = +v; else if (k === 'twice') D.impact = 'twice'; else if (k === 'more') { unmenu(); return show(); } else if (k !== 'go') { if (k === 'm') { D.mi = +v; if (D.npc && D.kind === 'attack') D.adv = mode().adv || 0; if (D.kind === 'damage' && mode().other) { unmenu(); return show(); } } if (k === 't') D.target = D.target === v ? '' : v; if (k === 'crit') D.crit = !D.crit; if (k === 'hide') { D.hide = !D.hide; if (D.npc) P.hid = D.hide; } return menu(); }
  return quick();
}
function show() {
  let e = $('#roll'); if (!e) { e = document.createElement('dialog'); e.id = 'roll'; document.body.append(e); e.addEventListener('cancel', () => { D = null; }); e.addEventListener('click', v => { if (v.target === e && e.matches(':modal')) shut(); }); }
  const ask_ = D.stage === 'ask' && !(D.quick && D.wait), on = document.activeElement, at = on?.id, was = e.open && e.matches(':modal'); e.classList.toggle('res', !ask_); clearTimeout(fade);
  e.innerHTML = `<form class="idx" data-f="roll"><div class="row"><h2>${esc(D.name ? `${D.name}: ${D.label}` : D.label)}</h2>${b('lvNo', 1, 'Close', 'txt sp')}</div>${ask_ ? form() : D.stage === 'ask' ? '<p class="big dim">…</p>' : result()}</form>`;
  if (ask_) { if (!was) { if (e.open) e.close(); e.showModal(); } if (at && e.querySelector('#' + CSS.escape(at))) document.getElementById(at).focus(); else $('#r-go')?.focus(); return; }
  if (was) e.close(); if (!e.open) { e.show(); (was ? e.querySelector('.go') || e.querySelector('.act button') : on)?.focus({ preventScroll: true }); } e.setAttribute('role', 'status');
  if (D.stage === 'done' && !e.querySelector('.go')) { const d = D, off = () => { if (D !== d) return; if (e.matches(':hover')) fade = setTimeout(off, 3000); else shut(); }; fade = setTimeout(off, 12000); }
}
const pick = (id, label, l, v) => `<label class="f"><span>${label}</span><select id="${id}" data-r="${id.slice(2)}">${opts(l, v)}</select></label>`;
function form() {
  const dmg = D.kind === 'damage', m = mode(), tg = order().filter(c => c.id !== D.npc && c.character_id !== (D.who.agent || 0) && !c.is_out), q = dmg && m && !m.other ? `${m.dice.map(([n, f]) => `${n * (D.crit ? 2 : 1)}d${f}`).join(' + ') || '1'}${m.mod && m.dice.length ? ' ' + sign(m.mod) : ''}${m.best ? ', rolled twice, keep the higher' : ''}` : '';
  return `${D.d20 ? `<p class="sum">d20 ${sign(total())}</p><small>${D.parts.map(([n, v]) => `${esc(n)} ${sign(v)}`).join(', ') || 'No bonus. Add one below if you have it'}</small>` : q ? `<p class="sum">${q}</p>` : ''}
  ${D.conds?.length ? `<div class="warn">${D.conds.map(c => `<p><b>${c}.</b> ${R.cond[c].split(' <i>')[0]}</p>`).join('')}<small>Set advantage or disadvantage below if this applies.</small></div>` : ''}
  <div class="g2">${D.modes?.length > 1 && (dmg || D.npc || D.gun) ? pick('r-mi', D.npc ? 'Weapon' : 'How', D.modes.map((x, i) => [i, x.t || 'Normal']), D.mi) : ''}
  ${D.kind === 'dice' || (dmg && m?.other) ? `<label class="f"><span>Dice</span><input id="r-text" data-r="text" value="${esc(D.text)}" maxlength="40" placeholder="2d6+3" autocomplete="off"></label>` : ''}
  ${dmg && !m?.blast ? pick('r-impact', 'Impact', [['roll', 'Roll a d6'], ['twice', 'Roll twice, keep the higher'], ...[1, 2, 3, 4, 5, 6].map(n => [n, `It's a ${n}`])], D.impact) : ''}
  ${dmg && D.kind !== 'dice' ? '' : pick('r-adv', 'Advantage', [[0, 'Normal'], [1, 'Advantage'], [-1, 'Disadvantage']], D.adv)}
  ${((dmg && !m?.blast) || D.kind === 'attack') && tg.length ? pick('r-target', 'Target', [['', 'No one in particular'], ...tg.map(c => [c.id, c.name])], D.target) : ''}
  <label class="f"><span>Extra modifier</span><input id="r-extra" data-r="extra" type="number" inputmode="numeric" min="-40" max="40" value="${D.extra || ''}" placeholder="0"></label>
  <label class="f"><span>${D.d20 ? 'Rolled your own d20? It shows' : 'Rolled your own? Dice add up to'}</span><input id="r-typed" data-r="typed" type="number" inputmode="numeric" value="${esc(D.typed)}" placeholder="Leave empty to roll here"></label></div>
  ${dmg ? `<label class="chk"><input type="checkbox" id="r-crit" data-r="crit" ${D.crit ? 'checked' : ''}>Critical hit: twice the damage dice</label>` : ''}${sm() && !D.call ? `<label class="chk"><input type="checkbox" id="r-hide" data-r="hide" ${D.hide ? 'checked' : ''}>Only I see this roll. I can send it to the log later</label>` : ''}${D.gun ? `<small>${D.left < m.cost ? `Only ${D.left} left, so this is a normal attack that empties the magazine.` : `Uses ${m.cost} of ${D.left} rounds.`}</small>` : ''}${D.hint ? `<small>${esc(D.hint)}.</small>` : ''}
  <div class="row act"><button class="go" id="r-go" ${D.wait ? 'disabled' : ''}>${D.wait ? 'Rolling…' : 'Roll'}</button></div>`;
}
function result() {
  const r = L.t.rolls.find(r => r.id === D.got); if (!r) return '<p>Rolled. The result is in the log.</p>'; const nat = D.d20 && (r.dice.sum === 20 || r.dice.sum === 1) ? `<p><b>Natural ${r.dice.sum}.</b></p>` : '';
  return `<p class="big">${r.total}</p><p>${dice(r)}</p>${nat}${r.kind === 'damage' ? `<p>${hitText(r)}</p>` : ''}${r.kind === 'attack' && !sm() ? '<p>Your Spy Master will tell you if it hits.</p>' : ''}${D.note ? `<small>${esc(D.note)}</small>` : ''}<div class="row act">${r.kind === 'attack' && D.modes?.length ? b('rl', D.npc ? 'fd:' + D.npc : 'd:' + D.key, 'Roll damage and impact', 'go') : ''}${D.kind === 'dice' && !D.blast && !D.fixed ? b('rl', 'free', 'Roll again') : ''}</div>`;
}
async function send() {
  if (!D || D.wait) return; const m = mode(), dmg = D.kind === 'damage', r = { ...D.who, kind: D.kind, label: D.label, key: D.key, adv: D.adv, target: D.target || null, secret: !!D.hide, call: D.call, tie: D.tie }; let p = null;
  if (D.kind === 'dice' || (dmg && m.other)) { p = parseDice(D.text); if (!p) return toast('Write the dice like 2d6+3'); if (D.kind === 'dice' && !D.blast && !D.fixed) r.label = D.text.trim(); } else if (dmg) p = m;
  if (p) { r.dice = dmg && D.crit ? p.dice.map(([n, f]) => [n * 2, f]) : p.dice; r.mod = p.mod + (D.extra || 0); r.parts = D.extra ? `extra ${sign(D.extra)}` : ''; } else { r.mod = total(); r.parts = [...D.parts, ...(D.extra ? [['extra', D.extra]] : [])].map(([n, v]) => `${n} ${sign(v)}`).join(', '); }
  if (D.gun && D.left < m.cost && m.adv && D.adv === m.adv) r.adv = 0;
  if (dmg && m.blast) { r.kind = 'dice'; r.target = null; r.key = 'blast|' + m.blast; } else if (dmg) { r.adv = m.best ? 1 : 0; r.impact = /^\d$/.test(D.impact) ? +D.impact : D.impact; r.gun = !!m.gun; r.cuts = !!m.cuts; r.crit = D.crit; if (D.npc && m.gun && !marksman(R, foeOf(D.npc)?.f)) r.nohead = true; }
  if (D.blast) r.key = 'blast|' + D.blast; if (m?.blast) r.label = `${m.t} blast`; else if (m?.t && !m.other) r.label = D.npc ? `${m.t} ${D.label}` : `${D.label}, ${m.t.toLowerCase()}`; if (D.say) r.label = D.say(r.label); if (D.typed !== '') r.typed = Math.round(+D.typed);
  const d = D; d.wait = true; show(); L.aim = { ...L.aim, [D.npc || 'me']: D.target }; if (D.npc && m) L.arm = { ...L.arm, [D.npc]: m.t };
  try { d.got = await act(async () => { const id = await rpc('roll', { cid: L.cid, r }); await d.after?.(id); return id; }); if (d.npc) (d.uses ? useUp(d.npc, d.uses) : m?.cost && (d.kind === 'attack' || m.blast) ? spend(d.npc, m.w, m.cost) : null)?.catch(e => toast(e.message)); if (d.gun && agentHere()) { const f = shoot(S.d, d.gun, R, m.t); if (f) { L.shot = { n: d.gun, mode: f.mode }; S.d.state.mode[d.gun] = m.t; changed(); d.note = (f.last ? `Last rounds. That's a normal attack, and the ${d.gun} is empty.` : `${derive(S.d, R).weapons.find(w => w.n === d.gun).left} rounds left.`); } } if (D === d) d.stage = 'done'; } finally { d.wait = false; if (D === d) show(); }
}
document.addEventListener('input', e => { const k = e.target.dataset.r; if (!k || !D || e.target.tagName === 'SELECT' || e.target.type === 'checkbox') return; D[k] = k === 'extra' ? Math.max(-40, Math.min(40, Math.round(+e.target.value) || 0)) : e.target.value; if (k === 'extra' && D.d20) $('#roll .sum').textContent = `d20 ${sign(total())}`; });
document.addEventListener('change', e => {
  const t = e.target, k = t.dataset.r; if (k && D) { if (t.type === 'checkbox') { D[k] = t.checked; if (k === 'hide' && D.npc) P.hid = t.checked; } else if (t.tagName === 'SELECT') { const was = mode(); D[k] = k === 'adv' || k === 'mi' ? +t.value : t.value; if (k === 'mi' && D.kind === 'attack' && was.adv !== mode().adv) D.adv = mode().adv || 0; } else return; return show(); }
  if (t.dataset.vs && t.value) { const c = order().find(c => c.id === t.value); go_(() => ask(db.from('roll_secrets').update({ target_id: c.id, ac: c.foe ? c.foe.ac : party(c.character_id)?.ac ?? null }).eq('roll_id', t.dataset.vs))); }
  if (t.dataset.set) { const [tab, col, id] = t.dataset.set.split('|'); kept.delete(t.id); go_(() => ask(db.from(tab).update({ [col]: col === 'note' ? t.value : t.value === '' ? null : Math.round(+t.value) }).eq('id', id))); }
  if (t.id === 'add-b') { for (const i of ['add-n', 'add-hp', 'add-ac', 'add-atk']) kept.delete(i); L.add = t.value; paint(); } if (t.id === 'call-w') { L.what = t.value; paint(); }
});
const go_ = f => act(f).catch(e => toast(e.message));

/* The Spy Master's desk, on the campaign page */
function desk() { return sm() ? `<section class="paper dk d1" aria-label="Mission">${MS.desk(L.t)}</section><section class="paper dk d2" aria-label="Combat and chases">${fight()}${CX.desk(L.t)}</section><section class="paper dk d3" aria-label="Checks">${calling()}</section>` : ''; }
const wait = () => L.t?.waiting || [];
function fight() {
  const f = L.t.fight, P_ = L.t.party, head = t => `<h2 class="sec">${t}</h2>`;
  if (!f) return head('Combat') + (P_.length ? `<div class="ticks">${P_.map(p => `<label class="chk"><input type="checkbox" id="in-${p.id}" ${p.owner_id === me.id ? '' : 'checked'}>${esc(p.codename)}</label>`).join('')}</div>` : '<small>No agents yet. You can still run a fight between enemies.</small>') + (wait().length ? `<b>Enemies on the map</b><div class="ticks">${wait().map(t => `<label class="chk"><input type="checkbox" id="wt-${t.id}" checked>${esc(t.name)}</label>`).join('')}</div><small>Anyone you leave out can join later. Those your agents can't see join hidden.</small>` : '') + `<div class="row act">${b('lvFight', 1, 'Start a fight', 'go')}${b('plans', '', 'Planned encounters')}</div>` + EN.strip(L.t);
  const l = order(), now = l.find(c => c.acting), todo = l.filter(c => c.init == null).length, B = R.foe[L.add] || null, away = P_.filter(p => !l.some(c => c.character_id === p.id));
  return `<h2 class="sec">${f.round ? `Round ${f.round}` : 'Initiative'} <small>${now ? esc(now.name) + "'s turn" : todo ? `${todo} still to roll` : 'Everyone has rolled'}</small></h2>
  <div class="row act">${b('lvNext', f.round + '|' + (now?.id || ''), f.round ? 'Next turn' : 'Start round 1', 'go')}${f.round ? b('lvRound', f.round + '|' + (now?.id || ''), `End round ${f.round} now`) : ''}${l.some(c => c.foe && c.init == null) ? b('lvInit', 1, 'Roll initiative for enemies') : ''}${b('lvEnd', 1, 'End the fight', 'txt sp')}</div>
  ${EN.strip(L.t)}<div class="cbs">${l.map(row).join('')}</div>
  ${away.length ? `<div class="row act"><select id="late" aria-label="Agent to add">${opts(away.map(p => [p.id, p.codename]), '')}</select>${b('lvJoin', 1, 'Add agent')}</div>` : ''}
  ${wait().length ? `<div class="row act"><select id="late-e" aria-label="Enemy on the map to add">${opts([...(wait().length > 1 ? [['all', `All ${wait().length} on the map`]] : []), ...wait().map(t => [t.id, t.name])], '')}</select>${b('lvWait', 1, 'Add from map')}</div>` : ''}
  <form data-f="foe" class="add"><label class="f"><span>Add an enemy</span><select id="add-b">${opts([['', 'Someone new'], ...Object.entries(R.foe).map(([n, o]) => [n, `${n}, ${o.tier}`])], L.add || '')}</select></label><label class="f"><span>Name</span><input id="add-n" maxlength="50" required value="${esc(L.add || '')}"></label>
  <label class="f"><span>HP</span>${num('add-hp', B?.hp, 'HP', 'min="1" max="999" required')}</label><label class="f"><span>AC</span>${num('add-ac', B?.ac, 'AC', 'min="0" max="40" required')}</label><label class="f"><span>Attack</span>${num('add-atk', B?.atk, 'Attack bonus', 'min="-10" max="30" required')}</label><label class="f"><span>How many</span>${num('add-q', 1, 'How many', 'min="1" max="12" required')}</label>
  <div class="row w"><label class="chk"><input type="checkbox" id="add-h">Hidden from players</label>${B ? '' : '<label class="chk"><input type="checkbox" id="add-m">Mook</label><label class="chk"><input type="checkbox" id="add-v">Wears a vest</label>'}<button class="sp">Add</button></div></form>`;
}
function row(c) {
  const f = c.foe, p = party(c.character_id), k = c.id, bl = f ? f.wounds.reduce((a, w) => a + w.b, 0) : 0, o = L.open[k], down = f ? !f.hp : p?.hp === 0;
  return `<div class="cb${c.acting ? ' now' : ''}${c.is_out ? ' out' : ''}${f ? ' foe' : ''}"><div class="row">${num('init-' + k, c.init, `Initiative for ${c.name}`, `class="ini" data-set="combatants|init|${k}" placeholder="—"`)}<b class="nme">${esc(c.name)}</b>${[c.hidden && 'Hidden', c.is_out && 'Out', down && (f ? 'Down' : 'Downed'), f?.mook && 'Mook', f?.vest && 'Vest', ...(f?.state?.conds || [])].filter(Boolean).map(t => `<small class="tag">${t}</small>`).join('')}<span class="num${down ? ' bad' : ''}">HP ${f ? `${f.hp} / ${f.max_hp}` : p?.max_hp ? `${p.hp} / ${p.max_hp}` : '?'}</span><span class="num">AC ${f ? f.ac : p?.ac ?? '?'}</span>${bl ? `<span class="num bad">Bleeds ${bl}</span>` : ''}</div>
  <div class="row">${f ? b('rl', 'fa:' + k, `Attack ${sign(f.atk)}`) + b('rl', 'fd:' + k, 'Damage') + b('lvBlock', k, L.open['b' + k] ? 'Hide stat block' : 'Stat block', 'txt', `aria-expanded="${!!L.open['b' + k]}"`) + b('lvMore', k, o ? 'Less' : 'Manage', 'txt') : b('agent', c.character_id, 'Read file', 'txt') + b('lvMore', k, o ? 'Less' : 'Manage', 'txt')}</div>
  ${o ? `<div class="more">${f ? `<div class="row">${num('hurt-' + k, '', `Damage to ${c.name}`, 'min="0" max="999" placeholder="Damage"')}<select id="bld-${k}" aria-label="Bleeding">${opts([[0, 'No bleeding'], [4, 'Non-vital, 1d4 bleed'], [6, 'Vital, 1d6 bleed']], 0)}</select>${b('lvHurt', k, 'Apply')}${bl ? b('lvStop', k, 'Stop the bleeding') : ''}</div><div class="row"><label>HP ${num('hp-' + k, f.hp, 'HP', `data-set="foes|hp|${k}" min="0" max="999"`)}</label><label>AC ${num('ac-' + k, f.ac, 'AC', `data-set="foes|ac|${k}" min="0" max="40"`)}</label><label>Attack ${num('atk-' + k, f.atk, 'Attack', `data-set="foes|atk|${k}" min="-10" max="30"`)}</label></div><input id="note-${k}" data-set="foes|note|${k}" maxlength="300" value="${esc(f.note)}" placeholder="Note to yourself" aria-label="Note about ${esc(c.name)}">` : ''}<div class="row">${f ? b('lvHide', k, c.hidden ? 'Show to players' : 'Hide from players') : ''}${b('lvOut', k, c.is_out ? 'Back in the order' : 'Skip their turns')}${b('lvGone', k, 'Remove from the fight', 'txt')}</div></div>` : ''}${f && L.open['b' + k] ? inTracker(k) : ''}</div>`;
}
function calling() {
  const P_ = L.t.party, w = L.what || 'skill:Perception', groups = new Map(); for (const c of L.t.calls) groups.set(c.group_id, [...(groups.get(c.group_id) || []), c]);
  return `<h2 class="sec">Call for a check</h2>${P_.length ? `<form data-f="callf"><div class="ticks">${P_.map(p => `<label class="chk"><input type="checkbox" id="cl-${p.id}" ${p.owner_id === me.id ? '' : 'checked'}>${esc(p.codename)}</label>`).join('')}</div>
  <div class="add"><label class="f"><span>Roll</span><select id="call-w"><optgroup label="Skills">${opts(Object.keys(SKILL).map(s => ['skill:' + s, s]), w)}</optgroup><optgroup label="Saves">${opts(AB.map(s => ['save:' + s, s + ' save']), w)}</optgroup><option value="custom" ${w === 'custom' ? 'selected' : ''}>Something else</option></select></label>${w === 'custom' ? '<label class="f"><span>Name it</span><input id="call-n" maxlength="60" required></label>' : ''}<label class="f"><span>DC, if any</span>${num('call-dc', '', 'DC', 'min="1" max="60"')}</label><label class="f"><span>Advantage</span><select id="call-adv">${opts([[0, 'Normal'], [1, 'Advantage'], [-1, 'Disadvantage']], 0)}</select></label></div>
  <div class="row act"><label class="chk"><input type="checkbox" id="call-s">Show players the DC</label><button class="go sp">Call for it</button></div></form>` : '<small>Agents appear here once players create them.</small>'}
  ${[...groups.values()].reverse().slice(0, 6).map(g => { const c = g[0], dc = c.dc ?? c.hidden_dc; return `<div class="asked"><div class="row"><b>${esc(c.label)}</b>${dc ? `<small>DC ${dc}, ${c.dc ? 'shown' : 'hidden'}</small>` : ''}<span class="sp row">${dc && !c.dc ? b('lvDc', c.group_id, 'Show DC', 'txt') : ''}${g.some(c => !c.roll_id) ? b('lvDrop', c.group_id, 'Cancel', 'txt') : ''}</span></div><small>${g.map(c => `${esc(party(c.character_id)?.codename || 'Agent')}: ${c.roll_id ? L.t.rolls.find(r => r.id === c.roll_id)?.total ?? 'rolled' : 'waiting'}`).join(' · ')}</small></div>`; }).join('')}`;
}

/* Actions. app.js runs these with the rest, so a failed one shows its message. */
const upd = (t, v, id, k = 'id') => act(() => ask(db.from(t).update(v).eq(k, id))), turnOf = (x, end) => { const [r, t] = x.split('|'); return act(() => rpc('next_turn', { cid: L.cid, at_round: +r, at_turn: t || null, skip_to_end: !!end })); };
export const actions = {
  ...MS.actions, ...DS.actions, ...FX.actions, ...CX.actions, ...foeActions, ...EN.planActions,
  lvMap: () => go('#m=' + L.cid),
  rl: open, rm: chose, f_roll: send, lvNo: shut, lvPeek: () => { if (wide()) tuck(false); else { P.open = !P.open; paint(); } }, lvPanel: () => tuck(true), lvOk: () => { L.notice = ''; paint(); },
  lvCall: async x => { const c = L.t.calls.find(c => c.id === x); if (agentHere() && S.at === 'map' && c.character_id !== S.id && S.team?.some(a => a.id === c.character_id)) await swap(c.character_id); if (agentHere() && c.character_id === S.id) return open('c:' + x); want = x; P.open = false; go('#a=' + c.character_id); },
  lvRule: x => { const [id, w] = x.split('|'); return upd('roll_secrets', { ruling: L.t.secrets[id]?.ruling === w ? null : w }, id, 'roll_id'); }, lvTell: x => { const [id, w] = x.split('|'); return upd('rolls', { ruling: w || null }, id); },
  lvSend: x => upd('rolls', { secret: false }, x), lvDc: x => act(() => rpc('reveal_dc', { g: x })), lvDrop: x => act(async () => { for (const c of L.t.calls.filter(c => c.group_id === x && !c.roll_id)) await ask(db.from('calls').delete().eq('id', c.id)); }),
  lvDmg: x => open('d:' + L.t.rolls.find(r => r.id === x).dice.key),
  lvHit: x => { const r = L.t.rolls.find(r => r.id === x), id = $('#to-' + x).value, c = order().find(c => c.id === id); if (!c) return toast('Pick who takes it'); const t = impact(r.dice, r.mod, c.foe); kept.delete('to-' + x); return act(async () => { const n = await rpc('hit_foe', { foe: id, dmg: t.kill ? c.foe.hp : t.dmg, bleed_die: t.kill ? 0 : t.bleed, from_roll: x }); toast(t.kill ? `${c.name} is dead` : `${c.name} takes ${t.dmg}${n ? ` and bleeds ${n} a round` : ''}`); }); },
  lvTake: async x => { const r = L.t.rolls.find(r => r.id === x), t = impact(r.dice, r.mod, { vest: hasVest(S.d) }), cs = shaveFor(r)?.ok; if (cs) t.dmg = halved(t.dmg); const n = t.bleed ? die(t.bleed) : 0, round = L.t.fight?.round || 0; const ok = await once(d => { const s = d.state; if (s.took.includes(x)) return false; s.took = [...s.took, x].slice(-12); hurt(d, t.dmg, R); if (n && s.wounds.length < 12) s.wounds.push({ l: '', v: t.vital, b: n, r: round }); return true; }); if (ok) toast(`Took ${t.dmg}${cs ? `, halved by ${SHAVE}` : ''}${n ? `. The wound bleeds ${n} a round` : ''}${t.name === 'stopped by the vest' ? '. Your vest stopped the vital hit' : ''}${cs && decisive(r) ? '. The decisive blow doesn\'t knock you out' : ''}`); paint(); },
  lvShave: x => { const [id, a] = x.split('|'), r = L.t.rolls.find(q => q.id === id); if (!r || !agentHere()) return; const y = derive(S.d, R), i = AB.indexOf(a), s = S.d.state, f = L.t.fight;
    rollFor({ who: { agent: S.id }, key: 'shave|' + id, label: `Close Shave, ${a} save against ${r.total}`, parts: [[a, y.m[i]], ...(y.saves[i] > y.m[i] ? [['proficiency', y.saves[i] - y.m[i]]] : []), ...(s.exh && s.exh < 4 ? [[`Exhausted level ${s.exh}`, -2 * s.exh]] : [])], conds: [...y.conds].filter(c => c !== 'Exhausted' && /dvantage|fail/.test(R.cond[c])),
      after: () => once(d => { d.state.shave = { f: f?.id || '', r: f?.round || 0 }; return true; }) }); },
  lvBlast: x => { const r = L.t.rolls.find(r => r.id === x), hit = order().filter(c => c.foe).map(c => [c, $(`#bl-${x}-${c.id}`)?.value]).filter(q => q[1]); if (!hit.length) return toast('Pick who was caught'); return act(async () => { let first = x; for (const [c, w] of hit) { await rpc('hit_foe', { foe: c.id, dmg: w === 'full' ? r.total : half(r.total), bleed_die: w === 'full' && blastOf(r) === 'Fragmentation' ? 4 : 0, from_roll: first }); first = null; kept.delete(`bl-${x}-${c.id}`); } toast(`${hit.map(q => q[0].name).join(', ')} hit. Anyone who failed is Deafened and Prone`); }); },
  lvCaught: async x => { const [id, w] = x.split('|'), r = L.t.rolls.find(r => r.id === id), full = w === 'full', dmg = full ? r.total : half(r.total), n = full && blastOf(r) === 'Fragmentation' ? die(4) : 0, round = L.t.fight?.round || 0; const ok = await once(d => { const s = d.state; if (s.took.includes(id)) return false; s.took = [...s.took, id].slice(-12); hurt(d, dmg, R); if (full) s.conds = [...new Set([...s.conds, 'Deafened', 'Prone'])]; if (n && s.wounds.length < 12) s.wounds.push({ l: '', v: false, b: n, r: round }); return true; }); if (ok) toast(`Took ${dmg}${full ? `. You're Deafened and Prone${n ? `, and bleed ${n} a round` : ''}` : ''}`); paint(); },
  lvFight: () => act(async () => { const who = wait().filter(t => on('wt-' + t.id)).map(t => t.id); await rpc('start_combat', { cid: L.cid, agents: L.t.party.filter(p => on('in-' + p.id)).map(p => p.id) }); if (who.length) await rpc('join_fight', { cid: L.cid, who }); }), lvWait: () => act(() => { const v = val('late-e'); return rpc('join_fight', { cid: L.cid, who: v === 'all' ? wait().map(t => t.id) : [v] }); }), lvEnd: async () => { if (await confirmBox('End this fight? Enemies with a token stay on the map with the HP they have left. The rest are removed.', 'End the fight')) return act(() => rpc('end_combat', { cid: L.cid })); },
  lvNext: x => turnOf(x), lvRound: x => turnOf(x, true), lvJoin: () => act(() => rpc('add_agent', { cid: L.cid, chid: val('late') })),
  lvInit: () => act(async () => { for (const c of order().filter(c => c.foe && c.init == null)) await rpc('roll', { cid: L.cid, r: { foe: c.id, kind: 'init', label: 'Initiative', mod: (c.tie - 10) / 2, parts: `DEX ${sign((c.tie - 10) / 2)}`, tie: c.tie, secret: true } }); }),
  f_foe: () => act(async () => { const B = R.foe[L.add]; await rpc('add_foes', { cid: L.cid, f: { block: L.add || null, name: val('add-n'), hp: +val('add-hp'), ac: +val('add-ac'), atk: +val('add-atk'), dex: B?.dex || 0, mook: B ? B.tier === 'Mook' : on('add-m'), vest: B ? B.vest : on('add-v'), hidden: on('add-h') }, howmany: +val('add-q') }); for (const k of [...kept.keys()]) if (k.startsWith('add-')) kept.delete(k); if ($('#desk')) $('#desk').was = ''; }),
  f_callf: () => act(async () => { const what = val('call-w'), dc = val('call-dc'), agents = L.t.party.filter(p => on('cl-' + p.id)).map(p => p.id); await rpc('call_check', { cid: L.cid, agents, what, label: what === 'custom' ? val('call-n') : what.startsWith('save:') ? what.slice(5) + ' save' : what.slice(6), dc: dc ? +dc : null, show_dc: on('call-s'), adv: +val('call-adv') }); for (const k of ['call-dc', 'call-n', 'call-adv', 'call-s']) kept.delete(k); if ($('#desk')) $('#desk').was = ''; toast('The call is out'); }),
  lvBlock: x => { L.open['b' + x] = !L.open['b' + x]; paint(); }, lvMore: x => { L.open[x] = !L.open[x]; paint(); }, lvHurt: x => act(async () => { const n = Math.round(+val('hurt-' + x)), d = +val('bld-' + x); if (!(n >= 0) || (!n && !d)) throw new Error('Enter the damage'); const bl = await rpc('hit_foe', { foe: x, dmg: n, bleed_die: d }); kept.delete('hurt-' + x); kept.delete('bld-' + x); $('#desk').was = ''; if (bl) toast(`The wound bleeds ${bl} a round`); }),
  lvStop: x => upd('foes', { wounds: [] }, x), lvHide: x => upd('combatants', { hidden: !order().find(c => c.id === x).hidden }, x), lvOut: x => upd('combatants', { is_out: !order().find(c => c.id === x).is_out }, x), lvGone: x => act(() => ask(db.from('combatants').delete().eq('id', x))),
};
