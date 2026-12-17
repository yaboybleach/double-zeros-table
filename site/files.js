// Handouts and secret lines, in one window that opens from any screen. The database decides who gets what. A draft or someone else's secret never reaches a player's browser.
import { $, esc, b, db, ask, toast, S, me, confirmBox } from './app.js';
import { state, act, rpc, kept, fill, viewer, P, repaint } from './live.js';
import { readPicture } from './map.js';
const F = { tab: 'h', id: null, agent: null, make: false }, bodies = new Map(), urls = new Map(), val = id => $('#' + id)?.value.trim() || '', cid = () => S.cid || S.id;
const mineOf = t => t.party.filter(p => p.owner_id === viewer()), lines = t => (t.sm ? t.party.filter(p => p.owner_id !== me.id) : mineOf(t)), name = (t, id) => t.party.find(p => p.id === id)?.codename || 'an agent who left';
const fresh = (t, id) => t.whispers.filter(w => w.from_sm !== t.sm && !w.seen && (!id || w.character_id === id)).length, unread = t => (t.sm ? [] : t.handouts.filter(h => !h.readers.includes(viewer())));
export const news = t => { const n = fresh(t), u = unread(t); return n ? (t.sm ? `Secret message from ${name(t, t.whispers.filter(w => !w.from_sm && !w.seen).at(-1).character_id)}` : 'You have a secret message') : u.length ? `New handout: ${u[0].title}` : ''; };

/* In the table panel */
export function strip(t) {
  const u = unread(t), n = fresh(t), from = n && t.whispers.filter(w => w.from_sm !== t.sm && !w.seen).at(-1);
  return (n ? `<div class="call"><p>${t.sm ? `<b>${esc(name(t, from.character_id))}</b> sent you a secret message` : `A secret message${lines(t).length > 1 ? ` for <b>${esc(name(t, from.character_id))}</b>` : ''}. Only you and the Spy Master can see it`}</p>${b('fxLine', from.character_id, 'Read it', 'go')}</div>` : '')
    + u.slice(0, 2).map(h => `<div class="call"><p>${h.to_all ? 'New handout' : 'For your eyes only'}: <b>${esc(h.title)}</b></p>${b('fxRead', h.id, 'Open', 'go')}</div>`).join('');
}
export const button = t => (t.sm || t.handouts.length || lines(t).length ? b('fxOpen', 1, 'Handouts and secrets') : '');

/* The window */
export function paintFiles(t) { const e = $('#files'); if (e?.open && t) { fill(e.firstChild, view(t)); const q = e.querySelector('.talk'), k = q && F.agent + t.whispers.length; if (q && F.at !== k) { q.scrollTop = q.scrollHeight; F.at = k; } hear(t); } }
function pop() { let e = $('#files'); if (!e) { e = document.createElement('dialog'); e.id = 'files'; e.setAttribute('aria-label', 'Handouts and secrets'); e.innerHTML = '<div class="idx"></div>'; document.body.append(e); e.addEventListener('click', v => { if (v.target === e) e.close(); }); } F.at = null; if (!e.open) e.showModal(); P.open = false; repaint(); paintFiles(state()); }
let hearing = null;
function hear(t) { if (F.tab === 's' && F.agent && !S.as && fresh(t, F.agent) && hearing !== F.agent) { hearing = F.agent; act(() => rpc('heard', { chid: F.agent })).catch(() => {}).finally(() => { hearing = null; }); } }
function view(t) {
  const l = lines(t), n = fresh(t), u = unread(t).length; if (F.tab === 's' && !l.some(p => p.id === F.agent)) F.agent = l[0]?.id || null;
  return `<div class="row"><div class="mtabs" role="tablist">${b('fxTab', 'h', `Handouts${u ? ` (${u} new)` : ''}`, F.tab === 'h' ? 'on' : '', `role="tab" aria-selected="${F.tab === 'h'}"`)}${l.length ? b('fxTab', 's', `Secret ${t.sm ? 'lines' : 'line'}${n ? ` (${n} new)` : ''}`, F.tab === 's' ? 'on' : '', `role="tab" aria-selected="${F.tab === 's'}"`) : ''}</div>${b('fxNo', 1, 'Close', 'txt sp')}</div>${F.tab === 's' ? talk(t, l) : F.id && t.handouts.some(h => h.id === F.id) ? one(t, t.handouts.find(h => h.id === F.id)) : list(t)}`;
}
const who = (t, h) => (h.hidden ? 'Draft. Only you see it' : h.to_all ? 'Everyone has it' : t.sm ? `Only ${h.to.map(i => name(t, i)).join(', ') || 'nobody now'}` : 'Only you have it');
function list(t) {
  return `${t.handouts.map(h => `<button type="button" class="hd1" id="b-hd-${h.id}" data-a="fxRead" data-x="${h.id}"><b>${esc(h.title)}</b><small>${!t.sm && !h.readers.includes(viewer()) ? '<span class="say">New.</span> ' : ''}${esc(who(t, h))}${h.img ? '. Has a picture' : ''}</small></button>`).join('') || `<p>${t.sm ? 'Nothing here yet. Write a dossier, an intercepted note or a briefing, add a photo if you like, and hand it out when the moment comes.' : 'Nothing yet. Dossiers, photos and notes from your Spy Master appear here.'}</p>`}
  ${t.sm ? F.make ? `<form data-f="fxnew"><label class="f"><span>Title</span><input id="fx-t" maxlength="80" required></label><label class="f"><span>Text</span><textarea id="fx-b" rows="6" maxlength="8000"></textarea></label><label class="f"><span>Picture, if any</span><input id="fx-i" type="file" accept="image/*"></label>${F.file ? `<small>Using ${esc(F.file.name)}</small>` : ''}<div class="row act"><button class="go">Save as a draft</button>${b('fxMake', '', 'Cancel', 'txt')}</div></form>` : `<div class="row act">${b('fxMake', 1, 'New handout', 'go')}</div>` : ''}`;
}
function one(t, h) {
  const k = h.id + h.v, body = bodies.get(k); if (body === undefined) load(h, k); if (h.img && !urls.has(h.img)) picture(h.img); const url = urls.get(h.img), left = t.party.filter(p => p.owner_id !== me.id && !h.to.includes(p.id));
  const read = h.readers.map(u => t.party.find(p => p.owner_id === u)?.player || 'a player');
  return `<div class="row">${b('fxBack', 1, 'All handouts', 'txt')}<small class="sp">${esc(who(t, h))}${t.sm && read.length ? `. Read by ${esc(read.join(', '))}` : ''}</small></div>
  ${t.sm && F.edit ? `<form data-f="fxedit"><label class="f"><span>Title</span><input id="fx-et" maxlength="80" required value="${esc(h.title)}"></label><label class="f"><span>Text</span><textarea id="fx-eb" rows="10" maxlength="8000">${esc(body || '')}</textarea></label><div class="row act"><button class="go">Save changes</button>${b('fxEdit', '', 'Cancel', 'txt')}</div></form>`
    : `<article class="doc"><h2>${esc(h.title)}</h2>${h.img ? url ? `<img src="${url}" alt="Picture: ${esc(h.title)}">` : `<p><small>${urls.has(h.img) ? 'The picture didn\'t load. Close this and open it again.' : 'Loading the picture…'}</small></p>` : ''}${body === undefined || body === null ? '<p><small>Loading…</small></p>' : `<div class="txt0">${esc(body)}</div>`}</article>`}
  ${t.sm && !F.edit ? `${h.to_all && !h.hidden ? '' : `<div><div class="lbl">Give it to</div>${left.length ? `<div class="ticks">${left.map(p => `<label class="chk"><input type="checkbox" id="fg-${p.id}">${esc(p.codename)}</label>`).join('')}</div>` : ''}<div class="row act">${left.length ? b('fxGive', h.id, 'Only those ticked', 'go') : ''}${b('fxAll', h.id, 'Everyone', left.length ? '' : 'go')}</div></div>`}<div class="row act">${b('fxEdit', 1, 'Edit')}${h.hidden ? '' : b('fxTake', h.id, 'Take it back')}${b('fxDel', h.id, 'Delete', 'txt')}</div>` : !t.sm && !h.to_all ? `<div class="row act">${b('fxShow', h.id, 'Show the team')}<small>Until then, nobody else knows you have it.</small></div>` : ''}`;
}
function talk(t, l) {
  const ws = t.whispers.filter(w => w.character_id === F.agent), also = l.filter(p => p.id !== F.agent);
  return `${l.length > 1 ? `<div class="chips">${l.map(p => { const n = fresh(t, p.id); return b('fxLine', p.id, esc(p.codename) + (n ? ` (${n})` : ''), p.id === F.agent ? 'on' : '', `aria-pressed="${p.id === F.agent}"`); }).join('')}</div>` : ''}<small>${t.sm ? `Only you and ${esc(name(t, F.agent))}'s player see this.` : 'Only you and the Spy Master see this.'}</small>
  <div class="talk" role="log" tabindex="0" aria-label="Messages">${ws.map(w => `<div class="${w.from_sm === t.sm ? 'me' : ''}"><small>${w.from_sm ? 'Spy Master' : esc(name(t, w.character_id))}</small><p>${esc(w.body)}</p>${w.from_sm === t.sm && w.id === ws.filter(x => x.from_sm === t.sm).at(-1)?.id ? `<small>${w.seen ? 'Read' : 'Sent'}</small>` : ''}</div>`).join('') || `<p><small>${t.sm ? 'Nothing yet. Tell this agent something the others shouldn\'t know.' : 'Nothing yet. Tell the Spy Master what you\'re really up to.'}</small></p>`}</div>
  <form data-f="fxsay"><textarea id="fx-say" rows="2" maxlength="1000" required aria-label="Secret message" placeholder="${t.sm ? `To ${esc(name(t, F.agent))}` : 'To the Spy Master'}"></textarea>${t.sm && also.length ? `<div class="ticks"><small>Also send to:</small>${also.map(p => `<label class="chk"><input type="checkbox" id="fa-${p.id}">${esc(p.codename)}</label>`).join('')}</div>` : ''}<div class="row act"><button class="go">Send</button></div></form>`;
}
async function load(h, k) { bodies.set(k, null); try { bodies.set(k, (await ask(db.from('handouts').select('body').eq('id', h.id).maybeSingle()))?.body ?? ''); } catch (e) { bodies.delete(k); toast(e.message); return; } paintFiles(state()); }
async function picture(p) { try { urls.set(p, undefined); const f = await ask(db.storage.from('handouts').download(p)); urls.set(p, URL.createObjectURL(f)); } catch { urls.set(p, null); setTimeout(() => urls.delete(p), 4000); } paintFiles(state()); }
const look = async id => { F.tab = 'h'; F.id = id; F.edit = false; pop(); const h = state().handouts.find(h => h.id === id); if (h && !state().sm && !S.as && !h.readers.includes(me.id)) await act(() => rpc('read_handout', { hid: id })); };
const wipe = pre => { for (const k of [...kept.keys()]) if (k.startsWith(pre)) kept.delete(k); const e = $('#files')?.firstChild; if (e) e.was = ''; }, ticked = pre => [...document.querySelectorAll(`#files [id^="${pre}"]:checked`)].map(e => e.id.slice(pre.length));
const gone = h => (h.img ? db.storage.from('handouts').remove([h.img]) : null);
// The browser forgets a chosen file when the window redraws, so it's held here.
document.addEventListener('change', e => { if (e.target.id === 'fx-i') { F.file = e.target.files[0] || null; paintFiles(state()); } });
export const actions = {
  fxOpen: () => { const t = state(); if (fresh(t)) { F.tab = 's'; F.agent = t.whispers.filter(w => w.from_sm !== t.sm && !w.seen).at(-1).character_id; } else F.tab = 'h'; F.id = null; F.edit = false; pop(); }, fxNo: () => $('#files').close(), fxTab: x => { F.tab = x; F.id = null; pop(); }, fxBack: () => { F.id = null; F.edit = false; pop(); }, fxRead: look,
  fxLine: x => { F.tab = 's'; F.agent = x; pop(); }, fxMake: x => { F.make = !!x; F.file = null; wipe('fx-'); pop(); }, fxEdit: x => { F.edit = !!x; wipe('fx-e'); pop(); },
  fxGive: async x => { const agents = ticked('fg-'); if (!agents.length) return toast('Tick who gets it'); await act(() => rpc('give_handout', { hid: x, agents })); wipe('fg-'); repaint(); toast('Handed over. Nobody else was told'); },
  fxAll: async x => { await act(() => rpc('give_handout', { hid: x, agents: null })); toast('Everyone has it'); }, fxTake: async x => { if (await confirmBox('Take this back? It becomes a draft again. Anyone who read it has still read it.', 'Take it back')) { await act(() => rpc('take_back', { hid: x })); } },
  fxDel: async x => { const h = state().handouts.find(h => h.id === x); if (await confirmBox(`Permanently delete ${h.title}?`, 'Delete for good')) { await act(() => ask(db.from('handouts').delete().eq('id', x))); gone(h); F.id = null; pop(); } },
  fxShow: async x => { const h = state().handouts.find(h => h.id === x); if (await confirmBox(`Show the whole team ${h.title}? You can't undo this.`, 'Show them')) await act(() => rpc('share_handout', { hid: x })); },
  f_fxnew: async () => {
    const title = val('fx-t'), body = val('fx-b'), f = F.file, c = cid(); let img = null;
    if (f) { const p = await readPicture(f); img = `${c}/${crypto.randomUUID()}.${p.ext}`; toast('Uploading…'); await ask(db.storage.from('handouts').upload(img, p.blob, { contentType: p.blob.type })); }
    try { const r = await act(() => ask(db.from('handouts').insert({ campaign_id: c, title, body, img }).select('id').single())); F.id = r.id; } catch (e) { gone({ img }); throw e; } F.make = false; F.file = null; wipe('fx-'); pop();
  },
  f_fxedit: async () => { const v = { title: val('fx-et'), body: val('fx-eb') }; await act(() => ask(db.from('handouts').update(v).eq('id', F.id))); F.edit = false; wipe('fx-e'); pop(); },
  f_fxsay: async () => { const txt = val('fx-say'), agents = [F.agent, ...ticked('fa-')]; await act(() => rpc('whisper', { cid: cid(), agents, txt })); wipe('fx-say'); wipe('fa-'); repaint(); $('#fx-say')?.focus(); },
};
