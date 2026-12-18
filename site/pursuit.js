// The chase tracker. chase.js has the rules, and this draws them and asks for the rolls.
import { $, esc, b, opts, ask, db, toast, S, R, die, me, confirmBox } from './app.js';
import { state, act, rpc, kept, viewer, P, repaint, rollFor } from './live.js';
import { clean, derive, SKILL, sign } from './rules.js';
import { GAPS, MOVES, choices, parts, edge, canPush, carStats, stamina, damaged, beat, ready, chasers, still } from './chase.js';
const U = { open: {}, push: {}, who: '', side: 'quarry', kind: '' }, TIER = { Mook: 2, Professional: 4, Elite: 6, Named: 7 }, val = id => $('#' + id)?.value.trim() ?? '';
const ENDS = { caught: 'Caught', held: 'Held', fight: 'Turned to fight', lost: 'Lost them', away: 'Got away', spent: 'Spent', wrecked: 'Wrecked' }, label = (c, m) => MOVES[c.kind][m]?.[0] || m;
const track = g => `<div class="gapt" role="img" aria-label="Gap ${g}: ${GAPS[g]}">${GAPS.map((n, i) => `<i class="${i === g ? 'x' : ''}${i === 0 || i === 6 ? ' e' : ''}"></i>`).join('')}</div>`;
const health = (c, r) => (r.stam === undefined ? r.car ? `<small>${esc(r.car)}</small>` : '' : `<small>${c.kind === 'foot' ? `Stamina ${r.stam}${r.fails === 1 ? ', Winded' : ''}${r.bleeding ? ', bleeding' : ''}${r.hobbled ? ', Hobbled' : ''}` : `${esc(r.car || 'No vehicle')}${r.car ? `, Durability ${r.dur} of ${r.stats.max}${damaged(r) ? ', damaged' : ''}` : ''}`}</small>`);

export function view(t, sm) {
  const c = t.chase; if (!c) return ''; const wait = ready(c), mine = r => r.character_id && t.party.find(p => p.id === r.character_id)?.owner_id === viewer();
  const line = r => { const q = r.side === 'quarry', may = (sm || mine(r)) && !c.hidden, l = may ? choices(c, r) : [], boss = q ? null : c.runners.find(x => x.id === r.after);
    return `<div class="rn${q ? ' q' : ''}${r.out ? ' out' : ''}"><div class="row"><b class="nme">${esc(r.name)}</b>${r.out ? `<small class="tag">${ENDS[r.out]}</small>` : c.hidden ? '' : r.moved ? `<small class="tag">${r.man ? `${label(c, r.man)}${r.total == null ? '' : ` ${r.total}`}` : 'Has moved'}</small>` : wait.includes(r) ? `<small>${!q && !boss.moved ? `Waits for ${esc(boss.name)}` : 'To move'}</small>` : ''}<span class="sp">${health(c, r)}</span></div>
    ${q ? '' : `${track(r.gap)}<small>${GAPS[r.gap]}${r.out ? '' : `, Gap ${r.gap}`}</small>`}${l.length ? `<div class="row mv">${l.map(m => b('cxGo', `${r.id}|${m}`, label(c, m), m === 'open' ? 'go' : '', `title="${esc(MOVES[c.kind][m][1] || '')}"`)).join('')}${c.beat > 0 && l.some(m => canPush(c, r, m)) ? `<label class="chk"><input type="checkbox" id="cp-${r.id}" ${U.push[r.id] ? 'checked' : ''}>${c.kind === 'foot' ? 'Burst: 1 more Stamina for advantage' : 'Redline: 1d6 Durability for advantage'}</label>` : ''}</div>` : ''}
    ${sm ? `<div class="row">${r.out === 'caught' ? b('cxOut', `${r.id}|`, 'Broke free, Gap 1') + b('cxOut', `${r.id}|held`, 'Held') + b('cxOut', `${r.id}|fight`, 'Turns and fights') : ''}${b('cxMore', r.id, U.open[r.id] ? 'Less' : 'Manage', 'txt')}</div>${U.open[r.id] ? tools(c, r) : ''}` : ''}</div>`; };
  const body = c.runners.filter(r => r.side === 'quarry').map(q => line(q) + c.runners.filter(r => r.after === q.id).map(line).join('')).join(''), n = wait.length;
  return `<div class="chs"><div class="lbl">${c.hidden ? 'Setting up a chase' : `Chase ${c.kind === 'foot' ? 'on foot' : 'in vehicles'}, ${c.beat ? `beat ${c.beat}` : 'the opening'}`}</div>${c.note ? `<div class="warn"><p><b>Complication.</b> ${esc(c.note)}</p></div>` : ''}${body || '<small>Add who\'s running first, then who\'s after them.</small>'}
  ${sm ? `<div class="row act">${c.hidden ? (c.runners.some(r => r.side === 'pursuer') ? b('cxShow', 1, 'Show players and start', 'go') : '') : b('cxBeat', c.beat, c.beat ? `End beat ${c.beat}` : 'Settle the opening', n ? '' : 'go') + (wait.some(r => !r.character_id) ? b('cxAuto', 1, 'Move the enemies for me') : '') + (c.beat ? b('cxComp', 1, 'Complication') : '')}${b('cxEnd', 1, c.hidden ? 'Cancel it' : 'End the chase', 'txt sp')}</div>${!c.hidden && n ? `<small>${n === 1 ? `${esc(wait[0].name)} hasn't moved` : `${n} haven't moved`}. Anyone who doesn't move counts as stopping.</small>` : ''}${adder(t, c)}` : ''}</div>`;
}
function tools(c, r) {
  const s = (k, t, v) => `<div class="stp"><span>${t}</span>${b('cxStep', `${r.id}|${k}|-1`, '−', '', `aria-label="${t} for ${esc(r.name)}, one less"`)}<b>${v}</b>${b('cxStep', `${r.id}|${k}|1`, '+', '', `aria-label="${t} for ${esc(r.name)}, one more"`)}</div>`, foot = c.kind === 'foot';
  return `<div class="more">${r.side === 'pursuer' ? s('gap', 'Gap', r.gap) : ''}${foot ? s('stam', 'Stamina', r.stam) : r.car ? s('dur', 'Durability', r.dur) : ''}<label class="mini2">This beat <select id="cxe-${r.id}" data-cx="${r.id}|edge">${opts([[0, 'Normal'], [1, 'Advantage'], [-1, 'Disadvantage']], r.edge)}</select></label>
  ${foot ? `<div class="row">${['bleeding', 'hobbled'].map(k => `<label class="chk"><input type="checkbox" id="cx${k[0]}-${r.id}" data-cx="${r.id}|${k}" ${r[k] ? 'checked' : ''}>${k === 'bleeding' ? 'Bleeding' : 'Hobbled'}</label>`).join('')}</div>` : r.car ? `<div class="row"><input id="cxd-${r.id}" type="number" min="0" max="999" placeholder="Damage" aria-label="Damage to ${esc(r.name)}'s vehicle">${b('cxHit', r.id, 'Shot hits the car')}<small>AC ${r.stats.ac}, Armor ${r.stats.armor}</small></div>` : ''}
  <div class="row">${r.man ? b('cxUndo', r.id, 'Take back their move') : ''}${r.out && r.out !== 'caught' ? b('cxOut', `${r.id}|`, 'Back in the chase') : ''}${b('cxGone', r.id, 'Remove', 'txt')}</div></div>`;
}
function adder(t, c) {
  const qs = c.runners.filter(r => r.side === 'quarry'), side = qs.length ? U.side : 'quarry', B = R.foe[U.who.slice(2)], on = new Set(c.runners.map(r => r.character_id)), ag = t.party.filter(p => !on.has(p.id)), npc = U.who[0] !== 'a';
  if (!c.hidden && !U.open.add) return `<div class="row">${b('cxMore', 'add', 'Someone joins the chase', 'txt')}</div>`; const g = (l, a) => (a.length ? `<optgroup label="${l}">${opts(a, U.who)}</optgroup>` : '');
  return `<form data-f="runner" class="add"><label class="f"><span>Who</span><select id="cx-who"><option value="">Someone else</option>${g('Agents', ag.map(p => ['a:' + p.id, p.codename]))}${g('Enemies', Object.entries(R.foe).map(([n, o]) => ['b:' + n, `${n}, ${o.tier}`]))}</select></label><label class="f"><span>Side</span><select id="cx-side">${opts([['quarry', 'Running away'], ...(qs.length ? [['pursuer', 'Chasing']] : [])], side)}</select></label>
  ${npc ? `<label class="f"><span>Name</span><input id="cx-name" maxlength="50" required value="${esc(U.who.slice(2))}"></label><label class="f"><span>Chase bonus</span><input id="cx-all" type="number" min="-5" max="20" required value="${B ? TIER[B.tier] : 2}"></label>` : ''}
  ${side === 'pursuer' ? `<label class="f"><span>After</span><select id="cx-after">${opts(qs.map(q => [q.id, q.name]), '')}</select></label><label class="f"><span>Starting Gap</span><select id="cx-gap">${opts([[2, '2, right behind'], [3, '3, a head start'], [4, '4'], [5, '5']], c.hidden ? 3 : 4)}</select></label>` : ''}
  ${c.kind === 'wheels' ? `<label class="f"><span>Vehicle</span><select id="cx-car">${opts(Object.keys(R.vehicle).map(n => [n, n]), npc ? 'Executive sedan' : 'Economy car')}</select></label>` : ''}<div class="row w"><button class="sp">Add</button></div></form>`;
}
export const desk = t => `<h2 class="sec">Chase</h2>${t.chase ? view(t, true) : `<div class="row act">${b('cxNew', 'foot', 'Chase on foot')}${b('cxNew', 'wheels', 'Chase in vehicles')}</div>`}`;
export const news = t => { const c = t.chase, r = c && !t.sm && !c.hidden && c.runners.find(r => r.character_id && t.party.find(p => p.id === r.character_id)?.owner_id === viewer() && choices(c, r).length); return r ? `Chase: ${r.name} moves` : ''; };

/* Doing things */
const ch = () => state().chase, get = id => ch().runners.find(r => r.id === id), set = (id, v) => act(() => ask(db.from('runners').update(v).eq('id', id))), tidy = () => { for (const k of [...kept.keys()]) if (k.startsWith('cx')) kept.delete(k); if ($('#desk')) $('#desk').was = ''; };
function go(x) {
  const [id, m] = x.split('|'), c = ch(), r = get(id), sm = state().sm; if (!r) return; if (still(m)) return act(() => rpc('chase_move', { rid: id, how: m, pushing: false, rolled: null }));
  const push = !!U.push[id] && canPush(c, r, m), e = edge(c, r, m, push), p = parts(c, r, m); if (r.stats.exh) p.push([`Exhausted level ${r.stats.exh}`, -2 * r.stats.exh]); const up = e.why.filter(w => w[1] > 0).map(w => w[0]), down = e.why.filter(w => w[1] < 0).map(w => w[0]);
  return rollFor({ label: sm ? `${r.name}, ${label(c, m)}` : label(c, m), name: sm ? '' : r.name, parts: p, adv: e.adv, who: sm ? {} : { agent: r.character_id }, hide: sm && !r.character_id && P.hid, hint: [up.length && `Advantage from ${up.join(', ')}`, down.length && `Disadvantage from ${down.join(', ')}`].filter(Boolean).join('. '), after: async rolled => { await rpc('chase_move', { rid: id, how: m, pushing: push, rolled }); U.push[id] = false; } });
}
// Picks each enemy's best move and rolls it in private, quarries first.
async function auto() {
  await act(async () => {}); for (let i = 0; i < 30; i++) {
    const c = ch(); if (!c) return; const r = ready(c).find(r => !r.character_id && choices(c, r).length); if (!r) { const w = ready(c).find(r => r.character_id && r.side === 'quarry'); if (w && ready(c).some(r => !r.character_id)) toast(`${w.name} has to move first`); return; } const sum = m => parts(c, r, m).reduce((a, p) => a + p[1], 0) + edge(c, r, m).adv * 4, l = choices(c, r).filter(m => !still(m) && m !== 'ram'), m = l.includes('break') ? 'break' : l.includes('lose') ? 'lose' : l.sort((a, b) => sum(b) - sum(a))[0], p = parts(c, r, m), e = edge(c, r, m);
    await act(async () => { const rolled = await rpc('roll', { cid: S.cid || S.id, r: { kind: 'check', label: `${r.name}, ${label(c, m)}`, mod: p.reduce((a, q) => a + q[1], 0), parts: p.map(([n, v]) => `${n} ${sign(v)}`).join(', '), adv: e.adv, secret: true } }); await rpc('chase_move', { rid: r.id, how: m, pushing: false, rolled }); });
  }
}
async function add() {
  const c = ch(), w = U.who, side = val('cx-side'), car = c.kind === 'wheels' ? val('cx-car') : '', v = { campaign_id: S.cid || S.id, side, after: side === 'pursuer' ? val('cx-after') : null, gap: side === 'pursuer' ? +val('cx-gap') : 3 }; let s;
  if (w[0] === 'a') {
    const q = await ask(db.from('characters').select('codename, data').eq('id', w.slice(2)).maybeSingle()); if (!q) throw new Error('That agent isn\'t here any more'); const d = clean(q.data, R), x = derive(d, R), k = n => x.skill(n);
    s = { sk: Object.fromEntries(['Athletics', 'Acrobatics', 'Stealth', 'Deception', 'Perception', 'Survival', 'Endurance', 'Driving'].filter(n => n in SKILL).map(n => [n, k(n)])), dex: x.m[1], con: x.m[2], speed: x.speed, heavy: R.armor[d.armor]?.Class === 'Heavy', exh: d.state.exh || 0 }; Object.assign(v, { character_id: w.slice(2), name: q.codename, bleeding: x.bleed > 0, hobbled: [...x.conds].includes('Hobbled') });
  } else { const B = R.foe[w.slice(2)], all = Math.round(+val('cx-all')) || 0; let nm = val('cx-name'), i = 1; const base = nm; while (c.runners.some(r => r.name === nm)) nm = `${base} ${++i}`; s = { all, per: B ? +B.per || 0 : all, dex: B?.dex || 0, con: +(B?.saves.match(/CON \+?(-?\d+)/)?.[1] || 0), speed: 20 }; v.name = nm; }
  if (car) { Object.assign(s, carStats(car, R.vehicle[car])); v.dur = s.max; } v.stam = Math.max(1, stamina(s.con) - (s.heavy ? 1 : 0)); v.stats = s;
  await act(() => ask(db.from('runners').insert(v))); if (side === 'quarry') U.side = 'pursuer'; U.who = ''; if (!c.hidden) U.open.add = false; tidy(); repaint();
}
export const actions = {
  cxNew: async kind => { U.side = 'quarry'; U.who = ''; U.open = {}; await act(() => ask(db.from('chases').insert({ campaign_id: S.cid || S.id, kind }))); }, cxShow: () => act(() => ask(db.from('chases').update({ hidden: false }).eq('campaign_id', S.cid || S.id))), cxGo: go, cxAuto: auto, f_runner: add,
  cxEnd: async () => { if (ch().hidden || await confirmBox('End this chase?', 'End the chase')) { await act(() => ask(db.from('chases').delete().eq('campaign_id', S.cid || S.id))); tidy(); } },
  cxBeat: async x => { const c = ch(); if (c.beat !== +x) return; const r = beat(c, die); await act(() => rpc('chase_beat', { cid: S.cid || S.id, at_beat: c.beat, rows: r.rows, lines: r.lines })); },
  cxComp: async () => { const n = die(6), note = R.comp[ch().kind][n - 1].replace(/<[^>]+>/g, ''); await act(() => ask(db.from('chases').update({ note }).eq('campaign_id', S.cid || S.id))); toast(`Rolled a ${n}. It hits whoever is in front`); },
  cxMore: x => { U.open[x] = !U.open[x]; repaint(); }, cxStep: x => { const [id, k, n] = x.split('|'); return set(id, { [k]: Math.min(k === 'gap' ? 6 : 99, Math.max(0, get(id)[k] + +n)) }); }, cxUndo: id => set(id, { man: null, push: false, total: null, roll_id: null }), cxGone: id => act(() => ask(db.from('runners').delete().eq('id', id))),
  cxOut: async x => { const [id, out] = x.split('|'), r = get(id); if (!out && r.out === 'caught') for (const p of chasers(ch(), r).filter(p => p.gap === 0)) await ask(db.from('runners').update({ gap: 1 }).eq('id', p.id)); await set(id, { out, ...(!out && r.side === 'pursuer' && r.gap === 6 ? { gap: 5 } : {}) }); },
  cxHit: async id => { const r = get(id), n = Math.round(+val('cxd-' + id)), a = r.stats.armor; if (!(n > 0)) return toast('Enter the damage'); if (a >= 5) toast(`Armor ${a} stops small arms. Use − for anything heavier`); else { await set(id, { dur: Math.max(0, r.dur - Math.max(0, n - a)) }); toast(`${Math.max(0, n - a)} gets through`); } tidy(); repaint(); },
};
document.addEventListener('change', e => {
  const t = e.target; if (S.as) return; if (t.id?.startsWith('cp-')) { U.push[t.id.slice(3)] = t.checked; kept.delete(t.id); return; }
  if (t.id === 'cx-who') { U.who = t.value; for (const k of ['cx-name', 'cx-all', 'cx-who', 'cx-car']) kept.delete(k); repaint(); } if (t.id === 'cx-side') { U.side = t.value; kept.delete(t.id); repaint(); }
  if (t.dataset.cx) { const [id, k] = t.dataset.cx.split('|'); kept.delete(t.id); set(id, { [k]: k === 'edge' ? +t.value : t.checked }).catch(e => toast(e.message)); }
});
