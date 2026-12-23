// The game on the site: the station first, then missions, alone or with friends. Agents belong to the station, not to anyone's tabletop sheet.
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';
import { play } from './main.js';
import { base } from './base.js';

const db = window.supabase?.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { flowType: 'pkce' } }), keep = (k, v) => { try { return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch { return null; } }, wait = document.getElementById('wait');
const broken = e => { console.error(e); wait.hidden = false; wait.textContent = 'The game didn’t load. Refresh the page to try again.'; }, opening = () => { wait.hidden = false; wait.textContent = 'Opening the file…'; };

// Messages between players, over a private channel that only this mission's players can use
async function wire(mission) {
  const net = { on: null, up: false, send: q => { if (net.up) channel.send({ type: 'broadcast', event: 'm', payload: q }); }, save: q => { db.rpc('save_game', { mid: mission.id, new_ep: q.ep, new_state: q }).then(({ error }) => { if (error) console.warn('Save failed:', error.message); }); }, load: async () => { const { data, error } = await db.from('game_missions').select('state').eq('id', mission.id).single(); if (error) throw error; return data.state; }, close: () => { setTimeout(() => { net.up = false; db.removeChannel(channel); }, 600); } };
  await db.realtime.setAuth(); const channel = db.channel('game:' + mission.id, { config: { private: true, broadcast: { self: false } } }).on('broadcast', { event: 'm' }, ({ payload }) => net.on?.(payload));
  await new Promise((ok, no) => { const late = setTimeout(() => no(Error('timeout')), 12000); channel.subscribe((s, e) => { net.up = s === 'SUBSCRIBED'; if (net.up) { clearTimeout(late); ok(); } else if (e) console.warn(s, e.message); }); }); return net;
}

async function open() {
  const ready = await fetch(new URL('starters.json', import.meta.url)).then(r => r.json()), { data } = db ? await db.auth.getSession() : { data: {} }, user = data?.session?.user || null; let mem = null;
  const store = { load: () => { try { return JSON.parse(keep('dz-station')); } catch { return mem; } }, save: s => { mem = s; keep('dz-station', JSON.stringify(s)); } }, box = document.createElement('section'); document.body.append(box); wait.hidden = true;
  // Everyone's agents are called r, i, b and so on at home, so in company they carry their owner's id as well
  const enter = async (fn, args, first, { own, intel, leave }) => {
    try {
      const { data: rows, error } = await db.rpc(fn, args); if (error) return error.message + '.'; const [m] = rows; keep('dz-mission', m.code); online.code = m.code; let net; try { net = await wire(m); } catch (e) { console.error(e); return 'Couldn’t reach the other players. Check your connection and try again.'; }
      const { data: me } = await db.from('profiles').select('name').eq('id', user.id).single(), k = own.sheet.id, tag = '@' + user.id; own.sheet = { ...own.sheet, id: k + tag, name: (me?.name || own.sheet.name).slice(0, 24) }; history.replaceState(null, '', '?m=' + m.code); leave(); opening(); online.note = '';
      const back = (over, learned) => { net.close(); const r = over?.report; st.home(r ? { ...over, report: { ...r, fates: r.fates.map(f => ({ ...f, id: f.id?.endsWith(tag) ? f.id.slice(0, -tag.length) : null })) } } : {}, learned || {}, [k]); };
      await play({ id: user.id, net, first, code: m.code, sheet: own.sheet, own, nightly: { goal: 'folder', heat: 0 }, intel, home: back, leave: () => { location.href = '/game/'; } }); addEventListener('pagehide', () => { net.up = false; }); return '';
    } catch (e) { broken(e); return ''; }
  };
  const online = db ? { user, code: (new URLSearchParams(location.search).get('m') || keep('dz-mission') || '').slice(0, 12), note: '',
    login: async () => { const m = new URLSearchParams(location.search).get('m'); if (m) keep('dz-mission', m); const { error } = await db.auth.signInWithOAuth({ provider: 'discord', options: { redirectTo: location.origin + '/game/' } }); if (error) { online.note = error.message; st.show(); } },
    start: o => enter('start_game', {}, true, o), join: o => (o.code?.trim() ? enter('join_game', { join_code: o.code.trim() }, false, o) : 'Type the code from whoever started the mission.') } : null;
  const st = base({ box, ready, store, online, go: ({ goal, team, intel, heat }) => { opening(); play({ ...(team.length < 2 ? { sheet: team[0].sheet, own: team[0] } : { team }), nightly: { goal, heat }, intel, home: (over, learned) => st.home(over, learned) }).catch(broken); } });
  if (new URLSearchParams(location.search).get('m')) st.show('missions');
}
open().catch(broken);
