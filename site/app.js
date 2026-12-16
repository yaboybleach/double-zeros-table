import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { AB, SKILL, COST, MANEUVERS, SKILLSETS, VARIANT, clean, derive, card, sign, rollStats, rollHp, total, assign, hurt, heal, CONDITIONS, MEDALS } from './rules.js';
const $ = q => document.querySelector(q), esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`);
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { flowType: 'pkce' } });
let R, me = null, S = {}, turn = 0; // S: what the current screen shows. turn: drops answers that arrive after you've moved on.
const ui = { page: 1, card: null, find: '', open: {}, shop: 'Weapons', shopFind: '', shopMine: true };
const die = n => { const a = new Uint32Array(1), lim = Math.floor(2 ** 32 / n) * n; do crypto.getRandomValues(a); while (a[0] >= lim); return 1 + (a[0] % n); };
const toast = t => { const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (e.hidden = true), 3500); };
const ask = async q => { const { data, error } = await q; if (error) throw new Error(/fetch|network/i.test(error.message) ? "Can't reach the server. Check your connection" : error.message); return data; };
const go = h => { if ((location.hash || '#') === h) route(); else location.hash = h; };
const b = (a, v, t, c = '', x = '') => `<button type="button" id="b-${esc(a + '-' + v).replace(/[^\w-]/g, '')}" data-a="${a}" data-x="${esc(v)}" class="${c}" ${x}>${t}</button>`;
const opts = (l, v) => l.map(([k, t]) => `<option value="${esc(k)}" ${k == v ? 'selected' : ''}>${esc(t)}</option>`).join('');
const show = (h, keep) => { const id = document.activeElement?.id, y = scrollY; $('#app').innerHTML = h; if (keep) { scrollTo(0, y); if (id) document.getElementById(id)?.focus({ preventScroll: true }); } else scrollTo(0, 0); };
const top = (left, right = '') => `<header><a href="#" style="color:inherit;text-decoration:none"><b>Double Zeros</b></a>${left}<span class="sp row">${right}${me.avatar_url ? `<img src="${esc(me.avatar_url)}" alt="">` : ''}<small>${esc(me.name)}</small>${me.guest ? b('in', 2, 'Log in', 'txt') : b('out', 1, 'Log out', 'txt')}</span></header>`;

/* Guest drafts: agents built without an account. They live in this browser until the player logs in, then move to their account. */
const GUEST = { id: 'guest', name: 'Guest', guest: true }, KEY = 'dz-drafts', cutNotes = t => (typeof t === 'string' ? t.slice(0, 19000) : '');
const drafts = { all() { try { const o = JSON.parse(localStorage.getItem(KEY)); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch { return {}; } }, write(o) { try { if (Object.keys(o).length) localStorage.setItem(KEY, JSON.stringify(o)); else localStorage.removeItem(KEY); } catch { throw new Error('This browser is blocking storage, so drafts can\'t be saved. Log in to build an agent'); } }, put(id, c) { const o = this.all(); o[id] = c; this.write(o); }, drop(id) { const o = this.all(); delete o[id]; this.write(o); } };
const draftList = () => Object.entries(drafts.all()).filter(([id, c]) => /^[0-9a-f-]{36}$/.test(id) && c && typeof c === 'object').map(([id, c]) => ({ id, codename: typeof c.name === 'string' ? c.name.slice(0, 60) : 'Agent', data: c.data, notes: cutNotes(c.notes), stamp: c.stamp, made: c.made }));
async function adopt(cid) {
  const work = async () => { let n = 0, id = null; for (const c of draftList()) {
    const d = clean(c.data, R), row = await ask(db.from('characters').insert({ campaign_id: cid || null, codename: c.codename.trim() || 'Agent', data: { ...d, card: card(d, derive(d, R)) } }).select('id').single());
    drafts.drop(c.id); n++; id = row.id; if (c.notes) await ask(db.from('character_notes').upsert({ character_id: row.id, body: c.notes })); } return { n, id }; };
  return navigator.locks ? navigator.locks.request('dz-adopt', work) : work(); // the lock stops two open tabs from both moving the same draft
}
function lobby() {
  const l = draftList().map(summary), inv = sessionStorage.getItem('join'); S = { at: 'home' };
  show(top('') + `<main><div class="cols" style="margin-top:0"><section><h1>Your agents</h1><div style="margin:12px 0">${l.map(p => agentLine(p, 'saved in this browser', b(p.todo ? 'finish' : 'agent', p.id, p.todo ? 'Finish building' : 'Open file', p.todo ? '' : 'go'))).join('') || '<p>You don\'t have an agent yet.</p>'}<p style="margin-top:14px">${b('new', '', l.length ? 'Create another agent' : 'Create an agent', l.length ? '' : 'go')}</p></div></section>
  <aside><h2>${inv ? 'You\'ve been invited to a campaign' : 'Keep your agents'}</h2><p style="margin:10px 0 14px">${inv ? 'Log in to join it. Agents you built here come with you.' : 'These agents exist only in this browser, and clearing its data deletes them. Log in to move them to your account, play on any device and join a campaign.'}</p>${b('in', 1, 'Log in with Discord', 'go')}</aside></div></main>`);
}

/* Screens */
function login(msg) {
  const inv = sessionStorage.getItem('join');
  show(`<div class="login"><div><h1>Double Zeros</h1><p>${inv ? 'You\'ve been invited to a campaign. Log in to join it.' : 'Run campaigns and keep your agents in one place.'}</p>${b('in', 1, 'Log in with Discord', 'go')}${b('guest', 1, 'Build an agent without logging in')}${msg ? `<p class="bad">${esc(msg)}</p>` : ''}<small>The app gets your Discord name, picture and email. It can't read your messages or servers. Agents you build without logging in move to your account when you do.</small></div>
  <div class="art"><svg viewBox="0 0 400 300" aria-hidden="true"><g fill="none" stroke="#1d1c1a" stroke-width="30"><circle cx="118" cy="150" r="78"/><circle cx="282" cy="150" r="78"/></g><g stroke="#b3281b" stroke-width="7"><path d="M282 34v76M282 190v76M166 150h76M322 150h76"/></g><circle cx="282" cy="150" r="9" fill="#b3281b"/></svg></div></div>`);
}
const summary = c => { const d = clean(c.data, R), x = derive(d, R); return { todo: x.problems.length, id: c.id, owner_id: me.id, campaign_id: c.campaign_id, codename: c.codename, skillset: d.skillset, level: d.cl, hp: x.hp, max_hp: x.max, ac: x.ac }; };
const myAgents = async () => (await ask(db.from('characters').select('id, campaign_id, codename, data').eq('owner_id', me.id).order('created_at'))).map(summary);
const agentLine = (p, sub, btns) => `<div class="li"><div><b>${esc(p.codename)}</b><br><small>${esc([p.skillset, p.level && 'Clearance Level ' + p.level, sub].filter(Boolean).join(', '))}</small></div>${p.max_hp ? `<span>HP ${p.hp} / ${p.max_hp}, AC ${p.ac}</span>` : ''}${btns}</div>`;
async function home() {
  const n = ++turn, [rows, own] = await Promise.all([ask(db.from('campaign_members').select('role, campaigns(id, name)').eq('user_id', me.id).order('joined_at')), myAgents()]); if (n !== turn) return;
  S = { at: 'home' }; const where = p => { const r = rows.find(r => r.campaigns.id === p.campaign_id); return r ? 'in ' + r.campaigns.name : 'not in a campaign'; };
  show(top('') + `<main><div class="cols" style="margin-top:0"><section><h1>Your agents</h1><div style="margin:12px 0 40px">${own.map(p => agentLine(p, where(p), b(p.todo ? 'finish' : 'agent', p.id, p.todo ? 'Finish building' : 'Open file', p.todo ? '' : 'go'))).join('') || '<p>You don\'t have an agent yet. You can build one now and bring it into a campaign later.</p>'}<p style="margin-top:14px">${b('new', '', 'Create an agent', own.length ? '' : 'go')}</p></div>
  <h1>Your campaigns</h1><div style="margin-top:12px">${rows.map(r => `<div class="li"><div><b>${esc(r.campaigns.name)}</b><br><small>${r.role === 'sm' ? 'You are the Spy Master' : 'You are a player'}</small></div>${b('open', r.campaigns.id, 'Open', 'go')}</div>`).join('') || '<p>You\'re not in a campaign yet. Enter a code from your Spy Master, or start your own.</p>'}</div></section>
  <aside><h2>Join a campaign</h2><form data-f="join"><label class="f"><span>Code from your Spy Master</span><input id="code" autocomplete="off" maxlength="20" required></label><p style="margin-top:10px"><button class="go">Join</button></p></form>
  <h2 style="margin-top:32px">Start a campaign</h2><form data-f="make"><label class="f"><span>Campaign name</span><input id="cname" maxlength="80" required></label><p style="margin-top:10px"><button>Start as Spy Master</button></p></form></aside></div></main>`);
}
async function campaign(id, keep) {
  const n = ++turn, [c, members, party, code, lib] = await Promise.all([ask(db.from('campaigns').select('id, name').eq('id', id).maybeSingle()), ask(db.from('campaign_members').select('user_id, role, profiles(name)').eq('campaign_id', id).order('joined_at')), ask(db.rpc('campaign_party', { cid: id })).catch(() => []), ask(db.from('campaign_codes').select('code').eq('campaign_id', id).maybeSingle()), myAgents()]);
  if (n !== turn) return; if (S.id !== id) ui.give = null; if (!c) { toast("That campaign doesn't exist, or you're not in it"); return go('#'); }
  const sm = members.some(m => m.user_id === me.id && m.role === 'sm'), k = code?.code; S = { at: 'camp', id, sm, code: k, name: c.name };
  const players = members.filter(m => m.role !== 'sm'), giving = sm && ui.give;
  const line = (p, mine) => agentLine(p, mine ? '' : p.player, (mine && sm ? b('give', p.id, giving === p.id ? 'Cancel' : 'Give to a player') : '') + (mine && lib.find(a => a.id === p.id)?.todo ? b('finish', p.id, 'Finish building') : mine || sm ? b('agent', p.id, mine ? 'Open file' : 'Read file', mine ? 'go' : '') : '')) + (mine && giving === p.id ? `<div class="todo">${players.length ? `<label class="f" style="margin:0"><span>Who gets ${esc(p.codename)}?</span><select id="to" style="color:var(--ink)">${opts(players.map(m => [m.user_id, m.profiles?.name || 'Player']), '')}</select></label><div class="row" style="margin-top:10px">${b('handover', p.id, 'Give it to them')}${b('handcopy', p.id, 'Give a copy, keep mine')}</div>` : 'No players have joined yet. Share your join code first.'}</div>` : '');
  const free = lib.filter(p => !p.campaign_id), own = party.filter(p => p.owner_id === me.id), rest = party.filter(p => p.owner_id !== me.id);
  const yours = `<div style="margin-bottom:34px"><h2>${sm ? 'Your premades' : 'Your agents'}</h2>${own.map(p => line(p, 1)).join('') || `<p style="margin:10px 0">${sm ? 'Build premade agents here, then give them to players. Players don\'t see them until you do.' : 'You don\'t have an agent here yet.'}</p>`}<p style="margin-top:14px">${b('new', id, sm ? 'Create a premade' : 'Create an agent', own.length || sm ? '' : 'go')}</p>${free.length ? `<h3>Not in a campaign</h3>${free.map(p => agentLine(p, '', b('bring', p.id, 'Bring in'))).join('')}` : ''}</div>`;
  const team = `<div style="margin-bottom:34px"><h2>${sm ? 'Players\' agents' : 'The rest of the team'}</h2>${rest.map(p => line(p)).join('') || `<p style="margin-top:10px">${sm ? 'No agents yet. Share the code, and they\'ll appear here as players create them.' : 'No one else has made an agent yet.'}</p>`}</div>`;
  show(top('') + `<main><h1>${esc(c.name)}</h1><div class="cols"><section>${sm ? team + yours : yours + team}</section>
  <aside>${k ? `<div class="code"><small>Join code</small><b>${esc(k.slice(0, 4))}-${esc(k.slice(4))}</b><div class="row">${b('link', k, 'Copy invite link')}${b('newcode', id, 'New code')}</div></div>` : ''}<h3>People</h3>${members.map(m => `<div class="li"><div>${esc(m.profiles?.name)}<br><small>${m.role === 'sm' ? 'Spy Master' : 'Player'}</small></div>${sm && m.role !== 'sm' ? b('kick', m.user_id, 'Remove', 'txt') : ''}</div>`).join('')}<p style="margin-top:14px">${sm ? b('delcamp', id, 'Delete campaign', 'txt') : b('leave', id, 'Leave campaign', 'txt')}</p></aside></div></main>`, keep);
}
function openSheet(id, o) { S = { at: 'agent', id, status: me.guest ? 'Saved in this browser' : 'Saved', ...o }; ui.find = ''; ui.open = {}; ui.hp = ''; ui.card = null; if (ui.last !== id) ui.page = 1; ui.last = id; draw(); if (ui.toGear) { ui.toGear = false; $('#shop')?.scrollIntoView(); } }
async function agent(id, edit) {
  if (me.guest) { const c = draftList().find(c => c.id === id); if (!c) { toast("That agent isn't in this browser. Log in if it's in your account"); return go('#'); } ++turn; return openSheet(id, { cid: null, mine: true, camps: [], player: '', made: c.made, name: c.codename, d: clean(c.data, R), stamp: c.stamp, notes: c.notes, edit }); }
  const n = ++turn, c = await ask(db.from('characters').select('id, campaign_id, owner_id, codename, data, updated_at, created_at').eq('id', id).maybeSingle()); if (n !== turn) return;
  if (!c) { toast("That sheet doesn't exist, or you can't see it"); return go('#'); }
  const mine = c.owner_id === me.id, [note, camps] = mine ? await Promise.all([ask(db.from('character_notes').select('body').eq('character_id', id).maybeSingle()), ask(db.from('campaign_members').select('role, campaigns(id, name)').eq('user_id', me.id).order('joined_at'))]) : [null, []], player = mine ? me.name : (await ask(db.from('profiles').select('name').eq('id', c.owner_id).maybeSingle()))?.name || 'Player'; if (n !== turn) return;
  openSheet(id, { cid: c.campaign_id, mine, camps, player, made: c.created_at, name: c.codename, d: clean(c.data, R), stamp: c.updated_at, notes: note?.body || '', edit: mine && edit });
}
function draw(keep) {
  const was = $('#stamp')?.textContent; show(S.edit ? builder() : sheet(), keep); drawCard();
  const now = $('#stamp'); if (keep && now && was === 'Pending' && now.textContent === 'Cleared') now.classList.add('hit');
}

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
  if (me.guest) {
    const old = drafts.all()[s.id]; busy = false;
    if (!old || old.stamp !== s.stamp) { s.stale = true; return setStatus('This sheet was changed in another tab. Reload the page to continue'); }
    try { const stamp = crypto.randomUUID(); drafts.put(s.id, { ...old, name: s.name, data: s.d, notes: s.notes, stamp }); s.stamp = stamp; setStatus('Saved in this browser'); } catch { dirty = true; setStatus('Not saved. This browser is blocking storage'); timer = setTimeout(save, 4000); }
    return;
  }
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
  for (const { n, w, hit, prof, stat, mod: sm, dmg } of x.weapons) e('Combat', 'Weapons', n, `${sign(hit)} to hit, ${dmg}`, '', `${w.Class}. ${stat} ${sign(sm)}${prof ? `, proficiency +${x.pb}` : ', not proficient'}.<br>` + kv({ Damage: dmg + (/^\d/.test(dmg) ? `. ${stat} is included. Double the dice, not the modifier, on a vital hit${/firearm|Rifle|Heavy/.test(w.Class) ? ', and triple them on a headshot' : ''}` : /unarmed/.test(dmg) ? `. An unarmed strike deals ${d.feats.includes('Iron Fist') ? '1d6' : 1} ${sign(sm)}` : ''), Range: w.Range !== '—' && `${w.Range} yards. Disadvantage past the first number, no hits past the second`, Mag: w.Mag && `${w.Mag} attacks before you reload` }) + w.Properties.split(/[,.] /).map(p => R.prop[p] || R.prop[p + ' (garrote)'] ? `<br><b>${p}:</b> ${R.prop[p] || R.prop[p + ' (garrote)']}.` : `<br>${p}.`).join(''));
  for (const [n, t] of Object.entries(R.act)) e('Combat', 'Actions, one per turn', n, '', '', t + '.');
  for (const [n, t] of Object.entries(R.bonus)) e('Combat', 'Bonus actions, one per turn', n, '', '', t);
  for (const [n, t] of Object.entries(R.react)) e('Combat', 'Reactions, one per round', n, '', '', t);
  for (const [n, t] of Object.entries(R.cond)) e('Combat', 'Conditions', n, '', '', t);
  for (const p of [true, false]) for (const n of Object.keys(SKILL)) if (x.prof.has(n) === p) e('Skills', p ? 'Proficient skills' : 'Other skills', n, AB[SKILL[n]] + (x.expert.has(n) ? ', expertise' : ''), `<b>${sign(x.skill(n))}</b>`, `${R.skill[n]}<br><b>Bonus:</b> ${AB[SKILL[n]]} ${sign(x.m[SKILL[n]])}${p ? `, proficiency +${x.pb * (x.expert.has(n) ? 2 : 1)}` : ', not proficient'}.`);
  for (const f of x.features) e('Abilities', f.group, f.n, f.uses.length ? '' : 'No limit on uses', f.uses.map(u => counter(u.key, u.max, `left this ${u.per}`)).join(''), f.text + (f.extra ? `<br>Your Clearance Level adds ${f.extra} to its uses per mission.` : ''));
  for (const [n, c] of Object.entries(MANEUVERS)) e('Abilities', `Spycraft maneuvers, ${x.spLeft} of ${x.sp} points left`, n, `${c} point${c > 1 ? 's' : ''}`, S.mine ? b('spend', n, 'Spend ' + c, '', x.spLeft < c ? 'disabled' : '') : '', R.spy[n]);
  for (const k of x.kits) e('Gear', 'Kits', k.n, `${k.stat} check${k.prof ? '' : ', not proficient'}`, `<b>${sign(k.mod)}</b>${k.max ? counter(k.key, k.max, 'charges') : ''}`, kv({ Use: R.kit[k.n].Use, Charges: R.kit[k.n].Charges }));
  if (x.medkit) e('Gear', 'Kits', 'MedKit', `Heals ${x.medHeal} HP per charge`, counter('medkit', 10, 'charges'), kv(R.med));
  for (const n of d.gadgets) { const g = R.gadget[n], u = parseInt(g.Uses, 10); e('Gear', 'Gadgets', n, u ? '' : 'Unlimited use', u ? counter('gadget/' + n, u, 'left') : '', g.Effect + '.<br>Gadget saves use DC 13 unless the gadget says otherwise.'); }
  if (d.armor) e('Gear', 'Armor and special gear', d.armor, `${R.armor[d.armor].Class} armor`, '', kv({ AC: R.armor[d.armor].AC, Properties: R.armor[d.armor].Properties }));
  if (d.shield) e('Gear', 'Armor and special gear', 'Riot shield', '+2 AC', '', R.armor['Riot shield'].Properties + '.');
  for (const n of d.special) e('Gear', 'Armor and special gear', n, '', '', R.special[n].Effect + '.');
  const L = R.load[d.variant]; e('Gear', 'Loadout', `${x.tier}, ${d.variant}`, `${x.mags} of ${x.caps.m} spare magazines left`, S.mine ? b('mag', 1, 'Use a mag', '', x.mags ? '' : 'disabled') + b('mag', -1, 'Undo', 'txt', d.state.mags ? '' : 'disabled') : '', kv({ Traits: L.Traits, 'Changes from base': L['Changes from base'] }) + `<br>Holds ${x.caps.w} weapons, ${x.caps.g} gadgets and ${x.caps.s} special gear.`);
  for (const [n, t] of [['Agency badge', 'Grants your Clearance Level.'], ['Team cellphone', 'Unencrypted communication.'], ['First aid kit', "Each use stops bleeding as an action. It can't heal HP or stabilize a downed agent: that needs a MedKit."], ['Agency briefcase', 'Stores mission items and looks professional.'], ['Impounded car', '<b>Speed</b> +0, <b>Handling</b> +1, <b>Durability</b> 25, <b>AC</b> 12, 4 seats. Blends in anywhere.'], ['Handheld radio', 'Puts you on the comm net, but enemies with the right gear can hack it or listen in. Calling on it takes an action.']]) e('Gear', 'Standard issue', n, '', n === 'First aid kit' ? counter('firstaid', 3, 'uses') : '', t);
  AB.forEach((a, i) => e('Profile', 'Stats', a, `Score ${x.st[i]}, modifier ${sign(x.m[i])}, save ${sign(x.saves[i])}`, '', `${x.saveProf.includes(i) ? `Your save includes +${x.pb} proficiency.` : 'You aren\'t proficient in this save.'}<br><b>Skills:</b> ${Object.keys(SKILL).filter(s => SKILL[s] === i).join(', ')}.`));
  for (const [n, s, t] of [['Hit points', x.max, `${C.p.HP}. HP comes back from a MedKit, a long rest, or abilities that say so.`], ['Armor Class', x.ac, d.armor ? `${d.armor}: ${R.armor[d.armor].AC}.` : '10 + DEX, no armor.'], ['Downed HP', x.ac, 'Equal to your AC. At 0 HP you fall unconscious with this many temporary HP, and you die when they run out.'], ['Speed', x.speed + ' yards', '5 yards, plus 5 for every 2 DEX above 10. Heavy armor takes off 5.'], ['Initiative', sign(x.init), 'd20 + DEX. Ties go to the higher DEX, then to the agent.'], ['Proficiency bonus', '+' + x.pb, 'Added to the skills, saves, kits and weapons you\'re proficient with.']]) e('Profile', 'Numbers', n, '', `<b>${s}</b>`, t);
  for (const k of ['Armor', 'Weapons', 'Kits']) e('Profile', 'Proficiencies', k, '', '', C.p[k] + '.');
  return out;
}
const item = i => { const o = ui.open[i.k]; return `<div class="it"><div class="r"><button type="button" class="inf" id="i-${esc(i.k.replace(/\W/g, ''))}" data-a="inf" data-x="${esc(i.k)}" aria-expanded="${!!o}"><span>${i.n}</span>${i.s ? `<small>${i.s}</small>` : ''}</button>${i.bt}</div>${o ? `<div class="det">${i.d}</div>` : ''}</div>`; };

/* The personnel file */
// Any name on the file opens an index card with what it does. Cards come from entries(), so they always match the rules.
let pg = 1; // which page is being drawn, so the same name on two pages gets two ids
const nm = (t, n, label) => `<button type="button" class="nm" id="n-${pg}${esc(t + n).replace(/\W/g, '')}" data-a="card" data-x="${esc(t + '|' + n)}">${label ?? n}</button>`;
const box = (on, act, x, label) => (S.mine && act ? `<button type="button" class="ck" id="c-${esc(act + x).replace(/\W/g, '')}" data-a="${act}" data-x="${esc(x)}" role="checkbox" aria-checked="${!!on}" aria-label="${esc(label)}">${on ? '■' : ''}</button>` : `<span class="ck" role="img" aria-label="${esc(label)}: ${on ? 'yes' : 'no'}">${on ? '■' : ''}</span>`);
// Spent uses are crossed off. Pressing an empty ring spends one, pressing a crossed one takes it back.
function rings(left, max, act, key, what) { let h = ''; for (let i = 0; i < max; i++) { const spent = i >= left; h += S.mine ? `<button type="button" class="ring${spent ? ' x' : ''}" id="r-${pg}${esc(act + key + i).replace(/\W/g, '')}" data-a="${act}" data-x="${esc(key + '|' + (spent ? -1 : 1))}" aria-label="${esc(what)}: ${spent ? 'take back' : 'spend'} one">${spent ? '✕' : ''}</button>` : `<span class="ring${spent ? ' x' : ''}">${spent ? '✕' : ''}</span>`; } return `<span class="rings" role="group" aria-label="${esc(what)}, ${left} of ${max} left">${h}</span>`; }
const usesOf = (key, max, what) => rings(Math.max(0, max - (S.d.state.used[key] || 0)), max, 'ring', key, what);
const ink = (f, v, max, ph = '') => (S.mine ? `<input class="ink" id="f-${f.replace(/\W/g, '')}" data-ink="${f}" maxlength="${max}" value="${esc(v)}" placeholder="${esc(ph)}" aria-label="${esc(ph || f)}" autocomplete="off">` : `<span class="ink">${esc(v)}</span>`);
const field = (label, v, span = 1) => `<div class="s${span}"><div class="ln">${v || '&nbsp;'}</div><div class="lbl">${label}</div></div>`;
const badge = () => 1000 + (parseInt(S.id.slice(0, 8), 16) % 9000);
const head = (t, n = '') => `<h2 class="sec">${t}${n ? ` <small>${n}</small>` : ''}</h2>`;

// Everything an agent can do in a fight. A class feature goes under the kind of action its own rules text names.
const KIND = [['bonus', /as a bonus action|\(bonus action\)/i], ['react', /\ba reaction\b/i], ['act', /as an action|use your (attack )?action|after an aim action/i], ['also', /attack|damage|downed|initiative|reload|\bhit\b|\bshot\b|enemy|extra action|smoke|gadget|disable/i]];
const kindOf = t => KIND.find(([, r]) => r.test(t.replace(/<[^>]*>/g, '')))?.[0];
function combat(x) {
  const d = S.d, mine = k => x.features.filter(f => kindOf(f.text) === k).map(f => `<div class="rw own">${nm('Abilities', f.n)}${f.uses.map(u => `<span class="us">${usesOf(u.key, u.max, f.n)}<small>/${u.per}</small></span>`).join('')}</div>`).join(''), std = o => Object.keys(o).map(n => `<div class="rw">${nm('Combat', n)}</div>`).join('');
  const also = mine('also'), gad = d.gadgets.map(n => { const u = parseInt(R.gadget[n].Uses, 10); return `<div class="rw">${nm('Gear', n)}<span>${u ? usesOf('gadget/' + n, u, n) : '<small>unlimited</small>'}</span></div>`; }).join('');
  return `${head('Section III — Combat', 'each turn: action, bonus action, movement · each round: one reaction')}
  <table class="wt"><thead><tr><th>Weapon</th><th>To hit</th><th>Damage</th><th>Range</th><th>Mag</th><th>Properties</th></tr></thead><tbody>${x.weapons.map(({ n, w, hit, dmg }) => `<tr><td>${nm('Combat', n)}</td><td data-l="To hit">${sign(hit)}</td><td data-l="Damage">${dmg}</td><td data-l="Range">${w.Range}</td><td data-l="Mag">${w.Mag || '—'}</td><td>${w.Properties}</td></tr>`).join('') || '<tr><td colspan="6"><small>No weapons drawn from the armory.</small></td></tr>'}</tbody></table>
  <div class="row ammo"><span class="row"><span class="lbl">Spare mags</span>${rings(x.mags, x.caps.m, 'mags', 'm', 'Spare magazines')}</span><span class="row"><span class="lbl">${nm('Gear', 'First aid kit', 'First aid')}</span>${usesOf('firstaid', 3, 'First aid kit')}</span>${x.medkit ? `<span class="row"><span class="lbl">${nm('Gear', 'MedKit')}</span>${usesOf('medkit', 10, 'MedKit')}</span>` : ''}</div>
  <div class="g3"><div><div class="rw th"><span>Actions</span></div>${mine('act')}${std(R.act)}</div><div><div class="rw th"><span>Bonus actions</span></div>${mine('bonus')}${std(R.bonus)}</div>
  <div><div class="rw th"><span>Reactions</span></div>${mine('react')}${std(R.react)}<div class="rw th gap"><span>Gadgets</span><span>Uses</span></div>${gad || '<div class="rw"><small>None carried.</small></div>'}${also ? `<div class="rw th gap"><span>Also in a fight</span></div>${also}` : ''}</div></div>
  <div><div class="rw th"><span>Spycraft maneuvers</span><span>max ${x.sp} at CL${d.cl}</span></div><div class="big">${rings(x.spLeft, x.sp, 'sp', 'sp', 'Spycraft Points')}</div><div class="mans">${[1, 2, 3].map(c => `<p><b>${c} pt</b> ${Object.keys(MANEUVERS).filter(n => MANEUVERS[n] === c).map(n => nm('Abilities', n)).join(' · ')}</p>`).join('')}</div></div>`;
}
function page1(x) {
  pg = 1;
  const d = S.d, s = d.state, mark = x.dead ? 'K.I.A.' : !x.hp ? 'Agent down' : S.mine && x.problems.length ? 'Pending' : d.cl === 10 ? 'Double zero' : 'Confidential', made = new Date(S.made || Date.now());
  const v = [['HP max', x.max, 'Physical only', 'Hit points'], ['HP now', x.hp, s.tmp ? `+${s.tmp} temporary` : 'MedKit or long rest', 'Hit points'], ['Armor Class', x.ac, d.armor || '10 + DEX', 'Armor Class'], ['Downed HP', x.hp ? x.ac : x.downLeft, x.hp ? '= AC when downed' : 'Then it\'s over', 'Downed HP'], ['Speed', x.speed + ' yd', 'Yards per round', 'Speed'], ['Initiative', sign(x.init), 'd20 + DEX', 'Initiative']];
  return `<article class="paper" data-n="1"><div class="top"><div><b class="c00">C00-<span class="f">${badge()}-${d.skillset[0]}</span></b><p>EXEMPT from automatic declassification<br>E.O. 11652, Sec. 5(E)(2) · Detachment ${ink('det', d.det, 24, 'unassigned')}</p></div><div class="stamp${x.hp ? '' : ' dn'}">${mark}</div></div>
  <div class="title"><h1>Agent personnel file</h1><b>DOUBLE ZEROS · FORM 00-1</b></div>
  <div class="g4">${field('Agent name', esc(d.real), 2)}${field('Codename', esc(S.name), 2)}${field('Skillset', d.skillset)}${field('Specialization', d.specs.map(n => nm('Abilities', n)).join(', '))}${field('Clearance Level', d.cl)}${field('Medals', `${MEDALS[d.cl]} (${d.medals} banked)`)}${field('Badge no.', '00-' + badge())}${field('Max loadout', x.maxTier)}${field('Player', esc(S.player), 2)}</div>
  ${head('Section I — Attributes', `■ save = mod + proficiency · proficiency +${x.pb}`)}
  <div class="g6">${AB.map((a, i) => `<div class="cell st">${nm('Profile', a)}<div class="score">${x.st[i]}</div><div class="lbl">Score</div><div class="two"><div><span class="pill o">${sign(x.m[i])}</span><span class="lbl">Mod</span></div><div><span class="pill">${sign(x.saves[i])}</span><span class="lbl">${x.saveProf.includes(i) ? '■ ' : ''}Save</span></div></div></div>`).join('')}</div>
  <small>Evaluation: ${d.method === 'buy' ? 'point buy.' : d.rolls ? `rolled in the app, ${d.rolls.map(total).join(', ')}. ${d.rolled === 1 ? 'First set of rolls.' : `Set ${d.rolled} of rolls.`}` : "entered by hand from the player's own dice."}</small>
  ${head('Section II — Physical condition')}
  <div class="g6">${v.map(([k, val, note, e]) => `<div class="cell vi${k === 'HP now' && x.hp <= x.max / 3 ? ' low' : ''}">${nm('Profile', e, k)}<div class="val">${val}</div><small>${esc(note)}</small></div>`).join('')}</div>
  ${S.mine ? `<div class="row act"><input id="amt" type="number" inputmode="numeric" min="1" max="99" value="${ui.amt || 1}" aria-label="Amount of HP">${b('hp', 'dmg', 'Take damage')}${b('hp', 'heal', 'Heal')}${b('hp', 'tmp', 'Temporary HP')}${s.tmp ? b('notmp', 1, `Clear ${s.tmp} temporary`) : ''}<span class="row sp">${b('wa', 4, '+ Wound 1d4')}${b('wa', 6, '+ Vital 1d6')}</span></div>` : ''}
  <div class="conds line">${CONDITIONS.map(c => `<span>${box(x.conds.has(c), /Bleeding|Downed/.test(c) ? '' : 'cond', c, c)}${nm('Combat', c)}</span>`).join('')}</div>
  ${s.wounds.length ? `<div class="wounds"><div class="wr wh"><span>Wound</span><span>Vital</span><span>Bleed</span><span></span></div>${s.wounds.map((w, i) => `<div class="wr">${S.mine ? `<input class="ink" id="w-${i}" data-wound="${i}" maxlength="40" value="${esc(w.l)}" aria-label="Where wound ${i + 1} is" placeholder="where?">` : `<span class="ink">${esc(w.l)}</span>`}${box(w.v, 'wv', i, 'Vital wound')}${S.mine ? `<input class="ink num" id="wb-${i}" data-bleed="${i}" type="number" min="0" max="6" value="${w.b}" aria-label="Bleed each round">` : `<span class="ink">${w.b}</span>`}${S.mine ? b('wx', i, '✕', 'mini', 'aria-label="Remove this wound"') : ''}</div>`).join('')}${S.mine && x.bleed ? `<div class="row act">${b('bleed', 1, `End of round: bleed ${x.bleed}`, 'go')}${b('patch', 1, x.medkit ? 'MedKit: stop the bleeding' : 'First aid: stop the bleeding')}</div>` : ''}</div>` : ''}
  ${combat(x)}
  ${head('Section IV — Skills', '■ = proficient · ★ = expertise')}
  <div class="skills">${Object.keys(SKILL).map(n => `<div><span class="ck">${x.expert.has(n) ? '★' : x.prof.has(n) ? '■' : ''}</span><span class="bn">${sign(x.skill(n))}</span>${nm('Skills', n)}<b>${AB[SKILL[n]]}</b></div>`).join('')}</div>
  <footer><div class="rel">APPROVED FOR RELEASE DATE: <span class="f">${made.getDate()} ${['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][made.getMonth()]} 1999</span></div><div class="pen">sheet 1 of 2</div></footer></article>`;
}
function page2(x) {
  pg = 2;
  const d = S.d, C = R.cls[d.skillset], feat = n => x.features.find(f => f.n === n), T = [];
  const job = (cl, k, n) => { const f = n && feat(n); T.push(`<div class="tr"><div><b class="cl">CL${cl}</b>${f ? nm('Abilities', n) : `<span class="lbl">${k}</span>`}${f ? f.uses.map(u => `<span class="us">${usesOf(u.key, u.max, n)}<small>/${u.per}</small></span>`).join('') : ''}</div><p>${f ? f.text.replace(/<br>.*/, '').replace(/<[^>]*>/g, '').split('. ').slice(0, 2).join('. ').replace(/:$/, '. Press the name for the list.').replace(/([^.])$/, '$1.') + (f.extra ? ` <small>+${f.extra} from your Clearance Level.</small>` : '') : n === '' ? '' : '&nbsp;'}</p></div>`); };
  C.core.forEach(([l, n]) => job(l, 'Core feature', l <= d.cl ? n : null)); job(3, 'Specialization I', d.specs[0]); job(4, 'Feat', d.feats[0]); job(6, 'Specialization II', d.specs[1]); job(6, 'Feat', d.feats[1]); job(10, 'Feat', d.feats[2]); job(10, 'Capstone', d.cl >= 10 ? C.cap : null);
  const ln = (n, right) => `<div class="rw">${n}<span>${right}</span></div>`, pad = (l, n) => l.concat(Array(Math.max(0, n - l.length)).fill('<div class="rw">&nbsp;</div>')).join('');
  const spec = [...x.kits.map(k => ln(`${nm('Gear', k.n)}<small> ${k.stat} ${sign(k.mod)}${k.n === d.kit ? ', free' : ''}</small>`, k.max ? usesOf(k.key, k.max, k.n) : '<small>unlimited</small>')), ...d.special.map(n => ln(nm('Gear', n), '')), ...(d.shield ? [ln(nm('Gear', 'Riot shield'), '')] : [])];
  return `<article class="paper" data-n="2"><div class="title"><h1 style="font-size:clamp(20px,3.4vw,30px)">Field equipment &amp; tradecraft</h1><div class="stamp sm">Confidential</div></div>
  ${head('Section V — Loadout &amp; requisition')}
  <div class="g4"><div class="s2"><div class="lbl">Tier</div><div class="conds" style="display:flex;gap:18px">${['Light', 'Medium', 'Heavy'].map(t => `<span><span class="ck">${t === x.tier ? '■' : ''}</span>${t}</span>`).join('')}</div></div>${field('Variant', nm('Gear', `${x.tier}, ${d.variant}`, d.variant))}${field('Personal req. pts', `${Math.min(x.spent, x.budget)} of ${x.budget} spent`)}${field('Armor · AC', `${d.armor ? nm('Gear', d.armor) : 'None'} · ${x.ac}`, 2)}${field('Weapons', `${d.weapons.length} of ${x.caps.w}`)}${field('From team pool', x.over ? x.over + ' pts' : 'none')}<div class="s4"><div class="lbl">Standard issue</div><div class="issue">${nm('Gear', 'Agency badge', 'Badge')} · ${nm('Gear', 'Team cellphone', 'Cellphone')} · ${nm('Gear', 'Agency briefcase', 'Briefcase')} · ${nm('Gear', 'Impounded car', 'Car')} · ${nm('Gear', 'Handheld radio', d.special.includes('Secure comms headset') ? 'Radio' : 'Radio (unsecured)')} · Glock 17${d.weapons.includes('Glock 17') ? '' : ' <small>(left in the armory)</small>'} · ${nm('Gear', 'First aid kit', 'First aid')}</div></div></div>
  <div class="g2"><div><div class="rw th"><span>Weapons · gadgets</span><span>In use on page 1</span></div>${pad([...x.weapons.map(w => ln(nm('Combat', w.n), '')), ...d.gadgets.map(n => ln(nm('Gear', n), ''))], 3)}</div><div><div class="rw th"><span>Special gear · toolkits</span><span>Charges</span></div>${pad(spec, 3)}</div></div>
  <div><div class="rw th"><span>Other items carried</span></div>${carried() || '<div class="rw">&nbsp;</div>'}</div>
  ${S.mine ? `<div class="row act">${b('edgear', 1, 'Visit the armory')}</div>` : ''}
  ${head('Section VI — Training record')}<div class="g2 trs">${T.join('')}</div>
  ${head('Section VII — Cover identities &amp; contingencies')}<div class="cv cvh"><span>Alias</span><span>Nationality</span><span>Cover story</span></div>${d.aliases.map((a, i) => `<div class="cv">${ink(`a.${i}`, a.a, 60, 'Alias')}${ink(`n.${i}`, a.n, 40, 'Nationality')}${ink(`s.${i}`, a.s, 400, 'Cover story')}</div>`).join('')}
  <div class="memo"><div class="lbl">Contingencies · contacts · notes ${S.mine ? '<small>(your eyes only)</small>' : ''}</div>${S.mine ? `<textarea id="notes" rows="5" maxlength="19000" aria-label="Notes" placeholder="Contacts, suspicions, things to remember">${esc(S.notes)}</textarea>` : '<p class="redact" aria-label="Redacted"><i></i><i></i><i></i></p><small>Sealed by the agent. Their notes are private.</small>'}</div>
  <footer><div class="rel">REVIEWED BY HANDLER: <span class="f">H.O.</span></div><div class="pen">sheet 2 of 2</div></footer></article>`;
}
function page3(x) {
  pg = 3;
  const all = entries(x), q = ui.find.trim().toLowerCase(), text = i => `${i.n} ${i.s} ${i.g} ${i.d.replace(/<[^>]*>/g, ' ')}`.toLowerCase();
  const l = q ? all.filter(i => text(i).includes(q)).sort((p, r) => r.n.toLowerCase().includes(q) - p.n.toLowerCase().includes(q)).slice(0, 40) : all.filter(i => i.t === 'Combat' && i.g !== 'Weapons' || /^Spycraft/.test(i.g)); let g = '', h = '';
  for (const i of l) { if (!q && i.g !== g) h += `<h3>${g = i.g}</h3>`; h += `<div class="rw">${nm(i.t, i.n)}<small>${i.s}</small></div>`; }
  return `<article class="paper" data-n="3"><div class="title"><h1>Field manual</h1><b>DOUBLE ZEROS · FM 00-7</b></div><input id="find" type="search" value="${esc(ui.find)}" placeholder="Search this whole file" aria-label="Search this whole file" autocomplete="off"><div id="manual">${q ? `<h3>${l.length ? `${l.length} match${l.length > 1 ? 'es' : ''}` : 'Nothing on file'}</h3>` : ''}<div class="man">${h}</div></div><footer><div class="rel">IF FOUND, RETURN TO ANY EMBASSY</div></footer></article>`;
}
function drawCard() {
  let e = $('#card'); if (!ui.card || S.at !== 'agent' || S.edit) { e?.close(); return; }
  const [t, n] = ui.card.split('|'), i = entries(derive(S.d, R)).find(i => i.t === t && i.n === n); if (!i) { ui.card = null; e?.close(); return; }
  if (!e) { e = document.createElement('dialog'); e.id = 'card'; document.body.append(e); e.addEventListener('close', () => { ui.card = null; }); e.addEventListener('click', v => { if (v.target === e) e.close(); }); }
  e.innerHTML = `<div class="idx"><div class="row"><h2>${i.n}</h2>${b('uncard', 1, 'Close', 'txt sp')}</div><small>${i.g}${i.s ? ' · ' + i.s : ''}</small><p>${i.d}</p>${i.bt ? `<div class="row act">${i.bt}</div>` : ''}</div>`; if (!e.open) e.showModal();
}
function sheet() {
  const d = S.d, x = derive(d, R), tabs = [[1, 'Personnel file'], [2, 'Equipment & record'], [3, 'Field manual']];
  return top(tail(), stateLine()) + `<main class="desk"><div class="bar">${S.mine ? `${b('edit', 1, x.problems.length ? `Finish intake, ${x.problems.length} to go` : 'Amend file', x.problems.length ? 'go' : '')}<span class="row">${b('rest', 'short', 'Short rest')}${b('rest', 'long', 'Long rest')}${b('rest', 'phase', 'New phase')}${b('rest', 'mission', 'New mission')}</span>${me.guest ? b('in', 3, 'Log in to keep this agent', 'sp') : `<label class="row sp"><small>Assigned to</small><select id="camp">${opts([['', 'No campaign'], ...S.camps.map(r => [r.campaigns.id, r.campaigns.name])], S.cid || '')}</select></label>`}${S.cid || me.guest ? '' : '<small>Only you can see this file.</small>'}` : `<small>You're reading ${esc(S.player)}'s file. Only they can change it.</small>`}</div>${me.guest ? '<p class="guest">This agent exists only in this browser until you log in.</p>' : ''}
  <div class="folder" data-p="${ui.page}"><div class="ftabs" role="tablist">${tabs.map(([n, t]) => `<button type="button" role="tab" id="p-${n}" data-a="page" data-x="${n}" aria-selected="${ui.page === n}">${t}</button>`).join('')}</div><div class="sheets">${page1(x)}${page2(x)}${page3(x)}</div></div></main>`;
}

/* The builder */
// Every kind of gear, described once: where it's stored on the sheet, its table columns and whether this agent can use it.
const SHOP = {
  Weapons: { key: 'weapons', src: 'weapon', id: 'Weapon', cols: ['Class', 'Stat', 'Damage', 'Range', 'Mag'], ok: (n, x) => x.canUse(n), full: (n, x) => { const w = R.weapon[n]; return w.Properties.split(/[,.] /).map(p => R.prop[p] || R.prop[p + ' (garrote)'] ? `<b>${p}:</b> ${R.prop[p] || R.prop[p + ' (garrote)']}.` : p + '.').join('<br>'); }, slot: x => [x.slots, x.caps.w] },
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
  let no = 0; const sect = (t, n, h) => `<h2 class="sec" style="margin-top:34px">Section ${++no} — ${t}</h2>${n ? `<p style="margin:4px 0 12px"><small>${n}</small></p>` : ''}${h}`;
  const ready = !x.problems.length;
  return top(tail(), stateLine()) + `<main class="desk"><div class="paper intake"><div class="top"><div><b class="c00">C00-<span class="f">${badge()}-${d.skillset[0]}</span></b><p>Complete every section. Press hard, you are making three copies.</p></div><div class="stamp${ready ? ' ok' : ''}" id="stamp">${ready ? 'Cleared' : 'Pending'}</div></div><div class="title"><h1>Candidate intake</h1><b>DOUBLE ZEROS · FORM 00-0</b></div><div class="cols"><section>
  ${sect('Identity', 'Use the name your mother gave you. We already know it.', `<label class="f" style="margin-top:8px"><span>Codename</span><input id="name" data-t="name" maxlength="40" value="${esc(S.name)}"></label><label class="f"><span>Real name</span><input id="real" data-t="real" maxlength="80" value="${esc(d.real)}"></label><div class="lbl" style="margin-top:20px">Cover identities, up to three</div>${d.aliases.map((a, i) => `<div class="cv">${ink(`a.${i}`, a.a, 60, 'Alias')}${ink(`n.${i}`, a.n, 40, 'Nationality')}${ink(`s.${i}`, a.s, 400, 'Cover story')}</div>`).join('')}<small>An alias, a nationality, and a story that survives a few questions.</small>`)}
  ${sect('Skillset', 'What you do when the plan goes wrong.', `<div class="ch">${SKILLSETS.map(s => `<label><input type="radio" name="skillset" id="s-${s.replace(/\W/g, '')}" data-c="skillset" value="${s}" ${s === d.skillset ? 'checked' : ''}><b>${s}</b><small>${R.cls[s].about}</small></label>`).join('')}</div><label class="f"><span>Clearance Level</span><select id="cl" data-t="cl">${opts([...Array(10)].map((_, i) => [i + 1, 'Clearance Level ' + (i + 1)]), d.cl)}</select></label><label class="f"><span>Medals banked</span><input id="medals" data-t="medals" type="number" min="0" max="999" value="${d.medals}"></label>`)}
  ${sect('Stats', `${d.method === 'buy' ? `<b class="${x.points < 0 ? 'bad' : ''}">${x.points} of 27 points left.</b> ` : 'Six rolls of 4d6: 1s are rerolled and the lowest die is dropped. '}Your ${d.skillset} bonus (${C.p['Stat bonus'].split('.')[0]}) is added for you.`, `<div class="row" style="margin-bottom:12px">${b('method', 'buy', 'Point buy', d.method === 'buy' ? 'on' : '')}${b('method', 'rolled', 'Roll for stats', d.method === 'rolled' ? 'on' : '')}</div>${d.method === 'rolled' ? `<div class="row" style="margin-bottom:12px">${b('rollst', 1, d.rolls ? 'Roll again' : 'Roll 4d6 six times', d.rolls ? '' : 'go')}${d.rolls ? b('unroll', 1, 'Enter my own dice instead', 'txt') : '<small>Or use the buttons below to enter dice you rolled yourself.</small>'}</div>${d.rolls ? `<div class="dice">${d.rolls.map(q => `<div><b>${total(q)}</b><small>${q.slice(0, 3).join(' ')} <s>${q[3]}</s></small></div>`).join('')}</div>` : ''}` : ''}
  <div class="ab ed">${AB.map((a, i) => `<div><small>${a}</small><b>${x.st[i]} <small style="display:inline">${sign(x.m[i])}</small></b>${d.rolls ? `<select id="as-${i}" data-as="${i}" aria-label="Roll for ${a}">${opts(d.rolls.map((q, k) => [k, total(q)]), d.pick[i])}</select>` : `<div class="row">${b('st', i + ' -1', '−', '', d.st[i] <= (d.method === 'buy' ? 8 : 3) ? 'disabled' : '')}${b('st', i + ' 1', '+', '', d.st[i] >= (d.method === 'buy' ? 15 : 18) || (d.method === 'buy' && (COST[d.st[i] + 1] ?? 99) - (COST[d.st[i]] ?? 0) > x.points) ? 'disabled' : '')}</div>`}</div>`).join('')}</div>${d.rolls ? '<small>Choose which roll goes to each stat. Picking one that\'s in use swaps the two.</small>' : ''}${x.incs ? `<h3>Stat increases, ${x.incLeft} of ${x.incs * 2} left</h3><div class="row">${AB.map((a, i) => b('inc', i, `${a}${d.inc[i] ? ' +' + d.inc[i] : ''}`, d.inc[i] ? 'on' : '')).join('')}</div><small>Each press adds 1. Pressing again at the limit clears it. No stat goes above 18 this way.</small>` : ''}<h3>Starting HP</h3><div class="row"><b style="font-size:24px">${d.hpRoll || x.baseHp}</b>${b('hpfix', 1, `Take ${x.baseHp}`, d.hpRoll ? '' : 'on')}${b('hprl', 1, `Roll ${x.hpDice}, best of 3`, d.hpRoll ? 'on' : '')}<label class="row"><small>or enter yours</small><input id="hpRoll" data-t="hpRoll" type="number" min="3" max="36" value="${d.hpRoll || ''}" aria-label="Rolled HP" style="width:80px"></label></div>${ui.hp ? `<small>Rolled ${ui.hp}.</small>` : ''}`)}
  ${sect('Skills', `${x.chosen.length} of ${x.picks} chosen.`, `<div class="ch">${x.list.map(n => check('skills', n, x.chosen.includes(n), !x.chosen.includes(n) && x.chosen.length >= x.picks, `${AB[SKILL[n]]} ${sign(x.skill(n))}`, R.skill[n].split('<br>')[0])).join('')}</div>`)}
  ${sect('Training completed', 'Issued with your skillset. Select a name for the details.', x.features.filter(f => f.group === 'Core features' || f.group === 'Capstone').map(f => item({ k: 'b' + f.n, n: f.n, s: '', bt: '', d: f.text })).join(''))}
  ${x.nSpec ? sect('Specialization', `${d.specs.length} of ${x.nSpec} chosen.`, `<div class="ch">${C.specs.map(n => check('specs', n, d.specs.includes(n), !d.specs.includes(n) && d.specs.length >= x.nSpec, '', C.f[n])).join('')}</div>`) : ''}
  ${x.nFeat ? sect('Feats', `${d.feats.length} of ${x.nFeat} chosen.`, `<div class="ch">${C.feats.map(n => check('feats', n, d.feats.includes(n), !d.feats.includes(n) && d.feats.length >= x.nFeat, '', C.f[n])).join('')}</div>`) : ''}
  ${sect('Loadout', `${d.skillset}s can use up to a ${x.maxTier} loadout.`, `<label class="f"><span>Loadout</span><select id="variant" data-t="variant">${opts(Object.entries(VARIANT).map(([k, [t]]) => [k, `${t}: ${k}`]), d.variant)}</select></label><p style="margin-top:6px"><small>${R.load[d.variant].Traits}. Holds ${x.caps.w} weapons, ${x.caps.m} spare mags, ${x.caps.g} gadgets and ${x.caps.s} special gear.</small></p>`)}
  ${sect('Armory', 'Sign for what you take. Bring back what you can. Select a name for the details.', `<label class="f" style="margin-bottom:14px"><span>Free kit</span><select id="kit" data-t="kit">${opts([['', 'Choose one'], ...x.freeKits.map(k => [k, k])], d.kit)}</select></label><div id="shop">${shop(x)}</div>`)}
  <p style="margin-top:44px">${b('del', S.id, 'Shred this file', 'txt')}</p></section>
  <aside><div class="lbl">Assessment</div><h2 class="f" style="font-size:26px;margin:4px 0">${esc(S.name)}</h2><div class="vit"><div><small>HP</small><b>${x.max}</b></div><div><small>AC</small><b>${x.ac}</b></div><div><small>Speed</small><b>${x.speed} yd</b></div></div><h3>Inventory</h3>${inventory(x)}<p style="margin-top:12px">Requisition: <b>${x.spent} of ${x.budget}</b> points</p>${x.over ? `<small>${x.over} over your own budget. Agree with your team to take ${x.over === 1 ? 'it' : 'them'} from the shared pool.</small>` : ''}${x.problems.length ? `<div class="todo"><b>Still to sort out</b><ul>${x.problems.map(p => `<li>${esc(p)}</li>`).join('')}</ul></div>` : '<p class="good" style="margin:12px 0 0">Cleared for field duty.</p>'}<p style="margin-top:14px">${b('done', 1, ready ? 'Open personnel file' : 'Preview the file', ready ? 'go' : '')}</p></aside></div></div></main>`;
}

/* Actions */
const sure = (t, yes) => confirm(t) && yes();
const st = () => S.d.state, used = (k, n) => { const u = st().used; u[k] = Math.max(0, (u[k] || 0) + n); if (!u[k]) delete u[k]; changed(); };
const A = {
  guest: async () => { me = GUEST; if (draftList().length) return go('#'); await A.new(''); },
  in: async () => { if (S.at === 'agent') await flush(); const { error } = await db.auth.signInWithOAuth({ provider: 'discord', options: { redirectTo: location.origin + '/' } }); if (error) login(error.message); },
  out: async () => { if (S.at === 'agent' && !(await flush()) && !confirm('Your last change hasn\'t been saved. Log out anyway?')) return; dirty = false; await db.auth.signOut(); },
  open: x => go('#c=' + x), agent: x => go('#a=' + x), finish: x => go('#e=' + x),
  new: async x => { const d = clean({ kit: 'Lockpicking kit' }, R); if (me.guest) { if (draftList().length >= 10) throw new Error('This browser can hold 10 drafts. Log in to make more'); const id = crypto.randomUUID(); drafts.put(id, { name: 'New agent', data: d, notes: '', stamp: id, made: Date.now() }); return go('#e=' + id); } const r = await ask(db.from('characters').insert({ campaign_id: x || null, codename: 'New agent', data: { ...d, card: card(d, derive(d, R)) } }).select('id').single()); go('#e=' + r.id); },
  link: async x => { const u = `${location.origin}/?join=${x}`; try { await navigator.clipboard.writeText(u); toast('Invite link copied'); } catch { prompt('Copy this link', u); } },
  newcode: x => sure('Make a new code? The old code and invite link will stop working.', async () => { await ask(db.rpc('reset_join_code', { cid: x })); await campaign(x, true); }),
  kick: x => sure('Remove this player? They keep their agents, which leave this campaign with them.', async () => { await ask(db.from('campaign_members').delete().eq('campaign_id', S.id).eq('user_id', x)); await campaign(S.id, true); }),
  leave: x => sure('Leave this campaign? You keep your agents, and you\'ll need the code to come back.', async () => { await ask(db.from('campaign_members').delete().eq('campaign_id', x).eq('user_id', me.id)); go('#'); }),
  delcamp: async x => { const t = prompt(`This permanently deletes the campaign. Players keep their agents. Type its name to confirm: ${S.name}`); if (t === null) return; if (t.trim() !== S.name.trim()) return toast("That didn't match, so nothing was deleted"); await ask(db.from('campaigns').delete().eq('id', x)); go('#'); },
  del: x => sure(`Permanently delete ${S.name}? This can't be undone.`, async () => { clearTimeout(timer); dirty = false; const c = S.cid; if (me.guest) drafts.drop(x); else await ask(db.from('characters').delete().eq('id', x)); go(c ? '#c=' + c : '#'); }),
  give: x => { ui.give = ui.give === x ? null : x; return campaign(S.id, true); },
  handover: x => hand(x, false), handcopy: x => hand(x, true),
  bring: async x => { await ask(db.from('characters').update({ campaign_id: S.id }).eq('id', x).select('id')); toast('Your agent is in this campaign now'); await campaign(S.id, true); },
  edit: async () => { if (await flush()) go('#e=' + S.id); }, done: async () => { if (await flush()) go('#a=' + S.id); },
  page: x => { ui.page = +x; draw(true); document.querySelector('.folder')?.scrollIntoView({ block: 'start' }); }, card: x => { ui.card = x; drawCard(); }, uncard: () => $('#card').close(),
  ring: x => { const i = x.lastIndexOf('|'); used(x.slice(0, i), +x.slice(i + 1)); }, sp: x => { const s = st(), m = derive(S.d, R).sp; s.sp = Math.min(m, Math.max(0, s.sp + +x.split('|')[1])); changed(); }, mags: x => { st().mags = Math.max(0, st().mags + +x.split('|')[1]); changed(); },
  notmp: () => { const n = st().tmp; st().tmp = 0; toast(`${n} temporary HP cleared`); changed(); },
  cond: x => { const s = st(); s.conds = s.conds.includes(x) ? s.conds.filter(c => c !== x) : [...s.conds, x]; changed(); },
  wa: x => { const s = st(); if (s.wounds.length >= 12) return toast('That\'s a lot of holes. Remove a healed wound first'); const n = die(+x); s.wounds.push({ l: '', v: +x === 6, b: n }); toast(`Bleed 1d${x}: ${n} each round`); changed(); },
  wv: x => { const w = st().wounds[x]; w.v = !w.v; changed(); }, wx: x => { st().wounds.splice(x, 1); changed(); },
  bleed: () => { const n = derive(S.d, R).bleed; hurt(S.d, n, R); toast(`Lost ${n} HP to bleeding`); changed(); },
  patch: () => { const s = st(), kit = derive(S.d, R).medkit; if (!kit) { if ((s.used.firstaid || 0) >= 3) return toast('Your first aid kit is empty'); s.used.firstaid = (s.used.firstaid || 0) + 1; } s.wounds.forEach(w => { w.b = 0; }); toast(kit ? 'Bleeding stopped' : 'Bleeding stopped. One first aid use spent'); changed(); },
  inf: x => { ui.open[x] = !ui.open[x]; draw(true); },
  use: x => used(x, 1), unuse: x => used(x, -1), mag: x => { st().mags = Math.max(0, st().mags + +x); changed(); }, spend: x => { st().sp += MANEUVERS[x]; toast(`${x}: ${MANEUVERS[x]} Spycraft spent`); changed(); },
hp: x => { const n = Math.round(+$('#amt').value); if (!(n > 0 && n < 100)) return toast('Enter an amount from 1 to 99'); ui.amt = n; const was = derive(S.d, R); if (x === 'heal') heal(S.d, n, R); else if (x === 'tmp') st().tmp = Math.max(st().tmp, n); else hurt(S.d, n, R); const now = derive(S.d, R); if (now.dead && !was.dead) toast(`${S.name} is dead`); else if (!now.hp && was.hp) toast(`${S.name} is down, with ${now.downLeft} HP before it's over`); changed(); },
  rest: x => { const s = st(), drop = per => { for (const k in s.used) if (k.endsWith('/' + per)) delete s.used[k]; }; if (x === 'short') s.sp = Math.max(0, Math.min(s.sp, derive(S.d, R).sp) - 1); if (x === 'long' || x === 'mission') { s.sp = 0; s.tmp = 0; } if (x === 'long') { s.hurt = 0; s.down = 0; s.wounds = []; s.conds = s.conds.filter(c => c === 'Captured'); } if (x === 'phase') drop('phase'); if (x === 'mission') { s.used = {}; s.mags = 0; } toast({ short: '1 Spycraft Point regained', long: 'HP and Spycraft restored', phase: 'Per-phase abilities are ready', mission: 'Uses, charges and Spycraft refilled' }[x]); changed(); },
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
document.addEventListener('input', e => { const t = e.target; if (t.id === 'shopfind') { ui.shopFind = t.value; const c = t.selectionStart; $('#shop').innerHTML = shop(derive(S.d, R)); $('#shopfind').focus(); try { $('#shopfind').setSelectionRange(c, c); } catch { /* not supported on this input type */ } } else if (t.id === 'find') { ui.find = t.value; const h = document.createElement('div'); h.innerHTML = page3(derive(S.d, R)); $('#manual').replaceWith(h.querySelector('#manual')); } else if (t.dataset.ink) { const [k, i] = t.dataset.ink.split('.'); if (k === 'det') S.d.det = t.value; else S.d.aliases[i][k] = t.value; changed(false); } else if (t.dataset.wound) { st().wounds[t.dataset.wound].l = t.value; changed(false); } else if (t.id === 'notes') { S.notes = t.value; S.noteDirty = true; changed(false); } else if (t.dataset.t && /^(name|real)$/.test(t.dataset.t)) { if (t.dataset.t === 'name') S.name = t.value; else S.d[t.dataset.t] = t.value; changed(false); } });
document.addEventListener('change', e => {
  const t = e.target, d = S.d, f = t.dataset.c || t.dataset.t; if (t.dataset.bleed && d) { d.state.wounds[t.dataset.bleed].b = Math.min(6, Math.max(0, Math.round(+t.value) || 0)); return changed(); } if (t.id === 'camp' && d) { const to = t.value || null; return run(async () => { try { if (!(await flush())) throw new Error('Wait until the sheet has saved'); const rows = await ask(db.from('characters').update({ campaign_id: to }).eq('id', S.id).select('id')); if (!rows.length) throw new Error('That didn\'t work. Reload the page'); S.cid = to; toast(to ? 'Moved into the campaign' : 'Taken out of the campaign'); } finally { draw(true); } }); } if (t.dataset.as && d) { assign(d, +t.dataset.as, +t.value); return changed(); } if (!f || !d || f === 'real') return;
  if (f === 'name') { if (!S.name.trim()) S.name = 'Agent'; } else if (f === 'skillset') { const keep = clean({ ...d, skillset: t.value, specs: [], feats: [], skills: [], hpRoll: 0, hpRolled: 0 }, R), x = derive(keep, R); if (!x.freeKits.includes(keep.kit)) keep.kit = t.value === 'Tech Operative' ? 'Hacking rig' : x.freeKits[0]; S.d = keep; }
  else if (f === 'cl') d.cl = +t.value; else if (f === 'medals') d.medals = Math.min(999, Math.max(0, Math.round(+t.value) || 0)); else if (f === 'hpRoll') d.hpRoll = t.value ? Math.min(36, Math.max(3, Math.round(+t.value) || 3)) : 0; 
  else if (f === 'kit') { d.kit = t.value; d.kits = d.kits.filter(k => k !== t.value); } else if (t.dataset.c) d[f] = t.checked ? [...d[f], t.value] : d[f].filter(v => v !== t.value); else d[f] = t.value;
  changed();
});

/* Routing and login */
async function route() {
  if (!me) return login(); if (S.at === 'agent' && (dirty || busy) && !S.stale) await flush(); dirty = false; clearTimeout(timer);
  const m = location.hash.match(/^#([cae])=([0-9a-f-]{36})$/);
  if (me.guest) { if (!m) return lobby(); if (m[1] === 'c') return login('Log in to open that campaign'); } try { if (!m) await home(); else if (m[1] === 'c') await campaign(m[2]); else await agent(m[2], m[1] === 'e'); } catch (e) { show(`${top('')}<main><h1>That didn't load</h1><p style="margin:12px 0">${esc(e.message)}</p>${b('retry', 1, 'Try again', 'go')}</main>`); }
}
A.retry = route;
addEventListener('hashchange', route);
addEventListener('focus', () => { if (S.at === 'camp' && !ui.give) campaign(S.id, true).catch(() => {}); });
async function enter(user) {
  if (me?.id === user?.id || (!user && me?.guest)) return; if (me?.guest && S.at === 'agent') await flush(); if (me?.id === user?.id) return; if (!user) { me = null; S = {}; return login(); }
  me = { id: user.id, name: 'Agent' }; try { me = (await ask(db.from('profiles').select('id, name, avatar_url').eq('id', user.id).maybeSingle())) || me; } catch { /* the name is cosmetic */ }
  S = {}; let cid = null; const j = sessionStorage.getItem('join'); if (j) { sessionStorage.removeItem('join'); try { cid = await ask(db.rpc('join_campaign', { join_code: j })); history.replaceState(null, '', '/#c=' + cid); } catch (e) { toast(e.message); } }
  if (draftList().length) try { const { n, id } = await adopt(cid); if (n) { if (!cid) history.replaceState(null, '', n === 1 ? '/#a=' + id : '/'); toast(n === 1 ? 'Your agent is saved to your account' : `${n} agents are saved to your account`); } } catch (e) { toast(`Some agents are still only in this browser. ${e.message}`); }
  await route();
}
(async () => {
  const q = new URLSearchParams(location.search), err = q.get('error_description'); if (q.get('join')) sessionStorage.setItem('join', q.get('join').slice(0, 20));
  try { R = await (await fetch('/rules.json')).json(); } catch { $('#app').innerHTML = '<p class="wait">The rules didn\'t load. Refresh the page to try again.</p>'; return; }
  const { data } = await db.auth.getSession(); if (location.search) history.replaceState(null, '', '/' + location.hash);
  if (data.session) await enter(data.session.user); else if (!err && !sessionStorage.getItem('join') && draftList().length) { me = GUEST; await route(); } else login(err);
  // Supabase warns against awaiting its own calls inside this callback, so the work is pushed out of it.
  db.auth.onAuthStateChange((ev, s) => { if (ev === 'SIGNED_OUT' || ev === 'SIGNED_IN') setTimeout(() => enter(s?.user)); });
})();
