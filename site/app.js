import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { AB, SKILL, COST, MANEUVERS, SKILLSETS, VARIANT, clean, derive, card, sign, rollStats, rollHp, total, assign } from './rules.js';
const $ = q => document.querySelector(q), esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`);
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { flowType: 'pkce' } });
let R, me = null, S = {}, turn = 0; // S: what the current screen shows. turn: drops answers that arrive after you've moved on.
const ui = { tab: 'Combat', find: '', open: {}, shop: 'Weapons', shopFind: '', shopMine: true };
const die = n => { const a = new Uint32Array(1), lim = Math.floor(2 ** 32 / n) * n; do crypto.getRandomValues(a); while (a[0] >= lim); return 1 + (a[0] % n); };
const toast = t => { const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (e.hidden = true), 3500); };
const ask = async q => { const { data, error } = await q; if (error) throw new Error(/fetch|network/i.test(error.message) ? "Can't reach the server. Check your connection" : error.message); return data; };
const go = h => { if (location.hash === h) route(); else location.hash = h; };
const b = (a, v, t, c = '', x = '') => `<button type="button" id="b-${esc(a + '-' + v).replace(/[^\w-]/g, '')}" data-a="${a}" data-x="${esc(v)}" class="${c}" ${x}>${t}</button>`;
const opts = (l, v) => l.map(([k, t]) => `<option value="${esc(k)}" ${k == v ? 'selected' : ''}>${esc(t)}</option>`).join('');
const show = (h, keep) => { const id = document.activeElement?.id, y = scrollY; $('#app').innerHTML = h; if (keep) { scrollTo(0, y); if (id) document.getElementById(id)?.focus({ preventScroll: true }); } else scrollTo(0, 0); };
const top = (left, right = '') => `<header><a href="#" style="color:inherit;text-decoration:none"><b>Double Zeros</b></a>${left}<span class="sp row">${right}${me.avatar_url ? `<img src="${esc(me.avatar_url)}" alt="">` : ''}<small>${esc(me.name)}</small>${b('out', 1, 'Log out', 'txt')}</span></header>`;

/* Screens */
function login(msg) {
  const inv = sessionStorage.getItem('join');
  show(`<div class="login"><div><h1>Double Zeros</h1><p>${inv ? 'You\'ve been invited to a campaign. Log in to join it.' : 'Run campaigns and keep your agents in one place.'}</p>${b('in', 1, 'Log in with Discord', 'go')}${msg ? `<p class="bad">${esc(msg)}</p>` : ''}<small>The app gets your Discord name, picture and email. It can't read your messages or servers.</small></div>
  <div class="art"><svg viewBox="0 0 400 300" aria-hidden="true"><g fill="none" stroke="#1d1c1a" stroke-width="30"><circle cx="118" cy="150" r="78"/><circle cx="282" cy="150" r="78"/></g><g stroke="#b3281b" stroke-width="7"><path d="M282 34v76M282 190v76M166 150h76M322 150h76"/></g><circle cx="282" cy="150" r="9" fill="#b3281b"/></svg></div></div>`);
}
const summary = c => { const d = clean(c.data, R), x = derive(d, R); return { id: c.id, owner_id: me.id, campaign_id: c.campaign_id, codename: c.codename, skillset: d.skillset, level: d.cl, hp: x.hp, max_hp: x.max, ac: x.ac }; };
const myAgents = async () => (await ask(db.from('characters').select('id, campaign_id, codename, data').eq('owner_id', me.id).order('created_at'))).map(summary);
const agentLine = (p, sub, btns) => `<div class="li"><div><b>${esc(p.codename)}</b><br><small>${esc([p.skillset, p.level && 'Clearance Level ' + p.level, sub].filter(Boolean).join(', '))}</small></div>${p.max_hp ? `<span>HP ${p.hp} / ${p.max_hp}, AC ${p.ac}</span>` : ''}${btns}</div>`;
async function home() {
  const n = ++turn, [rows, own] = await Promise.all([ask(db.from('campaign_members').select('role, campaigns(id, name)').eq('user_id', me.id).order('joined_at')), myAgents()]); if (n !== turn) return;
  S = { at: 'home' }; const where = p => { const r = rows.find(r => r.campaigns.id === p.campaign_id); return r ? 'in ' + r.campaigns.name : 'not in a campaign'; };
  show(top('') + `<main><div class="cols" style="margin-top:0"><section><h1>Your agents</h1><div style="margin:12px 0 40px">${own.map(p => agentLine(p, where(p), b('agent', p.id, 'Open sheet'))).join('') || '<p>You don\'t have an agent yet. You can build one now and bring it into a campaign later.</p>'}<p style="margin-top:14px">${b('new', '', 'Create an agent', own.length ? '' : 'go')}</p></div>
  <h1>Your campaigns</h1><div style="margin-top:12px">${rows.map(r => `<div class="li"><div><b>${esc(r.campaigns.name)}</b><br><small>${r.role === 'sm' ? 'You are the Spy Master' : 'You are a player'}</small></div>${b('open', r.campaigns.id, 'Open', 'go')}</div>`).join('') || '<p>You\'re not in a campaign yet. Enter a code from your Spy Master, or start your own.</p>'}</div></section>
  <aside><h2>Join a campaign</h2><form data-f="join"><label class="f"><span>Code from your Spy Master</span><input id="code" autocomplete="off" maxlength="20" required></label><p style="margin-top:10px"><button class="go">Join</button></p></form>
  <h2 style="margin-top:32px">Start a campaign</h2><form data-f="make"><label class="f"><span>Campaign name</span><input id="cname" maxlength="80" required></label><p style="margin-top:10px"><button>Start as Spy Master</button></p></form></aside></div></main>`);
}
async function campaign(id, keep) {
  const n = ++turn, [c, members, party, code, lib] = await Promise.all([ask(db.from('campaigns').select('id, name').eq('id', id).maybeSingle()), ask(db.from('campaign_members').select('user_id, role, profiles(name)').eq('campaign_id', id).order('joined_at')), ask(db.rpc('campaign_party', { cid: id })).catch(() => []), ask(db.from('campaign_codes').select('code').eq('campaign_id', id).maybeSingle()), myAgents()]);
  if (n !== turn) return; if (S.id !== id) ui.give = null; if (!c) { toast("That campaign doesn't exist, or you're not in it"); return go('#'); }
  const sm = members.some(m => m.user_id === me.id && m.role === 'sm'), k = code?.code; S = { at: 'camp', id, sm, code: k, name: c.name };
  const players = members.filter(m => m.role !== 'sm'), giving = sm && ui.give;
  const line = (p, mine) => agentLine(p, mine ? '' : p.player, (mine && sm ? b('give', p.id, giving === p.id ? 'Cancel' : 'Give to a player') : '') + (mine || sm ? b('agent', p.id, mine ? 'Open sheet' : 'View sheet') : '')) + (mine && giving === p.id ? `<div class="todo">${players.length ? `<label class="f" style="margin:0"><span>Who gets ${esc(p.codename)}?</span><select id="to" style="color:var(--ink)">${opts(players.map(m => [m.user_id, m.profiles?.name || 'Player']), '')}</select></label><div class="row" style="margin-top:10px">${b('handover', p.id, 'Give it to them')}${b('handcopy', p.id, 'Give a copy, keep mine')}</div>` : 'No players have joined yet. Share your join code first.'}</div>` : '');
  const free = lib.filter(p => !p.campaign_id), own = party.filter(p => p.owner_id === me.id), rest = party.filter(p => p.owner_id !== me.id);
  const yours = `<div style="margin-bottom:34px"><h2>${sm ? 'Your premades' : 'Your agents'}</h2>${own.map(p => line(p, 1)).join('') || `<p style="margin:10px 0">${sm ? 'Build premade agents here, then give them to players. Players don\'t see them until you do.' : 'You don\'t have an agent here yet.'}</p>`}<p style="margin-top:14px">${b('new', id, sm ? 'Create a premade' : 'Create an agent', own.length || sm ? '' : 'go')}</p>${free.length ? `<h3>Not in a campaign</h3>${free.map(p => agentLine(p, '', b('bring', p.id, 'Bring in'))).join('')}` : ''}</div>`;
  const team = `<div style="margin-bottom:34px"><h2>${sm ? 'Players\' agents' : 'The rest of the team'}</h2>${rest.map(p => line(p)).join('') || `<p style="margin-top:10px">${sm ? 'No agents yet. Share the code, and they\'ll appear here as players create them.' : 'No one else has made an agent yet.'}</p>`}</div>`;
  show(top('') + `<main><h1>${esc(c.name)}</h1><div class="cols"><section>${sm ? team + yours : yours + team}</section>
  <aside>${k ? `<div class="code"><small>Join code</small><b>${esc(k.slice(0, 4))}-${esc(k.slice(4))}</b><div class="row">${b('link', k, 'Copy invite link')}${b('newcode', id, 'New code')}</div></div>` : ''}<h3>People</h3>${members.map(m => `<div class="li"><div>${esc(m.profiles?.name)}<br><small>${m.role === 'sm' ? 'Spy Master' : 'Player'}</small></div>${sm && m.role !== 'sm' ? b('kick', m.user_id, 'Remove', 'txt') : ''}</div>`).join('')}<p style="margin-top:14px">${sm ? b('delcamp', id, 'Delete campaign', 'txt') : b('leave', id, 'Leave campaign', 'txt')}</p></aside></div></main>`, keep);
}
async function agent(id, edit) {
  const n = ++turn, c = await ask(db.from('characters').select('id, campaign_id, owner_id, codename, data, updated_at').eq('id', id).maybeSingle()); if (n !== turn) return;
  if (!c) { toast("That sheet doesn't exist, or you can't see it"); return go('#'); }
  const mine = c.owner_id === me.id, [note, camps] = mine ? await Promise.all([ask(db.from('character_notes').select('body').eq('character_id', id).maybeSingle()), ask(db.from('campaign_members').select('role, campaigns(id, name)').eq('user_id', me.id).order('joined_at'))]) : [null, []]; if (n !== turn) return;
  S = { at: 'agent', id, cid: c.campaign_id, mine, camps, name: c.codename, d: clean(c.data, R), stamp: c.updated_at, notes: note?.body || '', edit: mine && edit, status: 'Saved' }; ui.find = ''; ui.open = {}; ui.hp = ''; draw(); if (ui.toGear) { ui.toGear = false; $('#shop')?.scrollIntoView(); }
}
function draw(keep) { show(S.edit ? builder() : sheet(), keep); }

/* Saving: waits for a pause, saves one at a time, and refuses to overwrite a newer copy from another tab. */
let timer, busy = false, dirty = false, pressing = false, owed = false;
// Leaving a text box fires "change" in the middle of a click. Redrawing then would swap out the button under the pointer and lose the click, so it waits.
addEventListener('pointerdown', () => { pressing = true; }, true);
addEventListener('click', () => { pressing = false; }, true);
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => setTimeout(() => { pressing = false; if (owed) { owed = false; if (S.at === 'agent') draw(true); } }), true);
function changed(redraw = true) { dirty = true; setStatus('Saving…'); clearTimeout(timer); timer = setTimeout(save, 700); if (redraw) { if (pressing) owed = true; else draw(true); } }
const setStatus = t => { S.status = t; const e = $('#status'); if (e) { e.textContent = t; e.className = /^(Not|This)/.test(t) ? 'bad' : ''; } };
async function save() {
  clearTimeout(timer); if (!dirty || busy || S.at !== 'agent' || !S.mine || S.stale) return; busy = true; dirty = false; const s = S;
  try {
    const data = { ...s.d, card: card(s.d, derive(s.d, R)) }, rows = await ask(db.from('characters').update({ codename: s.name.trim() || 'Agent', data }).eq('id', s.id).eq('updated_at', s.stamp).select('updated_at'));
    if (!rows.length) { s.stale = true; if (S === s) setStatus('This sheet was changed in another tab. Reload the page to continue'); }
    else { s.stamp = rows[0].updated_at; if (s.noteDirty) { s.noteDirty = false; try { await ask(db.from('character_notes').upsert({ character_id: s.id, body: s.notes })); } catch (e) { s.noteDirty = true; throw e; } } if (S === s && !dirty) setStatus('Saved'); }
  } catch (e) { dirty = true; if (S === s) setStatus('Not saved. Trying again'); timer = setTimeout(save, 4000); } finally { busy = false; }
  if (dirty && !s.stale) { clearTimeout(timer); timer = setTimeout(save, 700); }
}
async function flush() { for (let i = 0; i < 40 && (dirty || busy) && !S.stale; i++) { await save(); await new Promise(r => setTimeout(r, busy ? 100 : 20)); } return !dirty; }
addEventListener('beforeunload', e => { if ((dirty || busy) && !S.stale) { save(); e.preventDefault(); } });
const tail = () => (S.cid ? `<a href="#c=${S.cid}">Back to campaign</a>` : '<a href="#">Back to your agents</a>');
const stateLine = () => (S.mine ? `<small id="status" class="${/^(Not|This)/.test(S.status) ? 'bad' : ''}">${S.status}</small>` : '<small>Read-only</small>');

/* The sheet */
const kv = o => Object.entries(o).filter(([, v]) => v && v !== '—').map(([k, v]) => `<b>${k}:</b> ${v}`).join('<br>');
function counter(key, max, label) { const left = Math.max(0, max - (S.d.state.used[key] || 0)); return `<span class="row"><small>${left} of ${max}${label ? ' ' + label : ''}</small>${S.mine ? b('use', key, 'Use', '', left ? '' : 'disabled') + b('unuse', key, 'Undo', 'txt', left < max ? '' : 'disabled') : ''}</span>`; }
function entries(x) {
  const d = S.d, C = R.cls[d.skillset], out = [], e = (t, g, n, s, bt, dt) => out.push({ t, g, n, s, bt, d: dt, k: t + g + n });
  for (const { n, w, hit, prof } of x.weapons) e('Combat', 'Weapons', n, `${sign(hit)} to hit, ${w.Damage}`, '', `${w.Class}. ${prof ? `DEX ${sign(x.m[1])}, proficiency +${x.pb}` : `DEX ${sign(x.m[1])}, not proficient`}.<br>` + kv({ Damage: w.Damage, Range: w.Range !== '—' && `${w.Range} yards. Disadvantage past the first number, no hits past the second`, Mag: w.Mag && `${w.Mag} attacks before you reload` }) + w.Properties.split(/[,.] /).map(p => R.prop[p] || R.prop[p + ' (garrote)'] ? `<br><b>${p}:</b> ${R.prop[p] || R.prop[p + ' (garrote)']}.` : `<br>${p}.`).join(''));
  for (const [n, t] of Object.entries(R.act)) e('Combat', 'Actions, one per turn', n, '', '', t + '.');
  for (const [n, t] of Object.entries(R.bonus)) e('Combat', 'Bonus actions, one per turn', n, '', '', t);
  for (const [n, t] of Object.entries(R.cond)) e('Combat', 'Conditions', n, '', '', t);
  for (const p of [true, false]) for (const n of Object.keys(SKILL)) if (x.prof.has(n) === p) e('Skills', p ? 'Proficient skills' : 'Other skills', n, AB[SKILL[n]] + (x.expert.has(n) ? ', expertise' : ''), `<b>${sign(x.skill(n))}</b>`, `${R.skill[n]}<br><b>Bonus:</b> ${AB[SKILL[n]]} ${sign(x.m[SKILL[n]])}${p ? `, proficiency +${x.pb * (x.expert.has(n) ? 2 : 1)}` : ', not proficient'}.`);
  for (const f of x.features) e('Abilities', f.group, f.n, f.uses.length ? '' : 'No limit on uses', f.uses.map(u => counter(u.key, u.max, `left this ${u.per}`)).join(''), f.text);
  for (const [n, c] of Object.entries(MANEUVERS)) e('Abilities', `Spycraft maneuvers, ${x.spLeft} of ${x.sp} points left`, n, `${c} point${c > 1 ? 's' : ''}`, S.mine ? b('spend', n, 'Spend ' + c, '', x.spLeft < c ? 'disabled' : '') : '', R.spy[n]);
  for (const k of x.kits) e('Gear', 'Kits', k.n, `${k.stat} check${k.prof ? '' : ', not proficient'}`, `<b>${sign(k.mod)}</b>${k.max ? counter(k.key, k.max, 'charges') : ''}`, kv({ Use: R.kit[k.n].Use, Charges: R.kit[k.n].Charges }));
  if (x.medkit) e('Gear', 'Kits', 'MedKit', `Heals ${x.medHeal} HP per charge`, counter('medkit', 10, 'charges'), kv(R.med));
  for (const n of d.gadgets) { const g = R.gadget[n], u = parseInt(g.Uses, 10); e('Gear', 'Gadgets', n, u ? '' : 'Unlimited use', u ? counter('gadget/' + n, u, 'left') : '', g.Effect + '.<br>Gadget saves use DC 13 unless the gadget says otherwise.'); }
  if (d.armor) e('Gear', 'Armor and special gear', d.armor, `${R.armor[d.armor].Class} armor`, '', kv({ AC: R.armor[d.armor].AC, Properties: R.armor[d.armor].Properties }));
  if (d.shield) e('Gear', 'Armor and special gear', 'Riot shield', '+2 AC', '', R.armor['Riot shield'].Properties + '.');
  for (const n of d.special) e('Gear', 'Armor and special gear', n, '', '', R.special[n].Effect + '.');
  const L = R.load[d.variant]; e('Gear', 'Loadout', `${x.tier}, ${d.variant}`, `${x.mags} of ${x.caps.m} spare magazines left`, S.mine ? b('mag', 1, 'Use a mag', '', x.mags ? '' : 'disabled') + b('mag', -1, 'Undo', 'txt', d.state.mags ? '' : 'disabled') : '', kv({ Traits: L.Traits, 'Changes from base': L['Changes from base'] }) + `<br>Holds ${x.caps.w} weapons, ${x.caps.g} gadgets and ${x.caps.s} special gear.`);
  for (const [n, t] of [['Agency badge', 'Grants your Clearance Level.'], ['Team cellphone', 'Unencrypted communication.'], ['First aid kit', "Each use stops bleeding as an action. It can't heal HP or stabilize a downed agent: that needs a MedKit."], ['Agency briefcase', 'Stores mission items and looks professional.'], ['Impounded car', '<b>Speed</b> +0, <b>Handling</b> +1, <b>Durability</b> 25, <b>AC</b> 12, 4 seats. Blends in anywhere.'], ['Handheld radio', 'Puts you on the comm net, but enemies with the right gear can hack it or listen in. Calling on it takes an action.']]) e('Gear', 'Standard issue', n, '', n === 'First aid kit' ? counter('firstaid', 3, 'uses') : '', t);
  AB.forEach((a, i) => e('Profile', 'Stats', `${a} ${x.st[i]}`, `Modifier ${sign(x.m[i])}, save ${sign(x.saves[i])}`, '', `${x.saveProf.includes(i) ? `Your save includes +${x.pb} proficiency.` : 'You aren\'t proficient in this save.'}<br><b>Skills:</b> ${Object.keys(SKILL).filter(s => SKILL[s] === i).join(', ')}.`));
  for (const [n, s, t] of [['Hit points', x.max, `${C.p.HP}. HP comes back from a MedKit, a long rest, or abilities that say so.`], ['Armor Class', x.ac, d.armor ? `${d.armor}: ${R.armor[d.armor].AC}.` : '10 + DEX, no armor.'], ['Downed HP', x.ac, 'Equal to your AC. At 0 HP you fall unconscious with this many temporary HP, and you die when they run out.'], ['Speed', x.speed + ' yards', '5 yards, plus 5 for every 2 DEX above 10. Heavy armor takes off 5.'], ['Initiative', sign(x.init), 'd20 + DEX. Ties go to the higher DEX, then to the agent.'], ['Proficiency bonus', '+' + x.pb, 'Added to the skills, saves, kits and weapons you\'re proficient with.']]) e('Profile', 'Numbers', n, '', `<b>${s}</b>`, t);
  for (const k of ['Armor', 'Weapons', 'Kits']) e('Profile', 'Proficiencies', k, '', '', C.p[k] + '.');
  return out;
}
const item = (i, open) => { const o = open || ui.open[i.k]; return `<div class="it"><div class="r"><button type="button" class="inf" id="i-${esc(i.k.replace(/\W/g, ''))}" data-a="inf" data-x="${esc(i.k)}" aria-expanded="${!!o}"><span>${i.n}</span>${i.s ? `<small>${i.s}</small>` : ''}</button>${i.bt}</div>${o ? `<div class="det">${i.d}</div>` : ''}</div>`; };
function body() {
  const x = derive(S.d, R), all = entries(x), q = ui.find.trim().toLowerCase();
  if (q) { const m = all.filter(i => `${i.n} ${i.s} ${i.g} ${i.d.replace(/<[^>]*>/g, ' ')}`.toLowerCase().includes(q)).sort((p, r) => r.n.toLowerCase().includes(q) - p.n.toLowerCase().includes(q)); return `<h3>${m.length ? `${m.length} match${m.length > 1 ? 'es' : ''}` : 'Nothing on this sheet matches'}</h3>${m.slice(0, 30).map(i => item(i, m.length < 9)).join('')}`; }
  let h = '', g = ''; for (const i of all.filter(i => i.t === ui.tab)) { if (i.g !== g) h += `<h3>${g = i.g}</h3>`; h += item(i); }
  if (ui.tab === 'Gear') h = `${S.mine ? `<p style="margin:14px 0 0">${b('edgear', 1, 'Add or change gear')}</p>` : ''}<h3>Other items carried</h3>${S.d.items.length || S.mine ? carried() : '<p>None.</p>'}${h}`;
  if (ui.tab === 'Profile') h += `<h3>How stats were set</h3><p>${S.d.method === 'buy' ? 'Point buy.' : S.d.rolls ? `Rolled in the app: ${S.d.rolls.map(total).join(', ')}. ${S.d.rolled === 1 ? 'First set of rolls.' : `Set ${S.d.rolled} of rolls.`}` : 'Entered by hand from the player\'s own dice.'}</p>`;
  if (ui.tab === 'Profile') h += `${S.d.real ? `<h3>Real name</h3><p>${esc(S.d.real)}</p>` : ''}<h3>Cover identities</h3><p style="white-space:pre-wrap">${esc(S.d.covers) || 'None written yet.'}</p><h3>Notes</h3>${S.mine ? `<textarea id="notes" rows="7" maxlength="19000" aria-label="Notes" placeholder="Contacts, suspicions, things to remember">${esc(S.notes)}</textarea><small>Only you can read these.</small>` : '<small>Private to the player.</small>'}`;
  return h;
}
function sheet() {
  const d = S.d, x = derive(d, R), s = d.state;
  return top(tail(), stateLine()) + `<main><div class="row"><span class="av">${esc([...S.name][0] || '?')}</span><div><h1>${esc(S.name)}</h1><small>${esc([d.skillset, ...d.specs].join(', '))}. Clearance Level ${d.cl}</small></div><span class="sp row">${S.mine ? b('edit', 1, 'Edit agent') : ''}</span></div>
  ${S.mine && x.problems.length ? `<div class="todo"><b>${x.problems.length === 1 ? '1 thing' : x.problems.length + ' things'} to finish on this agent</b><ul>${x.problems.slice(0, 4).map(p => `<li>${esc(p)}</li>`).join('')}</ul></div>` : ''}
  <div class="cols"><section><input id="find" type="search" value="${esc(ui.find)}" placeholder="Search this sheet" aria-label="Search this sheet" autocomplete="off" style="width:100%"><div class="tabs">${['Combat', 'Skills', 'Abilities', 'Gear', 'Profile'].map(t => b('tab', t, t, ui.tab === t && !ui.find ? 'on' : '')).join('')}</div><small>Select any name to see what it does</small><div id="body">${body()}</div></section>
  <aside style="order:${innerWidth < 821 ? -1 : 0}"><div class="vit" style="margin-top:0"><div><small>HP</small><b>${x.hp} / ${x.max}</b></div><div><small>AC</small><b>${x.ac}</b></div><div><small>Speed</small><b>${x.speed} yd</b></div><div><small>Spycraft</small><b>${x.spLeft} / ${x.sp}</b></div><div><small>Initiative</small><b>${sign(x.init)}</b></div></div>
  ${s.tmp ? `<p class="good">${s.tmp} temporary HP</p>` : ''}${S.mine ? `<div class="row"><input id="amt" type="number" min="1" max="99" value="${ui.amt || 1}" aria-label="Amount" style="width:76px">${b('hp', 'dmg', 'Damage')}${b('hp', 'heal', 'Heal')}${b('hp', 'tmp', 'Temp HP')}</div>` : ''}
  <h3>Saving throws</h3><div class="ab">${AB.map((a, i) => `<div><small>${a}</small><b>${sign(x.saves[i])}</b></div>`).join('')}</div>
  ${S.mine ? `<h3>Rests and missions</h3><div class="row">${b('rest', 'short', 'Short rest, 1 hour')}${b('rest', 'long', 'Long rest')}${b('rest', 'phase', 'New phase')}${b('rest', 'mission', 'New mission')}</div><small>A short rest gives back 1 Spycraft Point. A long rest restores all HP and points. A new mission refills everything else.</small><h3>Campaign</h3><select id="camp" aria-label="Campaign" style="width:100%">${opts([['', 'Not in a campaign'], ...S.camps.map(r => [r.campaigns.id, r.campaigns.name])], S.cid || '')}</select><small>${S.cid ? 'This campaign\'s Spy Master can read this sheet.' : 'Only you can see this sheet.'}</small>` : ''}</aside></div></main>`;
}

/* The builder */
// Every kind of gear, described once: where it's stored on the sheet, its table columns and whether this agent can use it.
const SHOP = {
  Weapons: { key: 'weapons', src: 'weapon', id: 'Weapon', cols: ['Class', 'Damage', 'Range', 'Mag'], ok: (n, x) => x.canUse(n), full: (n, x) => { const w = R.weapon[n]; return w.Properties.split(/[,.] /).map(p => R.prop[p] || R.prop[p + ' (garrote)'] ? `<b>${p}:</b> ${R.prop[p] || R.prop[p + ' (garrote)']}.` : p + '.').join('<br>'); }, slot: x => [x.slots, x.caps.w] },
  Armor: { key: 'armor', src: 'armor', id: 'Armor', cols: ['Class', 'AC'], ok: (n, x) => (n === 'Riot shield' ? x.maxTier === 'Heavy' : x.armorOk(n)), full: n => R.armor[n].Properties + '.' },
  Gadgets: { key: 'gadgets', src: 'gadget', id: 'Gadget', cols: ['Uses'], ok: () => true, full: n => R.gadget[n].Effect + '.', slot: (x, d) => [d.gadgets.length, x.caps.g] },
  'Special gear': { key: 'special', src: 'special', id: 'Item', cols: [], ok: () => true, full: n => R.special[n].Effect + '.', slot: (x, d) => [d.special.length, x.caps.s] },
  Kits: { key: 'kits', src: 'kit', id: 'Kit', cols: ['Stat', 'Charges'], ok: (n, x) => n === 'MedKit' ? x.prof.has('Medicine') : x.kitOk(n), full: n => R.kit[n].Use + '.<br><b>Proficient:</b> ' + R.kit[n]['Proficient skillsets'] + '.' },
};
const has = (d, t, n) => (t === 'Armor' ? (n === 'Riot shield' ? d.shield : d.armor === n) : t === 'Kits' ? d.kit === n || d.kits.includes(n) : d[SHOP[t].key].includes(n));
const price = (t, n) => (t === 'Kits' ? 2 : R[SHOP[t].src][n].Cost);
function shop(x) {
  const d = S.d, G = SHOP[ui.shop], q = ui.shopFind.trim().toLowerCase(), all = Object.keys(R[G.src]), rows = all.filter(n => (!ui.shopMine || G.ok(n, x) || has(d, ui.shop, n)) && (!q || `${n} ${Object.values(R[G.src][n]).join(' ')}`.toLowerCase().includes(q)));
  const sl = G.slot?.(x, d), span = G.cols.length + 3;
  return `<div class="tabs" style="margin-top:0">${Object.keys(SHOP).map(t => b('shop', t, t, t === ui.shop ? 'on' : '')).join('')}</div><div class="row" style="margin:8px 0"><input id="shopfind" type="search" value="${esc(ui.shopFind)}" placeholder="Filter this table" aria-label="Filter this table" autocomplete="off" style="flex:1 1 180px">${b('mine', 1, ui.shopMine ? `Only what ${d.skillset}s can use` : 'Showing everything', ui.shopMine ? 'on' : '')}</div>${sl ? `<small class="${sl[0] > sl[1] ? 'bad' : ''}">${sl[0]} of ${sl[1]} slots used</small>` : ''}
  <table><thead><tr><th>${G.id}</th>${G.cols.map(c => `<th>${c}</th>`).join('')}<th>Points</th><th></th></tr></thead><tbody>${rows.map(n => { const o = R[G.src][n], k = 'g' + n, own = has(d, ui.shop, n), free = ui.shop === 'Kits' && d.kit === n; return `<tr class="${own ? 'own' : ''}"><td><button type="button" class="inf" id="i-${k.replace(/\W/g, '')}" data-a="inf" data-x="${esc(k)}" aria-expanded="${!!ui.open[k]}"><span>${n}</span>${G.ok(n, x) ? '' : '<small class="bad">Not proficient</small>'}</button></td>${G.cols.map(c => `<td data-l="${c}">${o[c] ?? ''}</td>`).join('')}<td data-l="Points">${free ? 'Free' : price(ui.shop, n)}</td><td>${free ? '<small>Free kit</small>' : b('gear', n, own ? 'Remove' : 'Add', own ? 'on' : '')}</td></tr>${ui.open[k] ? `<tr class="dt"><td colspan="${span}">${G.full(n, x)}</td></tr>` : ''}`; }).join('') || `<tr><td colspan="${span}">Nothing matches.</td></tr>`}</tbody></table>`;
}
function inventory(x) {
  const d = S.d, l = [...(d.kit ? [[d.kit, 'Free kit']] : []), ...Object.keys(SHOP).flatMap(t => Object.keys(R[SHOP[t].src]).filter(n => has(d, t, n) && !(t === 'Kits' && n === d.kit)).map(n => [n, t, 1]))];
  return `${l.map(([n, t, rm]) => `<div class="li" style="padding:5px 0"><div>${n} <small>${t}</small></div>${rm ? b('drop', t + '|' + n, 'Remove', 'txt') : ''}</div>`).join('')}${carried()}`;
}
// Anything picked up in play: keycards, stolen files, cash. These don't use slots or points.
const carried = () => `${S.d.items.map((i, k) => `<div class="li" style="padding:5px 0"><div>${esc(i.n)}${i.q > 1 ? ` <b style="font-size:inherit">×${i.q}</b>` : ''}${i.t ? `<br><small>${esc(i.t)}</small>` : ''}</div>${S.mine ? `${b('qty', k + ' -1', '−', '', 'aria-label="One fewer"')}${b('qty', k + ' 1', '+', '', 'aria-label="One more"')}${b('toss', k, 'Remove', 'txt')}` : ''}</div>`).join('')}${S.mine ? `<form data-f="item" class="row" style="margin-top:10px"><input id="itn" maxlength="60" required placeholder="Other item, such as a keycard" aria-label="Item name" style="flex:2 1 150px"><input id="itt" maxlength="300" placeholder="Note" aria-label="Note" style="flex:1 1 90px"><button>Add</button></form>` : ''}`;
const check = (f, v, on, dis, title, text) => `<label><input type="checkbox" id="k-${esc(f + v).replace(/\W/g, '')}" data-c="${f}" value="${esc(v)}" ${on ? 'checked' : ''} ${dis ? 'disabled' : ''}><b>${esc(v)}</b>${title ? ` <span>${title}</span>` : ''}<small>${text}</small></label>`;
function builder() {
  const d = S.d, x = derive(d, R), C = R.cls[d.skillset], cost = o => (parseInt(o.Cost, 10) ? `${o.Cost} pt` : 'free');
  const sect = (t, n, h) => `<h2 style="margin-top:36px">${t}</h2>${n ? `<p style="margin:4px 0 12px"><small>${n}</small></p>` : ''}${h}`;
  return top(tail(), stateLine()) + `<main><div class="row"><h1>${esc(S.name)}</h1><span class="sp">${b('done', 1, 'Open sheet', 'go')}</span></div><div class="cols"><section>
  ${sect('Identity', '', `<label class="f" style="margin-top:8px"><span>Codename</span><input id="name" data-t="name" maxlength="40" value="${esc(S.name)}"></label><label class="f"><span>Real name</span><input id="real" data-t="real" maxlength="80" value="${esc(d.real)}"></label><label class="f"><span>Cover identities, up to three</span><textarea id="covers" data-t="covers" rows="3" maxlength="1500" placeholder="Alias, nationality and a story that holds up for a few questions">${esc(d.covers)}</textarea></label>`)}
  ${sect('Skillset', '', `<div class="ch">${SKILLSETS.map(s => `<label><input type="radio" name="skillset" id="s-${s.replace(/\W/g, '')}" data-c="skillset" value="${s}" ${s === d.skillset ? 'checked' : ''}><b>${s}</b><small>${R.cls[s].about}</small></label>`).join('')}</div><label class="f"><span>Clearance Level</span><select id="cl" data-t="cl">${opts([...Array(10)].map((_, i) => [i + 1, 'Clearance Level ' + (i + 1)]), d.cl)}</select></label>`)}
  ${sect('Stats', `${d.method === 'buy' ? `<b class="${x.points < 0 ? 'bad' : ''}">${x.points} of 27 points left.</b> ` : 'Six rolls of 4d6: 1s are rerolled and the lowest die is dropped. '}Your ${d.skillset} bonus (${C.p['Stat bonus'].split('.')[0]}) is added for you.`, `<div class="row" style="margin-bottom:12px">${b('method', 'buy', 'Point buy', d.method === 'buy' ? 'on' : '')}${b('method', 'rolled', 'Roll for stats', d.method === 'rolled' ? 'on' : '')}</div>${d.method === 'rolled' ? `<div class="row" style="margin-bottom:12px">${b('rollst', 1, d.rolls ? 'Roll again' : 'Roll 4d6 six times', d.rolls ? '' : 'go')}${d.rolls ? b('unroll', 1, 'Enter my own dice instead', 'txt') : '<small>Or use the buttons below to enter dice you rolled yourself.</small>'}</div>${d.rolls ? `<div class="dice">${d.rolls.map(q => `<div><b>${total(q)}</b><small>${q.slice(0, 3).join(' ')} <s>${q[3]}</s></small></div>`).join('')}</div>` : ''}` : ''}
  <div class="ab ed">${AB.map((a, i) => `<div><small>${a}</small><b>${x.st[i]} <small style="display:inline">${sign(x.m[i])}</small></b>${d.rolls ? `<select id="as-${i}" data-as="${i}" aria-label="Roll for ${a}">${opts(d.rolls.map((q, k) => [k, total(q)]), d.pick[i])}</select>` : `<div class="row">${b('st', i + ' -1', '−', '', d.st[i] <= (d.method === 'buy' ? 8 : 3) ? 'disabled' : '')}${b('st', i + ' 1', '+', '', d.st[i] >= (d.method === 'buy' ? 15 : 18) || (d.method === 'buy' && (COST[d.st[i] + 1] ?? 99) - (COST[d.st[i]] ?? 0) > x.points) ? 'disabled' : '')}</div>`}</div>`).join('')}</div>${d.rolls ? '<small>Choose which roll goes to each stat. Picking one that\'s in use swaps the two.</small>' : ''}${x.incs ? `<h3>Stat increases, ${x.incLeft} of ${x.incs * 2} left</h3><div class="row">${AB.map((a, i) => b('inc', i, `${a}${d.inc[i] ? ' +' + d.inc[i] : ''}`, d.inc[i] ? 'on' : '')).join('')}</div><small>Each press adds 1. Pressing again at the limit clears it. No stat goes above 18 this way.</small>` : ''}<h3>Starting HP</h3><div class="row"><b style="font-size:24px">${d.hpRoll || x.baseHp}</b>${b('hpfix', 1, `Take ${x.baseHp}`, d.hpRoll ? '' : 'on')}${b('hprl', 1, `Roll ${x.hpDice}, best of 3`, d.hpRoll ? 'on' : '')}<label class="row"><small>or enter yours</small><input id="hpRoll" data-t="hpRoll" type="number" min="3" max="36" value="${d.hpRoll || ''}" aria-label="Rolled HP" style="width:80px"></label></div>${ui.hp ? `<small>Rolled ${ui.hp}.</small>` : ''}`)}
  ${sect('Skills', `${x.chosen.length} of ${x.picks} chosen.`, `<div class="ch">${x.list.map(n => check('skills', n, x.chosen.includes(n), !x.chosen.includes(n) && x.chosen.length >= x.picks, `${AB[SKILL[n]]} ${sign(x.skill(n))}`, R.skill[n].split('<br>')[0])).join('')}</div>`)}
  ${sect('Features', 'You get these automatically.', x.features.filter(f => f.group === 'Core features' || f.group === 'Capstone').map(f => item({ k: 'b' + f.n, n: f.n, s: '', bt: '', d: f.text })).join(''))}
  ${x.nSpec ? sect('Specialization', `${d.specs.length} of ${x.nSpec} chosen.`, `<div class="ch">${C.specs.map(n => check('specs', n, d.specs.includes(n), !d.specs.includes(n) && d.specs.length >= x.nSpec, '', C.f[n])).join('')}</div>`) : ''}
  ${x.nFeat ? sect('Feats', `${d.feats.length} of ${x.nFeat} chosen.`, `<div class="ch">${C.feats.map(n => check('feats', n, d.feats.includes(n), !d.feats.includes(n) && d.feats.length >= x.nFeat, '', C.f[n])).join('')}</div>`) : ''}
  ${sect('Loadout', `${d.skillset}s can use up to a ${x.maxTier} loadout.`, `<label class="f"><span>Loadout</span><select id="variant" data-t="variant">${opts(Object.entries(VARIANT).map(([k, [t]]) => [k, `${t}: ${k}`]), d.variant)}</select></label><p style="margin-top:6px"><small>${R.load[d.variant].Traits}. Holds ${x.caps.w} weapons, ${x.caps.m} spare mags, ${x.caps.g} gadgets and ${x.caps.s} special gear.</small></p>`)}
  ${sect('Gear', 'Add what your agent takes on this mission. Select a name for the details.', `<label class="f" style="margin-bottom:14px"><span>Free kit</span><select id="kit" data-t="kit">${opts([['', 'Choose one'], ...x.freeKits.map(k => [k, k])], d.kit)}</select></label><div id="shop">${shop(x)}</div>`)}
  <p style="margin-top:44px">${b('del', S.id, 'Delete this agent', 'txt')}</p></section>
  <aside><h2>${esc(S.name)}</h2><div class="vit"><div><small>HP</small><b>${x.max}</b></div><div><small>AC</small><b>${x.ac}</b></div><div><small>Speed</small><b>${x.speed} yd</b></div></div><h3>Inventory</h3>${inventory(x)}<p style="margin-top:12px">Requisition: <b>${x.spent} of ${x.budget}</b> points</p>${x.over ? `<small>${x.over} over your own budget. Agree with your team to take ${x.over === 1 ? 'it' : 'them'} from the shared pool.</small>` : ''}${x.problems.length ? `<div class="todo"><b>Still to sort out</b><ul>${x.problems.map(p => `<li>${esc(p)}</li>`).join('')}</ul></div>` : '<p class="good" style="margin-top:12px">This agent is ready to play.</p>'}</aside></div></main>`;
}

/* Actions */
const sure = (t, yes) => confirm(t) && yes();
const st = () => S.d.state, used = (k, n) => { const u = st().used; u[k] = Math.max(0, (u[k] || 0) + n); if (!u[k]) delete u[k]; changed(); };
const A = {
  in: async () => { const { error } = await db.auth.signInWithOAuth({ provider: 'discord', options: { redirectTo: location.origin + '/' } }); if (error) login(error.message); },
  out: async () => { if (S.at === 'agent' && !(await flush()) && !confirm('Your last change hasn\'t been saved. Log out anyway?')) return; dirty = false; await db.auth.signOut(); },
  open: x => go('#c=' + x), agent: x => go('#a=' + x),
  new: async x => { const d = clean({ kit: 'Lockpicking kit' }, R); const r = await ask(db.from('characters').insert({ campaign_id: x || null, codename: 'New agent', data: { ...d, card: card(d, derive(d, R)) } }).select('id').single()); go('#e=' + r.id); },
  link: async x => { const u = `${location.origin}/?join=${x}`; try { await navigator.clipboard.writeText(u); toast('Invite link copied'); } catch { prompt('Copy this link', u); } },
  newcode: x => sure('Make a new code? The old code and invite link will stop working.', async () => { await ask(db.rpc('reset_join_code', { cid: x })); await campaign(x, true); }),
  kick: x => sure('Remove this player? They keep their agents, which leave this campaign with them.', async () => { await ask(db.from('campaign_members').delete().eq('campaign_id', S.id).eq('user_id', x)); await campaign(S.id, true); }),
  leave: x => sure('Leave this campaign? You keep your agents, and you\'ll need the code to come back.', async () => { await ask(db.from('campaign_members').delete().eq('campaign_id', x).eq('user_id', me.id)); go('#'); }),
  delcamp: async x => { const t = prompt(`This permanently deletes the campaign. Players keep their agents. Type its name to confirm: ${S.name}`); if (t === null) return; if (t.trim() !== S.name.trim()) return toast("That didn't match, so nothing was deleted"); await ask(db.from('campaigns').delete().eq('id', x)); go('#'); },
  del: x => sure(`Permanently delete ${S.name}? This can't be undone.`, async () => { clearTimeout(timer); dirty = false; const c = S.cid; await ask(db.from('characters').delete().eq('id', x)); go(c ? '#c=' + c : '#'); }),
  give: x => { ui.give = ui.give === x ? null : x; return campaign(S.id, true); },
  handover: x => hand(x, false), handcopy: x => hand(x, true),
  bring: async x => { await ask(db.from('characters').update({ campaign_id: S.id }).eq('id', x).select('id')); toast('Your agent is in this campaign now'); await campaign(S.id, true); },
  edit: async () => { if (await flush()) go('#e=' + S.id); }, done: async () => { if (await flush()) go('#a=' + S.id); },
  tab: x => { ui.tab = x; ui.find = ''; draw(true); }, inf: x => { ui.open[x] = !ui.open[x]; draw(true); },
  use: x => used(x, 1), unuse: x => used(x, -1), mag: x => { st().mags = Math.max(0, st().mags + +x); changed(); }, spend: x => { st().sp += MANEUVERS[x]; toast(`${x}: ${MANEUVERS[x]} Spycraft spent`); changed(); },
  hp: x => { const n = Math.round(+$('#amt').value), s = st(), max = derive(S.d, R).max; if (!(n > 0 && n < 100)) return toast('Enter an amount from 1 to 99'); ui.amt = n; s.hurt = Math.min(s.hurt, max); if (x === 'heal') s.hurt = Math.max(0, s.hurt - n); else if (x === 'tmp') s.tmp = Math.max(s.tmp, n); else { const t = Math.min(s.tmp, n); s.tmp -= t; s.hurt = Math.min(max, s.hurt + n - t); } changed(); },
  rest: x => { const s = st(), drop = per => { for (const k in s.used) if (k.endsWith('/' + per)) delete s.used[k]; }; if (x === 'short') s.sp = Math.max(0, Math.min(s.sp, derive(S.d, R).sp) - 1); if (x === 'long' || x === 'mission') { s.sp = 0; s.tmp = 0; } if (x === 'long') s.hurt = 0; if (x === 'phase') drop('phase'); if (x === 'mission') { s.used = {}; s.mags = 0; } toast({ short: '1 Spycraft Point regained', long: 'HP and Spycraft restored', phase: 'Per-phase abilities are ready', mission: 'Uses, charges and Spycraft refilled' }[x]); changed(); },
  rollst: () => { const d = S.d; if (d.rolls && !confirm('Roll a new set? This replaces your current rolls, and your Spy Master can see how many sets you\'ve rolled.')) return; d.rolls = rollStats(die); d.pick = [0, 1, 2, 3, 4, 5]; d.st = d.rolls.map(total); d.inc = d.inc.map(() => 0); d.rolled++; changed(); },
  unroll: () => { S.d.rolls = null; changed(); },
  hprl: () => { const d = S.d; if (d.hpRolled && !confirm('Roll your HP again? This replaces your last roll.')) return; const t = rollHp(d.skillset, die).map(q => q.reduce((p, c) => p + c, 0)); d.hpRoll = Math.max(...t); d.hpRolled++; ui.hp = `${t.join(', ')} and kept ${d.hpRoll}`; changed(); }, hpfix: () => { S.d.hpRoll = 0; ui.hp = ''; changed(); },
  shop: x => { ui.shop = x; ui.shopFind = ''; draw(true); }, mine: () => { ui.shopMine = !ui.shopMine; draw(true); },
  gear: n => gear(ui.shop, n), drop: x => { const [t, n] = x.split('|'); gear(t, n); },
  qty: x => { const [k, n] = x.split(' ').map(Number), i = S.d.items[k]; i.q = Math.min(999, Math.max(1, i.q + n)); changed(); }, toss: x => { S.d.items.splice(x, 1); changed(); },
  edgear: async () => { if (await flush()) { ui.toGear = true; go('#e=' + S.id); } },
  method: x => { S.d.method = x; S.d.rolls = null; if (x === 'buy') S.d.st = S.d.st.map(v => Math.min(15, Math.max(8, v))); changed(); },
  st: x => { const [i, n] = x.split(' ').map(Number); S.d.st[i] += n; changed(); },
  inc: x => { const d = S.d, y = derive(d, R); if (y.incLeft > 0 && y.st[x] < 18 && d.inc[x] < 4) d.inc[x]++; else d.inc[x] = 0; changed(); },
};
function gear(t, n) { const d = S.d, k = SHOP[t].key; if (t === 'Armor') { if (n === 'Riot shield') d.shield = !d.shield; else d.armor = d.armor === n ? '' : n; } else d[k] = d[k].includes(n) ? d[k].filter(v => v !== n) : [...d[k], n]; changed(); }
async function hand(id, copy) { const t = $('#to'), who = t.selectedOptions[0].text; if (!copy && !confirm(`Give this agent to ${who}? It becomes theirs, and only they can edit it.`)) return; await ask(db.rpc('give_character', { chid: id, player: t.value, keep_mine: copy })); ui.give = null; toast(copy ? `${who} has a copy` : `${who} has the agent now`); await campaign(S.id, true); }
const run = async f => { try { await f(); } catch (e) { toast(e.message); } };
document.addEventListener('click', e => { const t = e.target.closest('[data-a]'); if (t && !t.disabled) run(() => A[t.dataset.a](t.dataset.x)); });
document.addEventListener('submit', e => { e.preventDefault(); const f = e.target, btn = f.querySelector('button'); btn.disabled = true; run(async () => { try { if (f.dataset.f === 'item') { if (S.d.items.length >= 60) throw new Error('That\'s the limit of 60 items'); S.d.items.push({ n: $('#itn').value.trim() || 'Item', q: 1, t: $('#itt').value.trim() }); changed(); } else if (f.dataset.f === 'join') go('#c=' + (await ask(db.rpc('join_campaign', { join_code: $('#code').value })))); else go('#c=' + (await ask(db.rpc('create_campaign', { campaign_name: $('#cname').value })))); } finally { btn.disabled = false; } }); });
document.addEventListener('input', e => { const t = e.target; if (t.id === 'shopfind') { ui.shopFind = t.value; const c = t.selectionStart; $('#shop').innerHTML = shop(derive(S.d, R)); $('#shopfind').focus(); try { $('#shopfind').setSelectionRange(c, c); } catch { /* not supported on this input type */ } } else if (t.id === 'find') { ui.find = t.value; $('#body').innerHTML = body(); } else if (t.id === 'notes') { S.notes = t.value; S.noteDirty = true; changed(false); } else if (t.dataset.t && /^(name|real|covers)$/.test(t.dataset.t)) { if (t.dataset.t === 'name') S.name = t.value; else S.d[t.dataset.t] = t.value; changed(false); } });
document.addEventListener('change', e => {
  const t = e.target, d = S.d, f = t.dataset.c || t.dataset.t; if (t.id === 'camp' && d) { const to = t.value || null; return run(async () => { try { if (!(await flush())) throw new Error('Wait until the sheet has saved'); const rows = await ask(db.from('characters').update({ campaign_id: to }).eq('id', S.id).select('id')); if (!rows.length) throw new Error('That didn\'t work. Reload the page'); S.cid = to; toast(to ? 'Moved into the campaign' : 'Taken out of the campaign'); } finally { draw(true); } }); } if (t.dataset.as && d) { assign(d, +t.dataset.as, +t.value); return changed(); } if (!f || !d || /^(real|covers)$/.test(f)) return;
  if (f === 'name') { if (!S.name.trim()) S.name = 'Agent'; } else if (f === 'skillset') { const keep = clean({ ...d, skillset: t.value, specs: [], feats: [], skills: [], hpRoll: 0, hpRolled: 0 }, R), x = derive(keep, R); if (!x.freeKits.includes(keep.kit)) keep.kit = t.value === 'Tech Operative' ? 'Hacking rig' : x.freeKits[0]; S.d = keep; }
  else if (f === 'cl') d.cl = +t.value; else if (f === 'hpRoll') d.hpRoll = t.value ? Math.min(36, Math.max(3, Math.round(+t.value) || 3)) : 0; 
  else if (f === 'kit') { d.kit = t.value; d.kits = d.kits.filter(k => k !== t.value); } else if (t.dataset.c) d[f] = t.checked ? [...d[f], t.value] : d[f].filter(v => v !== t.value); else d[f] = t.value;
  changed();
});

/* Routing and login */
async function route() {
  if (!me) return login(); if (S.at === 'agent' && (dirty || busy) && !S.stale) await flush(); dirty = false; clearTimeout(timer);
  const m = location.hash.match(/^#([cae])=([0-9a-f-]{36})$/);
  try { if (!m) await home(); else if (m[1] === 'c') await campaign(m[2]); else await agent(m[2], m[1] === 'e'); } catch (e) { show(`${top('')}<main><h1>That didn't load</h1><p style="margin:12px 0">${esc(e.message)}</p>${b('retry', 1, 'Try again', 'go')}</main>`); }
}
A.retry = route;
addEventListener('hashchange', route);
addEventListener('focus', () => { if (S.at === 'camp' && !ui.give) campaign(S.id, true).catch(() => {}); });
async function enter(user) {
  if (me?.id === user?.id) return; if (!user) { me = null; S = {}; return login(); }
  me = { id: user.id, name: 'Agent' }; try { me = (await ask(db.from('profiles').select('id, name, avatar_url').eq('id', user.id).maybeSingle())) || me; } catch { /* the name is cosmetic */ }
  const j = sessionStorage.getItem('join'); if (j) { sessionStorage.removeItem('join'); try { history.replaceState(null, '', '/#c=' + (await ask(db.rpc('join_campaign', { join_code: j })))); } catch (e) { toast(e.message); } }
  await route();
}
(async () => {
  const q = new URLSearchParams(location.search), err = q.get('error_description'); if (q.get('join')) sessionStorage.setItem('join', q.get('join').slice(0, 20));
  try { R = await (await fetch('/rules.json')).json(); } catch { $('#app').innerHTML = '<p class="wait">The rules didn\'t load. Refresh the page to try again.</p>'; return; }
  const { data } = await db.auth.getSession(); if (location.search) history.replaceState(null, '', '/' + location.hash);
  if (data.session) await enter(data.session.user); else login(err);
  // Supabase warns against awaiting its own calls inside this callback, so the work is pushed out of it.
  db.auth.onAuthStateChange((ev, s) => { if (ev === 'SIGNED_OUT' || ev === 'SIGNED_IN') setTimeout(() => enter(s?.user)); });
})();
