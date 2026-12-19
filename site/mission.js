// The mission board and the alarm. The Spy Master runs both from the desk. Players get the board, and only the alarm level they've been shown.
import { $, esc, b, opts, ask, db, toast, S, me, once, confirmBox } from './app.js';
import { table, act, rpc, kept, repaint } from './live.js';
import { PHASES, THREATS, ALARMS, BUDGET, RESPONSE, EFFECT, slipsFor, raise, medals, breaks } from './alarm.js';

const open = {}, items = (m, k) => m.items.filter(i => i.kind === k), mis = () => table()?.mission, left = i => `${i.n} ${i.n === 1 ? i.unit.slice(0, -1) : i.unit}`, step = (l, k, v) => `<div class="stp"><span>${l}</span>${b('msStep', k + '|-1', '−', '', `aria-label="${l}, one less" ${v ? '' : 'disabled'}`)}<b>${v}</b>${b('msStep', k + '|1', '+', '', `aria-label="${l}, one more"`)}</div>`;
const line = (k, v, label, max = 300) => `<label class="f"><span>${label}</span><input id="ms-${k}" data-ms="missions|${k}" maxlength="${max}" value="${esc(v)}"></label>`;

/* The Spy Master's side */
export function desk(t) {
  const m = t.mission; if (!m) return `<h2 class="sec">Mission</h2><form data-f="mission" class="add"><label class="f"><span>New mission</span><input id="ms-new" maxlength="80" required placeholder="Codename or title"></label><label class="f"><span>Threat level</span><select id="ms-lvl">${opts(THREATS.map((n, i) => [i, n]), 1)}</select></label><button class="go">Create</button></form><small>Players don't see it until you show it to them.</small>${past(t)}`;
  const d = m.desk, on = open[m.id] ??= m.phase === 6 ? 'debrief' : 'run';
  return `<h2 class="sec">${esc(m.name)} <small>${THREATS[m.threat]} threat${m.hidden ? ', hidden from players' : ''}</small></h2>
  <div class="row act">${b('msHide', 1, m.hidden ? 'Show to players' : 'Hide from players', m.hidden ? 'go' : '')}<label class="mini2">Phase <select id="ms-phase" data-ms="missions|phase|n">${opts(PHASES.map((p, i) => [i + 1, p]), m.phase)}</select></label>${m.phase < 6 ? b('msNext', m.phase, `On to ${PHASES[m.phase]}`) : ''}</div>
  <div class="mtabs" role="tablist">${[['run', 'Alarm and clocks'], ['file', 'Briefing'], ['plan', 'Plan and budget'], ['debrief', 'Debrief']].map(([k, n]) => b('msTab', k, n, on === k ? 'on' : '', `role="tab" aria-selected="${on === k}"`)).join('')}</div>
  ${on === 'run' ? alarm(m) + clocks(m) + `<label class="f"><span>Private notes</span><textarea id="ms-notes" data-ms="mission_secrets|notes" rows="3" maxlength="4000">${esc(d.notes)}</textarea></label>` : on === 'file' ? `<div>${line('name', m.name, 'Mission name', 80)}<label class="f"><span>Threat level</span><select id="ms-threat">${opts(THREATS.map((n, i) => [i, n]), m.threat)}</select></label>${line('objective', m.objective, 'Objective', 600)}${line('clean', m.clean, 'Clean condition: what counts as nobody knowing', 400)}</div>${list(m, 'goal', 'Secondary objectives', 'Add a secondary objective')}${list(m, 'intel', 'Intel the team has', 'Add intel or an answer')}`
    : on === 'plan' ? `<div class="steps">${step('Truthful questions left', 'questions', m.questions)}${step('Shared gear points left', 'pool', m.pool)}${step('Contingencies left', 'conts', m.conts)}</div>${planForm(m, true)}<div class="row act">${m.locked ? (m.bonus ? b('msBreak', 1, 'The plan broke') : b('msMend', 1, 'Give the Plan bonus back')) + b('msLock', '', 'Unlock the plan', 'txt') : b('msLock', 1, 'Lock the plan', 'go')}</div><small>${m.locked ? (m.bonus ? 'Every check that follows the plan gets +2.' : 'The Plan bonus is gone for this mission.') : 'Players can write the plan too, until you lock it. Locking gives the +2 Plan bonus.'}</small>` : debrief(t, m)}`;
}
function alarm(m) {
  const d = m.desk, max = slipsFor(m.threat), same = m.shown_alarm === d.alarm, go = (x, t) => b('msAlarm', x, t);
  return `<div class="alarm a${d.alarm}"><div class="row"><b class="lvl">${ALARMS[d.alarm]}</b>${d.alarm < 3 ? `<span class="pips" role="img" aria-label="${d.slips} of ${max} slips">${[...Array(max).keys()].map(i => `<i class="${i < d.slips ? 'x' : ''}"></i>`).join('')}</span><small>${d.slips} of ${max} slips</small>` : ''}</div><p>${EFFECT[d.alarm]}</p>
  <div class="row">${d.alarm < 3 ? go('slip', 'Slip') : ''}${d.slips ? b('msAlarm', 'unslip', 'Undo a slip', 'txt') : ''}${d.alarm < 2 ? go('alert', 'Seen or reported') : ''}${d.alarm < 3 ? go('siren', 'Alarm or explosion') : ''}${d.alarm === 1 ? go('time', '10 quiet minutes') + (d.cooled ? '' : go('talk', 'Talked or hacked down')) : ''}</div>
  <div class="row"><small>${m.hidden ? 'Players can\'t see this mission yet.' : m.shown_alarm == null ? 'Players haven\'t been told a level.' : same ? `Players see ${ALARMS[m.shown_alarm]}.` : `Players still see ${ALARMS[m.shown_alarm]}.`}</small>${m.hidden || same ? '' : b('msReveal', 1, `Reveal ${ALARMS[d.alarm]}`, d.alarm ? 'go' : '')}${m.shown_alarm == null ? '' : b('msUnsay', 1, 'Take it off the board', 'txt')}<label class="mini2 sp">Set to <select id="ms-alarm">${opts(ALARMS.map((a, i) => [i, a]), d.alarm)}</select></label></div></div>`;
}
const flip = i => b('msItem', i.id + '|hidden', i.hidden ? 'Show' : 'Hide', '', `aria-label="${i.hidden ? 'Show' : 'Hide'} ${esc(i.body)}"`) + b('msGone', i.id, 'Remove', 'txt', `aria-label="Remove ${esc(i.body)}"`);
const clocks = m => `<div><div class="lbl">Clocks</div>${items(m, 'clock').map(i => `<div class="mi"><span class="grow">${esc(i.body)}${i.hidden ? ' <small>(hidden)</small>' : ''}</span>${b('msTick', i.id + '|-1', '−', '', `aria-label="${esc(i.body)}, one less" ${i.n ? '' : 'disabled'}`)}<b class="${i.n ? '' : 'bad'}">${i.n ? left(i) : 'Time is up'}</b>${b('msTick', i.id + '|1', '+', '', `aria-label="${esc(i.body)}, one more"`)}${flip(i)}</div>`).join('')}<form data-f="clock" class="row act"><input id="ms-cn" class="grow" maxlength="60" required placeholder="Dinner ends" aria-label="Name of the clock"><input id="ms-cv" type="number" min="1" max="999" required value="10" aria-label="How long"><select id="ms-cu" aria-label="Counted in">${opts([['rounds', 'rounds'], ['minutes', 'minutes'], ['steps', 'steps']], 'rounds')}</select><button>Add clock</button></form><small>Clocks in rounds count down by themselves during a fight.</small></div>`;
const list = (m, k, title, add) => `<div><div class="lbl">${title}</div>${items(m, k).map(i => `<div class="mi">${k === 'goal' ? `<button type="button" class="ck" role="checkbox" aria-checked="${i.done}" aria-label="Done: ${esc(i.body)}" id="b-gd-${i.id}" data-a="msItem" data-x="${i.id}|done">${i.done ? '✕' : ''}</button>` : ''}<span class="grow">${esc(i.body)}${i.hidden ? ' <small>(hidden)</small>' : ''}</span>${flip(i)}</div>`).join('')}<form data-f="${k}" class="row act"><input id="ms-${k}" class="grow" maxlength="600" required placeholder="${add}" aria-label="${add}">${k === 'intel' ? `<label class="chk"><input type="checkbox" id="ms-q" ${m.questions ? '' : 'disabled'}>Uses a question</label>` : ''}<label class="chk"><input type="checkbox" id="ms-${k}-s">Show now</label><button>Add</button></form></div>`;
function debrief(t, m) {
  const party = t.party, done = items(m, 'goal').filter(i => i.done).length, dirty = m.desk.alarm >= 2 && m.result === 'Clean', n = m.result ? medals(m.result, m.threat, done) : 0, paid = Object.keys(m.awards).length;
  return `<div class="row act"><label class="mini2">Result <select id="ms-result" data-ms="missions|result">${opts([['', 'Not settled'], ['Clean', 'Clean'], ['Dirty', 'Dirty'], ['Failed', 'Failed']], m.result)}</select></label>${dirty ? `<small class="bad">The alarm reached ${ALARMS[m.desk.alarm]}, which makes this Dirty at best.</small>` : ''}</div>
  ${paid ? `<p>Medals are out: ${Object.entries(m.awards).map(([id, q]) => `${esc(party.find(p => p.id === id)?.codename || 'an agent who left')} ${q}`).join(', ')}. Each player adds them from the table panel on their sheet.</p>` : m.result ? `<form data-f="medals"><div class="lbl">Commendation medals</div><small>${n} each: ${m.result === 'Failed' ? 'nothing for the objective' : `2 for the objective, ${m.result === 'Clean' ? 2 : 1} for a ${m.result} result`}${done ? `, ${done} for secondary objectives` : ''}${m.threat > 1 ? `, ${m.threat - 1} for the threat level` : ''}. Add 1 for a standout play. Set it to 0 for anyone who missed the session.</small>${party.filter(p => p.owner_id !== me.id).map(p => `<label class="mi"><span class="grow">${esc(p.codename)}</span><input type="number" id="md-${p.id}" data-was="${n}" min="0" max="30" value="${n}" aria-label="Medals for ${esc(p.codename)}"></label>`).join('') || '<p>No players\' agents yet.</p>'}<div class="row act"><button class="go" ${m.hidden ? 'disabled' : ''}>Award medals</button>${m.hidden ? '<small>Show the mission to players first.</small>' : ''}</div></form>` : '<p>Pick a result to work out the medals.</p>'}
  <div class="row act">${b('msClose', 1, 'Close the mission')}${b('msDel', m.id, 'Delete it', 'txt')}</div>`;
}
const past = t => (t.past.length ? `<div><div class="lbl">Past missions</div>${t.past.map(p => `<div class="mi"><span class="grow">${esc(p.name)}</span><small>${p.result || 'No result'}</small>${b('msDel', p.id, 'Delete', 'txt', `aria-label="Delete ${esc(p.name)}"`)}</div>`).join('')}</div>` : '');

/* What players see */
function planForm(m, sm) {
  const edit = !m.locked && (sm || m.phase <= 2), parts = [['entry', 'Entry: how we get in'], ['task', 'Objective: how we do the job'], ['exfil', 'Exfil: how we get out']];
  if (!edit) return `<dl class="plan">${[['Approach', m.approach], ['Entry', m.entry], ['Objective', m.task], ['Exfil', m.exfil]].map(([k, v]) => `<dt>${k}</dt><dd>${esc(v) || '—'}</dd>`).join('')}</dl>`;
  return `<div><label class="f"><span>Approach</span><select id="pl-approach" data-plan="approach">${opts([['', 'Not picked'], ['Ghost', 'Ghost: no one ever sees you'], ['Cover', 'Cover: seen, not recognized'], ['Breach', 'Breach: fast and loud']], m.approach)}</select></label>${parts.map(([k, l]) => `<label class="f"><span>${l}</span><input id="pl-${k}" data-plan="${k}" maxlength="300" value="${esc(m[k])}"></label>`).join('')}</div>`;
}
export function board(t) {
  const m = t.mission; if (!m) return ''; const goals = items(m, 'goal'), intel = items(m, 'intel');
  return `<div class="msb"><div class="title"><h1>${esc(m.name)}</h1><b>${THREATS[m.threat].toUpperCase()} THREAT</b></div><ol class="phs" aria-label="Phases">${PHASES.map((p, i) => `<li class="${i + 1 === m.phase ? 'now' : i + 1 < m.phase ? 'gone' : ''}" ${i + 1 === m.phase ? 'aria-current="step"' : ''}>${p}</li>`).join('')}</ol>${told(m)}
  <div><div class="lbl">Objective</div><p>${esc(m.objective) || 'Your Spy Master hasn\'t written it down yet.'}</p>${m.clean ? `<div class="lbl">Clean if</div><p>${esc(m.clean)}</p>` : ''}</div>
  ${goals.length ? `<div><div class="lbl">Secondary objectives</div>${goals.map(i => `<p>${i.done ? '<s>' : ''}${esc(i.body)}${i.done ? '</s> <small>Done</small>' : ''}</p>`).join('')}</div>` : ''}
  <div><div class="lbl">The plan${m.locked ? ', locked' : ''}</div>${m.locked ? `<p><b>${m.bonus ? 'Plan bonus: +2 on every check that follows it' : 'The plan is broken. No Plan bonus'}</b></p>` : ''}${planForm(m)}</div>
  <div class="cnt"><div><b>${m.questions}</b><small>truthful questions left</small></div><div><b>${m.pool}</b><small>shared gear points left</small></div><div><b>${m.conts}</b><small>contingencies left</small></div></div>
  ${intel.length ? `<div><div class="lbl">Intel</div>${intel.map(i => `<p>${esc(i.body)}</p>`).join('')}</div>` : ''}${m.result ? `<p><b>Result: ${m.result}</b></p>` : ''}</div>`;
}
const told = m => `${m.shown_alarm != null ? `<div class="alarm a${m.shown_alarm}"><b class="lvl">${ALARMS[m.shown_alarm]}</b><p>${['Nobody suspects a thing.', 'They\'re looking twice. Sneaking and cover checks are harder.', 'They know someone\'s inside.', 'The exits are sealed, and help is on its way.'][m.shown_alarm]}</p></div>` : ''}${items(m, 'clock').map(i => `<div class="mi"><span class="grow">${esc(i.body)}</span><b class="${i.n ? '' : 'bad'}">${i.n ? left(i) : 'Time is up'}</b></div>`).join('')}`;

/* In the table panel, on every screen */
export function strip(t, sm) {
  const m = t.mission; let h = ''; const own = !!S.d && S.mine && !S.edit;
  if (own) for (const p of [m, ...t.past].filter(Boolean)) { const n = p.awards[S.id]; if (n && !S.d.state.paid.includes(p.id)) h += `<div class="call"><p>${esc(p.name)} earned you <b>${n} ${n === 1 ? 'medal' : 'medals'}</b></p>${b('msTake', p.id, 'Add to your file', 'go')}</div>`; }
  if (!m) return h;
  if (sm) return h + (S.at === 'camp' ? '' : `<div class="strip"><div class="lbl">${esc(m.name)}, ${PHASES[m.phase - 1]}</div>${alarm(m)}${items(m, 'clock').map(i => `<div class="mi"><span class="grow">${esc(i.body)}${i.hidden ? ' <small>(hidden)</small>' : ''}</span><b>${i.n ? left(i) : 'Time is up'}</b></div>`).join('')}</div>`);
  if (S.at === 'camp') return h; return h + `<div class="strip"><div class="lbl">${esc(m.name)}, ${PHASES[m.phase - 1]}</div>${open.file ? '' : told(m)}${m.locked && m.bonus ? '<small>Plan bonus: +2 when you follow the plan.</small>' : ''}${b('msFile', 1, open.file ? 'Close the mission file' : 'Mission file', '', `aria-expanded="${!!open.file}"`)}${open.file ? `<div class="filed">${board(t)}</div>` : ''}</div>`;
}

/* Doing things */
const set = (tab, v, id) => act(() => ask(db.from(tab).update(v).eq(tab === 'mission_secrets' ? 'mission_id' : 'id', id || mis().id))), val = id => $('#' + id).value.trim(), clear = (...l) => { for (const k of l) kept.delete(k); if ($('#desk')) $('#desk').was = ''; };
const add = (kind, body, v) => ask(db.from('mission_items').insert({ mission_id: mis().id, campaign_id: mis().campaign_id, kind, body, ...v }));
async function alarmTo(what) {
  const m = mis(), was = m.desk, now = raise(was, m.threat, what);
  await act(async () => {
    await ask(db.from('mission_secrets').update({ alarm: now.alarm, slips: now.slips, cooled: now.cooled }).eq('mission_id', m.id));
    if (now.alarm === 3 && was.alarm < 3 && !m.items.some(i => i.kind === 'clock' && i.body === 'Response team')) await add('clock', 'Response team', { n: RESPONSE[m.threat], unit: 'rounds', hidden: true });
  });
  if (now.alarm > was.alarm) toast(now.alarm === 3 ? `Lockdown. The response team is ${RESPONSE[m.threat]} rounds out` : `The site is now on ${ALARMS[now.alarm]}`); else if (now.alarm < was.alarm) toast(`Back to ${ALARMS[now.alarm]}`);
}
export const actions = {
  msHide: () => set('missions', { hidden: !mis().hidden }), msNext: x => set('missions', { phase: Math.min(6, +x + 1) }).then(() => { if (+x === 5) { open[mis().id] = 'debrief'; repaint(); } }), msTab: x => { open[mis().id] = x; repaint(); }, msFile: () => { open.file = !open.file; repaint(); },
  msStep: x => { const [k, n] = x.split('|'); return set('missions', { [k]: Math.max(0, mis()[k] + +n) }); }, msAlarm: alarmTo,
  msReveal: () => { const m = mis(), a = m.desk.alarm; return set('missions', { shown_alarm: a, ...(m.bonus && breaks(m.approach, a) ? { bonus: false } : {}) }); }, msUnsay: () => set('missions', { shown_alarm: null }),
  msLock: x => set('missions', { locked: !!x, bonus: !!x && !breaks(mis().approach, mis().desk.alarm) }), msBreak: () => set('missions', { bonus: false }), msMend: () => set('missions', { bonus: true }),
  msItem: x => { const [id, k] = x.split('|'); return set('mission_items', { [k]: !mis().items.find(i => i.id === id)[k] }, id); }, msTick: x => { const [id, n] = x.split('|'); return set('mission_items', { n: Math.min(999, Math.max(0, mis().items.find(i => i.id === id).n + +n)) }, id); }, msGone: x => act(() => ask(db.from('mission_items').delete().eq('id', x))),
  msClose: async () => { if (await confirmBox('Close this mission? It moves to Past missions and comes off the board. Medals you awarded can still be collected.', 'Close it')) return set('missions', { active: false }); },
  msDel: async x => { const t = table(), m = [t.mission, ...t.past].find(m => m?.id === x); if (m && await confirmBox(`Permanently delete ${m.name}? Any medals players haven't collected go with it.`, 'Delete for good')) return act(() => ask(db.from('missions').delete().eq('id', x))); },
  msTake: async x => { const t = table(), n = [t.mission, ...t.past].find(m => m?.id === x)?.awards[S.id]; const ok = n && await once(d => { if (d.state.paid.includes(x)) return false; d.state.paid = [...d.state.paid, x]; d.medals = Math.min(999, d.medals + n); return true; }); if (ok) toast(`${n} ${n === 1 ? 'medal' : 'medals'} added to your file`); repaint(); },
  f_mission: () => act(async () => { await rpc('new_mission', { cid: S.id, title: val('ms-new'), lvl: +val('ms-lvl') }); clear('ms-new', 'ms-lvl'); }).then(() => { open[mis().id] = 'file'; repaint(); }),
  f_clock: () => act(async () => { await add('clock', val('ms-cn'), { n: +val('ms-cv'), unit: val('ms-cu'), hidden: true }); clear('ms-cn', 'ms-cv', 'ms-cu'); }),
  f_goal: () => act(async () => { await add('goal', val('ms-goal'), { hidden: !$('#ms-goal-s').checked }); clear('ms-goal', 'ms-goal-s'); }),
  f_intel: () => act(async () => { const q = $('#ms-q').checked; await add('intel', val('ms-intel'), { hidden: !$('#ms-intel-s').checked }); if (q) await ask(db.from('missions').update({ questions: Math.max(0, mis().questions - 1) }).eq('id', mis().id)); clear('ms-intel', 'ms-intel-s', 'ms-q'); }),
  f_medals: async () => { const awards = {}; for (const e of document.querySelectorAll('[id^="md-"]')) if (+e.value > 0) awards[e.id.slice(3)] = Math.min(30, Math.round(+e.value)); if (!Object.keys(awards).length) return toast('Nobody gets any medals yet'); await set('missions', { awards }); for (const k of [...kept.keys()]) if (k.startsWith('md-')) kept.delete(k); toast('Medals awarded'); },
};
const tell = p => p.catch(e => toast(e.message));
document.addEventListener('change', e => {
  const t = e.target; if (S.as) return;
  if (t.dataset.ms) { const [tab, col, n] = t.dataset.ms.split('|'); kept.delete(t.id); if (col === 'name' && !t.value.trim()) return repaint(true); if (col === 'phase' && t.value === '6') open[mis().id] = 'debrief'; tell(set(tab, { [col]: n ? +t.value : t.value.trim() })); }
  if (t.dataset.plan) { kept.delete(t.id); tell(act(() => rpc('write_plan', { mid: mis().id, part: t.dataset.plan, txt: t.value }))); }
  if (t.id === 'ms-alarm') { kept.delete(t.id); tell(alarmTo(t.value)); }
  if (t.id === 'ms-threat') { kept.delete(t.id); const [questions, pool, conts] = BUDGET[+t.value]; tell(set('missions', { threat: +t.value, ...(mis().locked ? {} : { questions, pool, conts }) })); }
});
