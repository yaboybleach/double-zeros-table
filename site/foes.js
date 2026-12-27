// Enemy stat blocks the Spy Master can play from: beside the map, in the list of enemies to place, and in the combat tracker. Players never get any of this.
// An enemy is known by one id: its place in the fight if it's in one, or its token if it's only standing on the map.
import { $, esc, b, opts, ask, db, toast, S, R } from './app.js';
import { table, act, rpc, kept, repaint, fill } from './live.js';
import { spy, bars, redraw, nextName } from './map.js';
import { AB, SKILLSETS, VARIANTS, sign, foeStats, buildFoe } from './rules.js';
const U = { list: false, pick: '', v: [], armor: 'Kevlar vest', name: '', hide: false, give: null, off: null, on: null, ask: null, open: {} }, wide = () => matchMedia('(min-width:1000px)').matches;
const again = () => (S.at === 'map' ? bars() : repaint()), tiers = { Mook: [], Professional: [], Elite: [], Named: [] };

/* Finding and changing one enemy */
export function foeOf(id) {
  const c = table()?.order.find(c => c.id === id && c.foe); if (c) Object.assign(c.foe, owed.get(id)?.v); if (c) return { id, name: c.name, hidden: c.hidden, fight: true, f: c.foe, hp: c.foe.hp, max: c.foe.max_hp, dex: (c.tie - 10) / 2, wounds: c.foe.wounds, note: c.foe.note };
  const t = S.at === 'map' && spy().tokens?.find(t => t.id === id && t.foe); if (t) Object.assign(t.foe, owed.get(id)?.v); return t ? { id, name: t.name, hidden: t.hidden, fight: false, f: t.foe, hp: t.foe.hp, max: t.foe.max, dex: t.foe.dex || 0, wounds: [], note: t.foe.note || '' } : null;
}
const idOf = t => (t && !t.character_id ? (t.combatant_id && foeOf(t.combatant_id) ? t.combatant_id : t.foe ? t.id : null) : null);
// Shows on this screen at once, then saves. Until it's saved, older news from the table can't undo it.
const owed = new Map();
async function patch(id, v) {
  const q = foeOf(id); if (!q) return; const o = { v: { ...owed.get(id)?.v, ...v } }; owed.set(id, o); Object.assign(q.f, v); again();
  try { await act(() => ask(q.fight ? db.from('foes').update(v).eq('id', id) : db.from('tokens').update({ foe: q.f }).eq('id', id))); } finally { if (owed.get(id) === o) { owed.delete(id); again(); } }
}
const state = (id, f) => { const s = structuredClone(foeOf(id).f.state || {}); f(s); return patch(id, { state: s }); };
export const spend = (id, w, n) => (foeOf(id) ? state(id, s => { s.shot = { ...s.shot, [w]: Math.min(99, (s.shot?.[w] || 0) + n) }; }) : null);
export const useUp = (id, k, n = 1) => state(id, s => { s.used = { ...s.used, [k]: Math.max(0, (s.used?.[k] || 0) + n) }; });
export const condsOf = id => foeOf(id)?.f.state?.conds || [];
// Every way this enemy can attack, for the dice card.
export const attacks = (id, dmg) => { const q = foeOf(id); return foeStats(R, q.f).w.flatMap((w, i) => (w.rounds ? (dmg ? w.rounds.filter(r => /\d/.test(r.Damage)).map(r => ({ t: `${w.name}, ${r.Round.toLowerCase()}`, ...dice(r.Damage), blast: r.Round, w: w.name, cost: 1, at: `${i}|${r.Round}`, left: w.left })) : []) : w.modes.map((m, j) => ({ ...m, at: `${i}|${j}`, left: w.max ? w.left : 1 })))); };
const dice = t => ({ dice: [t.match(/\d+/g).map(Number)], mod: 0 });

/* The block itself */
const pips = (id, k, left, max) => `<span class="rings" role="group" aria-label="${esc(k)}, ${left} of ${max} left">${[...Array(max).keys()].map(i => `<button type="button" class="ring${i >= left ? ' x' : ''}" id="fu-${id}${k.replace(/\W/g, '')}${i}" data-a="fbUse" data-x="${esc(`${id}|${k}|${i >= left ? -1 : 1}`)}" aria-label="${esc(k)}: ${i >= left ? 'take back' : 'use'} one">${i >= left ? '✕' : ''}</button>`).join('')}</span>`;
const calls = () => table()?.mission?.threat ?? 1; // Close Calls: 1 at Medium, 2 at High, 3 at Extreme
function ability(a, id, s, live) {
  const k = a.n, max = a.calls ? calls() : a.uses?.[0] || 0, left = Math.max(0, max - (s.st.used?.[k] || 0)), gun = a.ammo && s.w[0], open = U.ask?.id === id && U.ask.k === k, roll = (x, t, off) => b('rl', x, t, 'rb2', `${off ? 'disabled' : ''} title="Click to roll. Right-click for advantage and more"`);
  const bt = !live ? '' : [a.atk ? roll(`fx:${id}|${k}`, `Attack ${sign(live.f.atk)}`, max && !left) : '', a.ask ? b('fbAsk', `${id}|${k}`, `Call for ${a.ask.map(w => w.split(':')[1]).join(' or ')}${/^save/.test(a.ask[0]) ? ' save' : ''}, DC ${a.dc}`, open ? 'on' : '', `aria-expanded="${open}"`) : '', a.dice ? roll(`fr:${id}|${a.dice}|${k}`, `Roll ${a.dice}`) : '', gun ? b('fbShot', `${id}|${gun.name}|${a.ammo}`, `Use ${a.ammo} shots`, '', gun.left < a.ammo ? 'disabled' : '') : ''].filter(Boolean).join('');
  return `<div class="ab1"><p><b>${esc(k)}${/[.!?]$/.test(k) ? '' : '.'}</b> ${a.t}${a.calls && !max ? ' <i>None at Low threat.</i>' : ''}</p>${live && (bt || max) ? `<div class="row">${max ? `${pips(id, k, left, max)}<small>${a.uses?.[1] === 'cartridge' ? 'loaded' : a.calls ? 'left' : `a ${a.uses[1]}`}</small>` : ''}${bt}</div>` : ''}${live && open ? asking(a) : ''}</div>`;
}
const asking = a => { const l = table()?.party || []; return `<div class="askb">${a.ask.length > 1 ? `<div class="chips">${a.ask.map(w => b('fbWhat', w, w.split(':')[1], U.ask.what === w ? 'on' : '', `aria-pressed="${U.ask.what === w}"`)).join('')}</div>` : ''}${l.length ? `<small>Who rolls?</small><div class="chips">${l.map(p => b('fbWho', p.id, esc(p.codename), U.ask.who.includes(p.id) ? 'on' : '', `aria-pressed="${U.ask.who.includes(p.id)}"`)).join('')}</div><div class="row">${b('fbCall', 1, 'Call for it', 'go', U.ask.who.length ? '' : 'disabled')}<small>They see the roll, not the DC.</small></div>` : '<small>No agents in this campaign yet.</small>'}</div>`; };
const sec = (t, l) => (l ? `<h3>${t}</h3>${l}` : '');
function weapon(w, i, id, live) {
  const ammo = w.max ? (live ? `<span class="${w.left ? '' : 'bad'}">${w.left} of ${w.max} ${w.rounds ? w.unit : `shots`} left</span>` : `${w.max} ${w.rounds ? w.unit : `attacks per ${w.unit}`}`) : '', off = w.max && !w.left;
  const bt = !live ? '' : w.rounds ? w.rounds.map(r => (/\d/.test(r.Damage) ? b('rl', `fd:${id}|${i}|${r.Round}`, `${r.Round} ${r.Damage}`, '', off ? 'disabled' : '') : b('fbShot', `${id}|${w.name}|1|${r.Round}`, r.Round, '', off ? 'disabled' : ''))).join('') : w.modes.map((m, j) => b('rl', `fa:${id}|${i}|${j}`, `${w.modes.length > 1 ? m.short : 'Attack'} ${sign(live.f.atk)}`, '', `${off || (j && w.left < m.cost) ? 'disabled' : ''} title="${m.cost > 1 ? `Counts as ${m.cost} shots. ` : ''}${m.best ? 'Rolls damage twice and keeps the higher. ' : m.adv ? 'Disadvantage, one more damage die. ' : ''}Right-click for advantage and more"`)).join('') + b('rl', `fd:${id}|${i}|0`, 'Damage', 'txt');
  return `<div class="wp1"><div class="row"><b>${esc(w.name)}</b><span class="dc1">${w.rounds ? '' : w.dice}</span><small class="sp">${[w.range && `${w.range} yd`, ammo].filter(Boolean).join(', ') || 'Melee'}</small></div>${live ? `<div class="row">${bt}${w.max && w.left < w.max ? b('fbLoad', `${id}|${w.name}`, 'Reload') : ''}</div>` : ''}</div>`;
}
// live: the enemy it belongs to. Without one it's a page from the book, with nothing to press.
function body(f, live, tracker) {
  const s = foeStats(R, f), id = live?.id || 'new', st = s.st, rb = (x, v, t) => `<div>${live ? `<button type="button" class="nm1" id="fs-${id}${t}" data-a="rl" data-x="fs:${id}|${x}" title="Click to roll. Right-click for advantage and more" aria-label="Roll ${t}"><b>${sign(v)}</b></button>` : `<b>${sign(v)}</b>`}<small>${t}</small></div>`, conds = st.conds || [], bleed = live ? live.wounds.reduce((a, w) => a + w.b, 0) : 0, rogue = f.block === 'Rogue Agent', more = U.open[id];
  const about = s.B ? `<p class="abt">${s.B.about}</p>` : ''; return `${live ? '' : about}
  <div class="v4 num4"><div class="${live && !live.hp ? 'low' : ''}"><b>${live ? `${live.hp}<small> / ${live.max}</small>` : f.hp}</b><small>HP</small></div><div><b>${f.ac}</b><small>AC</small></div><div><b>${sign(f.atk)}</b><small>Attack</small></div>${rb('per', s.per, 'Perception')}</div>
  ${live && !tracker ? `<div class="row hit1"><input id="fh-${id}" type="number" inputmode="numeric" min="0" max="999" placeholder="Damage" aria-label="Damage to ${esc(live.name)}">${live.fight ? `<select id="fb-${id}" aria-label="Bleeding">${opts([[0, 'No bleeding'], [4, '1d4 bleed'], [6, '1d6 bleed']], 0)}</select>` : ''}${b('fbHurt', id, 'Take damage')}${live.hp < live.max ? b('fbHeal', id, 'Full HP', 'txt') : ''}</div>${bleed ? `<div class="row"><b class="bad">Bleeds ${bleed} a round</b>${b('fbStop', id, 'Stop it', 'txt')}</div>` : ''}` : ''}
  <div class="v6">${AB.map(a => rb(a, s.saves[a], a)).join('')}</div>
  ${s.marksman ? '<p class="gr1"><b class="tag">Marksman</b> A 6 on impact with a firearm is a headshot: triple the dice.</p>' : '<p class="gr1"><small>Not a marksman: a 6 on impact with a firearm is only a vital hit, double the dice and a 1d6 bleed. Melee 6s are still decisive blows.</small></p>'}
  ${live ? `<div class="cnds1">${conds.map(c => `<div class="cnd"><p><b>${c}.</b> ${R.cond[c]}</p>${b('fbCond', `${id}|${c}`, 'Clear')}</div>`).join('')}<select id="fc-${id}" data-fb="cond|${id}" aria-label="Add a condition">${opts([['', 'Add a condition…'], ...Object.keys(R.cond).filter(c => !conds.includes(c) && !/^(Bleeding|Downed|Exhausted)$/.test(c)).map(c => [c, c])], '')}</select></div>` : ''}
  ${s.B?.gear || st.armor || s.v.includes('Lookout') ? `<p class="gr1"><b>Gear:</b> ${[s.B.gear.replace(/\.$/, ''), st.armor && `${st.armor} (variant)`, s.v.includes('Lookout') && 'radio'].filter(Boolean).join(', ')}.</p>` : ''}
  ${rogue && live ? training(st, id) : ''}
  ${sec('Attacks', s.w.map((w, i) => weapon(w, i, id, live)).join('') || (rogue ? `<p>${live ? 'Choose their weapons above.' : 'No weapons chosen yet.'}</p>` : live ? `<div class="row">${b('rl', 'fa:' + id, `Attack ${sign(f.atk)}`)}${b('rl', 'fd:' + id, 'Damage', 'txt')}</div>` : ''))}
  ${sec('Traits', s.traits.map(a => ability(a, id, s, live)).join(''))}${sec('Actions', s.acts.map(a => ability(a, id, s, live)).join(''))}${sec('Reactions', s.reacts.map(a => ability(a, id, s, live)).join(''))}
  ${s.B ? `<h3>Alert</h3><p>${s.B.alert}</p>` : ''}<h3>Breaking</h3><p>${s.breaks}.</p>${live && s.brk ? `<div class="row">${b('rl', `fs:${id}|break`, `Roll their WIS save ${sign(s.saves.WIS)}`)}</div>` : ''}${s.quiet === 'Works normally' || !s.B ? '' : `<p><b>Silent Takedown:</b> ${s.quiet[0].toLowerCase() + s.quiet.slice(1)}.</p>`}${s.B?.note ? `<p><i>${s.B.note}</i></p>` : ''}${live && !tracker ? about : ''}
  ${live && !tracker ? `${b('fbMore', id, more ? 'Hide the numbers' : 'Change the numbers', 'txt', `aria-expanded="${!!more}"`)}${more ? `<div class="row nums">${[['hp', 'HP', live.hp, 0, 999], ['ac', 'AC', f.ac, 0, 40], ['atk', 'Attack', f.atk, -10, 30]].map(([k, t, v, lo, hi]) => `<label>${t} <input id="fn-${k}${id}" data-fb="${k}|${id}" type="number" inputmode="numeric" min="${lo}" max="${hi}" value="${v}"></label>`).join('')}</div><input id="fn-note${id}" data-fb="note|${id}" maxlength="300" value="${esc(live.note)}" placeholder="Note to yourself" aria-label="Note about ${esc(live.name)}">` : ''}` : ''}`;
}
// A rogue agent has one skillset's features up to CL3, one specialization, and weapons like an agent's.
export function training(st, id, at = 'fb') {
  const C = R.cls[st.sk], sel = (k, l, v, t) => `<label><span>${t}</span><select id="fr-${k}${id}" data-${at}="${k}|${id}">${opts(l, v)}</select></label>`, f = C ? [...C.core.filter(([l]) => l <= 3).map(q => q[1]), ...(C.specs.includes(st.spec) ? [st.spec] : [])] : [];
  return `<h3>Training</h3><div class="trn">${sel('sk', [['', 'Choose a skillset…'], ...SKILLSETS.map(n => [n, n])], st.sk || '', 'Skillset')}${C ? sel('spec', [['', 'Choose one…'], ...C.specs.map(n => [n, n])], st.spec || '', 'Specialization') : ''}${[0, 1, 2].map(i => sel('arm' + i, [['', i ? 'None' : 'Choose a weapon…'], ...Object.keys(R.weapon).map(n => [n, n])], st.arms?.[i] || '', i ? `Weapon ${i + 1}` : 'Weapon')).join('')}</div>${f.map(n => `<div class="ab1"><p><b>${n}.</b> ${C.f[n]}</p></div>`).join('')}`;
}
export const page = f => body(f); // the block on its own, with nothing to press
export const inTracker = id => { const q = foeOf(id); return q ? `<div class="blk">${body(q.f, q, true)}</div>` : ''; };
const kind = (f, s, n) => [s.v.join(', '), f.block === n ? '' : f.block || 'No stat block', s.tier, s.marksman && 'Marksman'].filter(Boolean).join(' · ');

/* Beside the map */
export const shown = t => { const id = idOf(t); return !!id && (wide() ? U.off !== t.id : U.on === t.id); };
export const blockButton = t => (idOf(t) ? (shown(t) ? '' : b('fbShow', t.id, 'Stat block')) : t && !t.character_id && !t.combatant_id ? b('fbGive', t.id, 'Give it a stat block') : '');
export function paintFoe(on) {
  const e = $('#foe'); if (!e) return false; const M = spy(), t = M.tokens?.find(t => t.id === M.sel), placing = U.list && M.place && !wide(), view = !on || placing ? '' : U.list ? 'list' : M.tool === 'play' && shown(t) ? 'one' : '';
  e.hidden = !view; if (!view) { e.was = ''; return false; } if (e.at !== (e.at = view + (view === 'one' ? idOf(t) : U.pick))) { e.was = ''; e.scroll = true; }
  fill(e, view === 'list' ? catalogue(M) : one(t)); if (e.scroll) { e.scroll = false; const q = e.querySelector('.bd'); if (q) q.scrollTop = 0; } return true;
}
function one(t) {
  const q = foeOf(idOf(t)), s = foeStats(R, q.f);
  return `<div class="hd2"><div class="row"><b class="who2">${esc(q.name)}</b>${q.hp ? '' : '<small class="bad">Down</small>'}${b('fbShut', t.id, 'Close', 'txt sp')}</div><small>${esc(kind(q.f, s, q.name))}${q.hidden ? ' · hidden from players' : ''}</small></div><div class="bd blk">${body(q.f, q)}</div>`;
}
function catalogue(M) {
  const n = U.pick, B = R.foe[n]; if (!B) { for (const k in tiers) tiers[k] = []; for (const [k, o] of Object.entries(R.foe)) tiers[o.tier].push([k, o]);
    return `<div class="hd2"><div class="row"><b class="who2">${U.give ? 'Choose a stat block' : 'Enemies'}</b>${b('fbShut', 'list', 'Close', 'txt sp')}</div></div><div class="bd blk">${Object.entries(tiers).map(([t, l]) => `<h3>${t}</h3>${l.map(([k, o]) => b('fbPick', k, `<b>${k}</b><small>HP ${o.hp}, AC ${o.ac}, attack ${sign(o.atk)}, Perception ${o.per}${o.marksman ? ', Marksman' : ''}</small>`, 'pk1')).join('')}`).join('')}</div>`; }
  const f = buildFoe(R, n, { v: U.v, armor: U.armor }), s = foeStats(R, f), can = VARIANTS.filter(v => !(v === 'Bulky' && n === 'Bulky Thug')), give = U.give && M.tokens.find(t => t.id === U.give);
  return `<div class="hd2"><div class="row">${b('fbPick', '', '‹ All enemies', 'txt')}${b('fbShut', 'list', 'Close', 'txt sp')}</div><b class="who2">${esc(n)}</b><small>${esc(kind(f, s, n))}</small>
  ${M.place ? `<div class="plc"><b>Tap where ${esc(nextName(M.place.block))} goes</b>${b('mNo', 1, 'Done', 'go')}</div>` : `<small>Variants, up to two</small><div class="chips">${can.map(v => b('fbVar', v, v, U.v.includes(v) ? 'on' : '', `aria-pressed="${U.v.includes(v)}" ${U.v.length > 1 && !U.v.includes(v) ? 'disabled' : ''} title="${esc(R.fvar[v].t.replace(/<[^>]*>/g, ''))}"`)).join('')}</div>${U.v.includes('Armored') ? `<label class="lb1">Armor <select id="fa-armor" data-fb="armor|">${opts(Object.keys(R.armor).filter(a => a !== 'Riot shield').map(a => [a, a]), U.armor)}</select></label>` : ''}
  ${give ? b('fbGiven', 1, `Give it to ${esc(give.name)}`, 'go') : `<label class="lb1">Name players see <input id="fa-name" maxlength="50" value="${esc(U.name || n)}"></label><div class="row"><label class="chk"><input type="checkbox" id="fa-hide" ${U.hide ? 'checked' : ''}>Place hidden</label>${b('fbPlace', 1, 'Place on the map', 'go sp')}</div>`}`}</div><div class="bd blk">${body(f)}</div>`;
}
export const doneplacing = () => { if (!wide()) U.list = false; };
export const closeList = () => quit();
const quit = () => { U.list = false; U.pick = ''; U.v = []; U.name = ''; U.hide = false; U.give = null; for (const k of ['fa-name', 'fa-hide']) kept.delete(k); };

export const foeActions = {
  fbList: () => { const M = spy(); quit(); U.list = true; M.sel = M.plan = M.place = M.blast = null; bars(); redraw(); $('#foe button')?.focus({ preventScroll: true }); },
  fbPick: x => { const M = spy(), g = U.give; quit(); U.give = g; U.list = true; U.pick = x; M.place = null; bars(); redraw(); }, fbVar: x => { U.v = U.v.includes(x) ? U.v.filter(v => v !== x) : [...U.v, x].slice(0, 2); bars(); },
  fbPlace: () => { U.name = $('#fa-name').value.trim() || U.pick; U.hide = $('#fa-hide').checked; spy().place = { block: U.name, used: new Set(), hidden: U.hide, foe: buildFoe(R, U.pick, { v: U.v, armor: U.armor }) }; bars(); redraw(); },
  fbGive: x => { quit(); U.give = x; U.list = true; bars(); }, fbGiven: () => { const id = U.give, foe = buildFoe(R, U.pick, { v: U.v, armor: U.armor }); quit(); U.off = null; U.on = id; return act(() => ask(db.from('tokens').update({ foe }).eq('id', id))); },
  fbShow: x => { U.off = null; U.on = x; bars(); }, fbShut: x => { if (x === 'list') { quit(); spy().place = null; } else { U.off = x; U.on = null; } bars(); redraw(); },
  fbUse: x => { const [id, k, n] = x.split('|'); return useUp(id, k, +n); }, fbLoad: x => { const [id, w] = x.split('|'); return state(id, s => { delete s.shot?.[w]; }); },
  fbShot: async x => { const [id, w, n, r] = x.split('|'); await spend(id, w, +n); if (r) toast(`${r}. ${R.round[r]['On a failed save']}`); },
  fbAsk: x => { const [id, k] = x.split('|'), s = foeStats(R, foeOf(id).f), a = [...s.traits, ...s.acts, ...s.reacts].find(a => a.n === k), l = table()?.party || []; U.ask = U.ask?.id === id && U.ask.k === k ? null : { id, k, what: a.ask[0], dc: a.dc, who: l.length === 1 ? [l[0].id] : [] }; again(); },
  fbWhat: x => { U.ask.what = x; again(); }, fbWho: x => { U.ask.who = U.ask.who.includes(x) ? U.ask.who.filter(w => w !== x) : [...U.ask.who, x]; again(); },
  fbCall: async () => { const { what, dc, who } = U.ask, [k, n] = what.split(':'); await act(() => rpc('call_check', { cid: S.cid || S.id, agents: who, what, label: k === 'save' ? n + ' save' : n, dc, show_dc: false, adv: 0 })); U.ask = null; again(); toast('The call is out'); },
  fbHurt: async id => { const q = foeOf(id), n = Math.round(+$('#fh-' + id).value), d = +($('#fb-' + id)?.value || 0); if (!(n >= 0) || (!n && !d)) throw new Error('Enter the damage'); for (const k of ['fh-', 'fb-']) kept.delete(k + id); $('#foe').was = ''; if (!q.fight) return patch(id, { hp: Math.max(0, q.hp - n) }); const bl = await act(() => rpc('hit_foe', { foe: id, dmg: n, bleed_die: d })); if (bl) toast(`The wound bleeds ${bl} a round`); },
  fbHeal: id => patch(id, { hp: foeOf(id).max }), fbStop: id => patch(id, { wounds: [] }), fbMore: id => { U.open[id] = !U.open[id]; again(); },
  fbCond: x => { const [id, c] = x.split('|'); return state(id, s => { s.conds = (s.conds || []).filter(q => q !== c); }); },
};
document.addEventListener('change', e => {
  const t = e.target, q = t.dataset?.fb; if (!q) return; const [k, id] = q.split('|'), v = t.value; kept.delete(t.id); if (k === 'armor') { U.armor = v; return bars(); }
  const job = k === 'cond' ? v && state(id, s => { s.conds = [...new Set([...(s.conds || []), v])]; }) : k === 'sk' ? state(id, s => { s.sk = v; s.spec = ''; }) : k === 'spec' ? state(id, s => { s.spec = v; }) : /^arm/.test(k) ? state(id, s => { const l = s.arms || []; l[+k[3]] = v; s.arms = [0, 1, 2].map(i => l[i] || ''); })
    : patch(id, { [k]: k === 'note' ? v : Math.min(+t.max, Math.max(+t.min, Math.round(+v) || 0)) }); Promise.resolve(job).catch(x => toast(x.message));
});
