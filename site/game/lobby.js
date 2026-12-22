// Before the mission: log in, choose an agent, then start or join. The rest happens in main.js.
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';
import { play } from './main.js';
import { agentOf } from './agents.js';
import { choose } from './squad.js';

const $ = i => document.getElementById(i), db = window.supabase?.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { flowType: 'pkce' } }), trouble = t => { $('trouble').textContent = t || ''; }, keep = (k, v) => { try { return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch { return null; } };
const broken = e => { console.error(e); $('wait').hidden = false; $('wait').textContent = 'The game didn’t load. Refresh the page to try again.'; };
let user = null, agents = [];

// Messages between players, over a private channel that only this mission's players can use
async function wire(mission) {
  const net = { on: null, up: false, send: q => { if (net.up) channel.send({ type: 'broadcast', event: 'm', payload: q }); }, save: q => { db.rpc('save_game', { mid: mission.id, new_ep: q.ep, new_state: q }).then(({ error }) => { if (error) console.warn('Save failed:', error.message); }); }, load: async () => { const { data, error } = await db.from('game_missions').select('state').eq('id', mission.id).single(); if (error) throw error; return data.state; } };
  await db.realtime.setAuth(); const channel = db.channel('game:' + mission.id, { config: { private: true, broadcast: { self: false } } }).on('broadcast', { event: 'm' }, ({ payload }) => net.on?.(payload));
  await new Promise((ok, no) => { const late = setTimeout(() => no(Error('timeout')), 12000); channel.subscribe((s, e) => { net.up = s === 'SUBSCRIBED'; if (net.up) { clearTimeout(late); ok(); } else if (e) console.warn(s, e.message); }); }); return net;
}
const chosen = () => agents[+(document.querySelector('#agents input:checked')?.value || -1)] || null;
const leave = () => { location.href = '/game/'; };
// Alone, you bring one to four agents and control them all
const key = a => a.id || a.sheet.name, solo = () => {
  if (!agents.length) { $('lobby').hidden = true; return play({ leave }).catch(broken); } const box = document.createElement('div'), main = $('lobby').querySelector('main'), last = (keep('dz-squad') || '').split('|'), had = agents.map((a, i) => i).filter(i => last.includes(key(agents[i]))).sort((x, y) => last.indexOf(key(agents[x])) - last.indexOf(key(agents[y]))), one = agents.indexOf(chosen());
  const back = () => { box.remove(); main.hidden = false; }; main.hidden = true; $('lobby').append(box); $('lobby').scrollTop = 0; choose(box, agents, { back, note: user ? '' : 'Log in to bring agents from your sheets.', had: had.length ? had : [Math.max(0, one)], start: list => { keep('dz-squad', list.map(key).join('|')); $('lobby').hidden = true; play(list.length > 1 ? { team: list, leave } : { sheet: list[0].sheet, own: list[0], leave }).catch(broken); } });
};
async function enter(fn, args, first) {
  trouble(''); const a = chosen(), buttons = $('member').querySelectorAll('button'); buttons.forEach(b => { b.disabled = true; });
  try {
    const { data, error } = await db.rpc(fn, args); if (error) return trouble(error.message + '.'); const [m] = data; keep('dz-mission', m.code); keep('dz-agent', a?.id || a?.sheet.name || ''); let net; try { net = await wire(m); } catch (e) { console.error(e); return trouble('Couldn’t reach the other players. Check your connection and try again.'); }
    history.replaceState(null, '', '?m=' + m.code); $('lobby').hidden = true; const { data: me } = await db.from('profiles').select('name').eq('id', user.id).single(); const started = await play({ id: user.id, net, first, leave, code: m.code, ...(a ? { sheet: a.sheet, own: a } : { name: me?.name || 'Agent' }) }); window.addEventListener('pagehide', () => { net.up = false; }); return started;
  } catch (e) { broken(e); } finally { buttons.forEach(b => { b.disabled = false; }); }
}
async function open() {
  const ready = await fetch(new URL('starters.json', import.meta.url)).then(r => r.json()).catch(() => []); $('wait').hidden = true; $('lobby').hidden = false; const { data } = db ? await db.auth.getSession() : { data: {} }; user = data?.session?.user || null; $('guest').hidden = !!user; $('member').hidden = !user; $('login').hidden = !db; if (!db) trouble('The login didn’t load. You can still play alone.'); if (!user) { agents = ready; return show(); }
  const [R, { data: rows, error }] = await Promise.all([fetch('/rules.json').then(r => r.json()), db.from('characters').select('id, codename, data').eq('owner_id', user.id).order('created_at')]); if (error) trouble('Your agents didn’t load. You can still play as the Infiltrator.');
  for (const c of rows || []) { try { agents.push({ id: c.id, ...agentOf(c.data, c.codename, R) }); } catch (e) { console.warn('Couldn’t read', c.codename, e); } }
  agents.push(...ready); show();
  $('code').value = (new URLSearchParams(location.search).get('m') || keep('dz-mission') || '').slice(0, 12);
}
function show() {
  const last = keep('dz-agent'), pick = agents.findIndex(a => (a.id || a.sheet.name) === last), row = (v, n, t, on) => { const l = document.createElement('label'), i = document.createElement('input'), s = document.createElement('span'), k = document.createElement('small'); l.className = 'who'; Object.assign(i, { type: 'radio', name: 'agent', value: v, checked: on }); s.append(Object.assign(document.createElement('b'), { textContent: n })); k.textContent = t; s.append(k); l.append(i, s); return l; };
  $('agents').append(...agents.map((a, i) => row(i, a.sheet.name, `${a.id ? '' : 'Ready-made. '}${a.sheet.cls}, Clearance Level ${a.sheet.cl}. HP ${a.sheet.hp}, AC ${a.sheet.ac}, Stealth ${a.sheet.stealth < 0 ? '−' : '+'}${Math.abs(a.sheet.stealth)}`, i === Math.max(0, pick))));
}
$('login').onclick = async () => { const m = new URLSearchParams(location.search).get('m'); if (m) keep('dz-mission', m); const { error } = await db.auth.signInWithOAuth({ provider: 'discord', options: { redirectTo: location.origin + '/game/' } }); if (error) trouble(error.message); };
$('solo1').onclick = $('solo2').onclick = solo; $('start').onclick = () => enter('start_game', {}, true); $('member').onsubmit = e => { e.preventDefault(); if (!$('code').value.trim()) return trouble('Type the code from whoever started the mission.'); enter('join_game', { join_code: $('code').value }, false); };
open().catch(broken);
