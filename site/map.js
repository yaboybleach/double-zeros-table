// The map screen: floors, walls, doors, lights, fog, tokens and the tools to make them. One square is one yard.
// What a player's token can see is worked out in vision.js. The database does the same sums before it sends anyone a token.
import { sideOpen, $, esc, b, opts, ask, db, toast, go, S, R, me, confirmBox, show, top } from './app.js';
import { prep, view, light, clear, step, route } from './vision.js';
import { findGrid } from './grid.js';
import { clean, derive } from './rules.js';
import { table, poke } from './live.js';
let M = {}, turn = 0, cv, cx, raf = 0, pics = new Map();
const id = () => crypto.randomUUID(), fl = () => M.map.floors[M.f], at = (x, y) => y * M.map.w + x, inMap = (x, y) => x >= 0 && y >= 0 && x < M.map.w && y < M.map.h, sel = () => M.tokens.find(t => t.id === M.sel), own = t => M.eyes.includes(t?.id) && t.mine;
const COLORS = [['#e4dcc6', 'Paper'], ['#1d1c1a', 'Ink'], ['#9a968c', 'Concrete'], ['#8a6a3f', 'Wood'], ['#7d9460', 'Grass'], ['#6f93a8', 'Water'], ['#a8554d', 'Carpet'], ['#f5f2ea', 'White']], TOK = [['#23457a', 'Blue'], ['#a8261f', 'Red'], ['#2c6335', 'Green'], ['#7a4b8c', 'Purple'], ['#b06a14', 'Orange'], ['#4a4740', 'Gray']];
const TOOLS = { play: 'Play', draw: 'Draw', walls: 'Walls', light: 'Light', fog: 'Fog', floors: 'Floors', setup: 'Setup' };
const KINDS = { draw: [['room', 'Room'], ['rect', 'Box'], ['oval', 'Oval'], ['line', 'Line'], ['pen', 'Pen'], ['text', 'Label'], ['pick', 'Select'], ['erase', 'Erase']], walls: [['wall', 'Wall'], ['door', 'Door'], ['window', 'Window'], ['low', 'Low cover'], ['box', 'Obstacle'], ['pick', 'Select'], ['erase', 'Erase']], light: [['lamp', 'Add a light'], ['pick', 'Select'], ['erase', 'Erase']], fog: [['1', 'Hide'], ['2', 'Always show'], ['0', 'Automatic']], floors: [['1', 'Open to below'], ['0', 'Solid floor'], ['stairs', 'Stairs up']] };
const HELP = { room: 'Drag a room. It comes with a floor and four walls.', rect: 'Drag a box.', oval: 'Drag an oval.', line: 'Drag a line.', pen: 'Draw freehand.', text: 'Tap where the label goes.', wall: 'Drag a wall. Walls block sight, light and movement.', door: 'Drag a door, right over a wall if you like. Shut doors block sight.', window: 'Drag a window. You can see through it but not walk through.', low: 'Drag low cover. It blocks nothing, so cover is your call.', box: 'Drag an obstacle, such as a crate or a pillar. No one sees or walks through it.', pick: 'Tap something to change it.', erase: 'Tap or drag over what should go.', lamp: 'Tap where the light goes.' };
const FOGH = { 1: 'Paint what stays hidden, even from tokens that could see it.', 2: 'Paint what everyone sees, with no token needed.', 0: 'Paint what tokens uncover by themselves.' }, FLH = { 1: 'Paint where there\'s no floor, so people see down.', 0: 'Paint floor to stand on.', stairs: 'Tap squares that lead to the floor above.' };

/* Opening and staying in touch */
export async function mapScreen(cid) {
  const n = ++turn, [c, role, chars] = await Promise.all([ask(db.from('campaigns').select('id, name').eq('id', cid).maybeSingle()), ask(db.from('campaign_members').select('role').eq('campaign_id', cid).eq('user_id', me.id).maybeSingle()), ask(db.from('characters').select('id, owner_id, codename, data').eq('campaign_id', cid).order('created_at'))]);
  if (n !== turn) return false; if (!c || !role) { toast("That campaign doesn't exist, or you're not in it"); go('#'); return false; }
  const boss = role.role === 'sm', stats = {}; for (const q of chars) { const d = clean(q.data, R); stats[q.id] = { speed: derive(d, R).speed, nv: d.special.includes('Night-vision goggles') }; }
  M = { cid, boss, stats, list: [], map: null, tokens: [], eyes: [], seen: {}, key: null, f: 0, z: 0, tool: 'play', kind: { draw: 'room', walls: 'wall', light: 'lamp', fog: '1', floors: '1' }, snap: 1, color: '#9a968c', size: 1, lr: 4, ld: 8, undo: [], as: null, mid: null };
  if (boss) { await list(); let was; try { was = sessionStorage.getItem('dz-map'); } catch { /* storage is blocked */ } M.mid = (M.list.find(m => m.id === was) || M.list.find(m => m.live) || M.list[0])?.id || null; }
  await sync(true); if (n !== turn) return false;
  const mine = boss ? [] : chars.filter(q => q.owner_id === me.id), here = mine.find(q => M.tokens.some(t => t.character_id === q.id));
  return Object.assign(() => { // app.js sets S first, then this draws
    show('<div class="mapv"><div class="mhead">' + top(`<a href="#c=${cid}" title="${esc(c.name)}">Back to campaign</a>`, `<small class="wide">${esc(c.name)}</small>`) + `<div id="mtop" class="mbar"></div></div><div class="mapx"><div id="mbar" class="mbar"></div><aside id="mysheet" class="paper" aria-label="Your sheet" hidden></aside><div class="stage"><canvas id="cv" tabindex="0" aria-label="Map. Select a token, then use the arrow keys to move it"></canvas><div id="mnone"></div><div class="zoom">${b('mZoom', 1.3, '+', '', 'aria-label="Zoom in"')}${b('mZoom', 0.77, '−', '', 'aria-label="Zoom out"')}${b('mFit', 1, 'Fit')}</div></div><div id="msel" class="mbar low"></div></div></div>`);
    cv = $('#cv'); cx = cv.getContext('2d'); wire(); new ResizeObserver(() => { if (cv?.isConnected) { size(); } }).observe(cv.parentElement); size(); if (!boss && mineFirst()) center(); bars(); redraw();
  }, { mine, pick: (here || mine[0])?.id }); // whose sheet can open beside the map
}
const mineFirst = () => { const t = M.tokens.find(own); if (t && !sel()) { M.sel = t.id; M.f = t.f; } return t; };
const list = async () => { M.list = await ask(db.from('maps').select('id, name, live').eq('campaign_id', M.cid).order('created_at')); };
export async function sync(first) {
  if (!M.cid || (!first && S.at !== 'map')) return; const m = M; if (m.busy) { m.again = true; return; } m.busy = true;
  try {
    if (m.boss && !m.mid) { m.map = null; m.tokens = []; return; }
    const r = await ask(db.rpc('map_state', { cid: m.cid, mid: m.boss ? m.mid : null, eyes: m.as, have: m.key })); if (m !== M) return;
    if (m.boss && !r.map && m.mid) { m.mid = null; m.map = null; m.tokens = []; await list(); m.mid = m.list[0]?.id || null; m.again = !!m.mid; m.key = null; return; }
    if (!r.map) { m.map = null; m.tokens = []; m.key = null; return; }
    const was = m.map, fresh = !was || was.id !== r.map.id, keep = !fresh && (m.dirty || m.saving || (!r.map.floors) || (r.sm && was.v === r.map.v));
    if (keep) { Object.assign(was, { live: r.map.live, share: r.map.share, locked: r.map.locked, name: r.map.name, doors: r.map.doors }); } else { m.map = r.map; for (const f of m.map.floors) for (const k of ['walls', 'shapes', 'lights', 'stairs']) f[k] ||= []; if (fresh) { m.undo = []; m.pick = null; m.f = Math.min(m.f, m.map.floors.length - 1); m.seen = {}; if (was) { m.sel = null; m.f = 0; m.z = 0; } } }
    if (!m.dirty && !m.saving) m.key = r.map.key; m.tokens = r.tokens; m.eyes = r.eyes; m.fight = r.fight; if (m.f >= m.map.floors.length) m.f = 0; if (m.sel && !sel()) m.sel = m.plan = null;
    for (const s of r.seen) { const a = bucket(s.t, s.f); if (s.bits.length === a.length) for (let i = 0; i < a.length; i++) if (s.bits[i] === '1') a[i] = 1; } if (!r.seen.length && m.eyes.length) m.seen = Object.fromEntries(Object.entries(m.seen).filter(([k]) => m.owe?.has(k)));
    stale(); if (!m.boss) { const t = sel(); if (fresh) mineFirst(); else if (t && own(t) && t.f !== m.was?.[t.id]) m.f = t.f; } m.was = Object.fromEntries(m.tokens.map(t => [t.id, t.f])); if (fresh && cv?.isConnected) { fit(); if (!m.boss && sel()) center(); }
  } finally { m.busy = false; if (m === M && S.at === 'map') { bars(); redraw(); } if (m.again) { m.again = false; sync(first); } }
}
const bucket = (t, f) => { const k = t + ' ' + f, n = M.map.w * M.map.h; if (M.seen[k]?.length !== n) M.seen[k] = new Uint8Array(n); return M.seen[k]; };
const stale = () => { M.geo = null; M.vis = new Map(); M.mask = null; };
const geo = () => (M.geo ||= prep(M.map, M.tokens));
// What one token sees of one floor. It's remembered, and the memory is sent off a moment later.
function eye(t, f) {
  const k = t.id + ' ' + f; let v = M.vis.get(k); if (v) return v; v = view(geo(), t, f); M.vis.set(k, v); const s = bucket(t.id, f), fog = M.map.floors[f].fog || ''; let news = false;
  for (let i = 0; i < v.length; i++) if (v[i] && !s[i] && fog[i] !== '1') { s[i] = 1; news = true; } if (news && own(t) && !M.boss) { (M.owe ||= new Set()).add(k); clearTimeout(M.owing); M.owing = setTimeout(tell, 1200); } return v;
}
async function tell() { const m = M; for (const k of [...(m.owe || [])]) { const [t, f] = k.split(' '), s = m.seen[k]; m.owe.delete(k); if (s) await ask(db.rpc('remember', { tid: t, lvl: +f, squares: s.join('') })).catch(() => m.owe.add(k)); } }
const eyes = () => M.tokens.filter(t => M.eyes.includes(t.id));
function levels(f) { const n = M.map.w * M.map.h, out = new Int8Array(n), fog = M.map.floors[f].fog || '', all = eyes().map(t => [eye(t, f), bucket(t.id, f)]); for (let i = 0; i < n; i++) { if (fog[i] === '1') { out[i] = -1; continue; } let v = 0, s = 0; for (const [a, c] of all) { if (a[i] > v) v = a[i]; s |= c[i]; } if (fog[i] === '2') v = Math.max(1, light(geo(), i % M.map.w, Math.floor(i / M.map.w), f)); out[i] = v ? v + 1 : s ? 1 : 0; } return out; } // 0 never seen, 1 seen before, 2 dim, 3 bright

/* Saving what the Spy Master draws */
const snap = () => { M.undo.push(JSON.stringify({ floors: M.map.floors, w: M.map.w, h: M.map.h })); if (M.undo.length > 30) M.undo.shift(); };
function changed() { M.dirty = true; stale(); clearTimeout(M.timer); M.timer = setTimeout(save, 700); bars(); redraw(); }
const edit = f => { snap(); f(fl()); changed(); };
async function save() {
  const m = M; clearTimeout(m.timer); if (!m.dirty || m.saving || !m.map) return; m.saving = true; m.dirty = false;
  try { const rows = await ask(db.from('maps').update({ floors: m.map.floors, w: m.map.w, h: m.map.h }).eq('id', m.map.id).eq('v', m.map.v).select('v')); if (rows.length) m.map.v = rows[0].v; else { toast('This map was changed in another tab, so your last change wasn\'t kept'); m.key = null; m.map.v = -1; m.saving = false; await sync(); } }
  catch (e) { m.dirty = true; toast('The map isn\'t saved. ' + e.message); m.timer = setTimeout(save, 4000); } finally { m.saving = false; if (m === M) bars(); if (m.dirty) { clearTimeout(m.timer); m.timer = setTimeout(save, 1500); } }
}
export async function leaveMap() { if (M.owe?.size) tell(); for (let i = 0; i < 40 && M.saving; i++) await new Promise(r => setTimeout(r, 50)); if (M.dirty) await save(); if (M.dirty && !(await confirmBox('Your last change to the map hasn\'t been saved. Leave anyway?', 'Leave'))) return false; turn++; M = {}; cv = null; return true; }
addEventListener('beforeunload', e => { if (M.dirty || M.saving) e.preventDefault(); });

/* Pictures */
const picture = path => { if (!pics.has(path)) { pics.set(path, null); (async () => { try { pics.set(path, await createImageBitmap(await ask(db.storage.from('maps').download(path)))); redraw(); } catch { pics.delete(path); if (!M.noPic) toast('The map picture didn\'t load. Reopen the map to try again'); M.noPic = true; } })(); } return pics.get(path); };
export async function readPicture(blob) {
  let img; try { img = await createImageBitmap(blob); } catch { throw new Error('That file isn\'t a picture this browser can open. Try PNG, JPG or WebP'); }
  const k = Math.min(1, 4096 / Math.max(img.width, img.height), Math.sqrt(14e6 / (img.width * img.height))), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height);
  const make = (t, q) => new Promise(r => c.toBlob(r, t, q)); let out = await make('image/webp', 0.86); if (out?.type !== 'image/webp') out = await make('image/jpeg', 0.88); if (out.size > 8e6) out = await make(out.type, 0.6); return { bmp: await createImageBitmap(c), blob: out, k, ext: out.type === 'image/webp' ? 'webp' : 'jpg' };
}
const round = n => Math.round(n * 1000) / 1000;
async function takeFile(file) {
  if (!file) return; toast('Reading the file…'); let vtt = null, blob = file;
  if (/\.(dd2vtt|uvtt|df2vtt|json)$/i.test(file.name)) { // Universal VTT: what Dungeondraft and other map makers export, with its walls, doors and lights
    try { vtt = JSON.parse(await file.text()); blob = new Blob([Uint8Array.from(atob(vtt.image.replace(/^data:[^,]*,/, '')), c => c.charCodeAt(0))]); if (!(vtt.resolution.pixels_per_grid > 0)) throw 0; } catch { throw new Error('That isn\'t a map file I can read'); }
  }
  const p = await readPicture(blob), ppg = vtt ? vtt.resolution.pixels_per_grid * p.k : Math.max(16, p.bmp.width / 30);
  M.wiz = { ...p, vtt, cw: ppg, ch: ppg, ox: 0, oy: 0, per: 1, n: 5, square: true, resize: M.map.floors.length === 1, fresh: true }; M.z = 0; if (!vtt) guess(true); startWiz();
}
function startWiz() { M.plan = M.op = null; fit(); bars(); redraw(); }
function guess(quiet) {
  const w = M.wiz, W = Math.min(1500, w.bmp.width), H = Math.min(1500, w.bmp.height), x0 = Math.floor((w.bmp.width - W) / 2), y0 = Math.floor((w.bmp.height - H) / 2), c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(w.bmp, -x0, -y0);
  const r = findGrid(g.getImageData(0, 0, W, H).data, W, H); if (!r || (quiet && !r.sure)) { if (!quiet) toast('No clear grid found. Measure it by dragging over some squares'); return; }
  if (Math.abs(r.cw - r.ch) < r.cw * 0.012) r.cw = r.ch = (r.cw + r.ch) / 2; Object.assign(w, { cw: round(r.cw), ch: round(r.ch), ox: round((r.ox + x0) % r.cw), oy: round((r.oy + y0) % r.ch), square: r.cw === r.ch }); toast(r.sure ? 'Found a printed grid. Check that the red lines sit on it' : 'This is my best guess. Check the red lines');
}
async function useWiz() {
  const w = M.wiz, cw = w.cw / w.per, ch = w.ch / w.per, W = Math.floor((w.bmp.width - w.ox) / cw + 0.1), H = Math.floor((w.bmp.height - w.oy) / ch + 0.1);
  if (w.resize && (W > 150 || H > 150)) throw new Error(`That would be ${W} by ${H} squares. The limit is 150 each way, so make the squares bigger`); if (w.resize && (W < 4 || H < 4)) throw new Error('Those squares are too big for this picture');
  let path = w.path; const old = fl().img?.path; if (w.fresh) { path = `${M.cid}/${id()}.${w.ext}`; toast('Uploading…'); await ask(db.storage.from('maps').upload(path, w.blob, { contentType: w.blob.type })); pics.set(path, w.bmp); }
  snap(); const f = fl(); if (w.resize) size2(W, H); f.img = { path, cw: round(cw), ch: round(ch), ox: round(w.ox), oy: round(w.oy), w: w.bmp.width, h: w.bmp.height }; if (w.fresh) f.open = '';
  if (w.vtt) { const k = w.per, o = w.vtt.resolution.map_origin || { x: 0, y: 0 }, pt = q => [round((q.x - o.x) * k), round((q.y - o.y) * k)], add = (t, p) => f.walls.push({ id: id().slice(0, 8), t, p }); f.walls = []; f.lights = [];
    for (const l of [...(w.vtt.line_of_sight || []), ...(w.vtt.objects_line_of_sight || [])]) for (let i = 1; i < l.length; i++) add('wall', [...pt(l[i - 1]), ...pt(l[i])]);
    for (const q of w.vtt.portals || []) if (q.bounds?.length === 2) { const p = [...pt(q.bounds[0]), ...pt(q.bounds[1])]; cut(f, p); add(q.closed === false ? 'window' : 'door', p); }
    for (const l of (w.vtt.lights || []).slice(0, 60)) { const [x, y] = pt(l.position), r = Math.max(1, Math.round(l.range * k)); f.lights.push({ x: Math.floor(x), y: Math.floor(y), r: Math.max(1, Math.round(r / 2)), d: r }); } }
  if (old && old !== path) { M.undo = []; db.storage.from('maps').remove([old]); } M.wiz = null; M.z = 0; M.tool = 'play'; changed(); await save(); fit(); bars(); redraw(); toast('The map is ready. Add walls under Walls so tokens can\'t see through them'.replace(/^.*$/, t => (w.vtt ? 'The map is ready, with its walls, doors and lights' : t)));
}
// Resizing keeps every painted square where it was.
function size2(W, H) { const { w, h } = M.map; for (const f of M.map.floors) { for (const k of ['open', 'fog']) if (f[k]) { let s = ''; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) s += x < w && y < h ? f[k][y * w + x] || '0' : k === 'open' ? '1' : '0'; f[k] = s; } f.stairs = (f.stairs || []).filter(([x, y]) => x < W && y < H); f.lights = (f.lights || []).filter(l => l.x < W && l.y < H); } M.map.w = W; M.map.h = H; }

/* Drawing the map */
const dpr = () => Math.min(2, devicePixelRatio || 1);
function size() { if (!cv) return; const r = cv.parentElement.getBoundingClientRect(), d = dpr(); if (M.z && !M.auto && r.width > 1) { M.x += (cv.width / d - r.width) / M.z / 2; M.y += (cv.height / d - r.height) / M.z / 2; } cv.width = Math.max(1, Math.round(r.width * d)); cv.height = Math.max(1, Math.round(r.height * d)); if (!M.z || M.auto) fit(); redraw(); }
const extent = () => (M.wiz ? [M.wiz.bmp.width, M.wiz.bmp.height] : M.map ? [M.map.w, M.map.h] : [10, 10]);
function fit() { if (!cv) return; const [w, h] = extent(), W = cv.width / dpr(), H = cv.height / dpr(); if (W < 20 || H < 20) return; M.z = Math.min((W - 24) / w, (H - 24) / h); M.x = w / 2 - W / M.z / 2; M.y = h / 2 - H / M.z / 2; M.auto = true; }
function center(t = sel()) { if (!cv || !t) return; M.auto = false; M.z = Math.max(M.z, 34); M.x = t.x + 0.5 - cv.width / dpr() / M.z / 2; M.y = t.y + 0.5 - cv.height / dpr() / M.z / 2; }
function zoom(k, px = cv.width / dpr() / 2, py = cv.height / dpr() / 2) { const [w] = extent(), lo = Math.min(4, 200 / w), hi = M.wiz ? 12 : 120, z = Math.min(hi, Math.max(lo, M.z * k)), ax = M.x + px / M.z, ay = M.y + py / M.z; M.z = z; M.x = ax - px / z; M.y = ay - py / z; M.auto = false; redraw(); }
export const redraw = () => { if (!raf && cv) raf = requestAnimationFrame(() => { raf = 0; if (cv?.isConnected) paint(); }); };
const INK = '#1d1c1a', RED = '#f0604d';
function shape(g, s) {
  const [a, c, d, e] = s.p; g.lineCap = g.lineJoin = 'round'; g.lineWidth = s.lw || 0.12; g.strokeStyle = s.c; g.fillStyle = s.c; if (s.note) g.globalAlpha *= 0.75; g.beginPath();
  if (s.k === 'rect') { g.rect(Math.min(a, d), Math.min(c, e), Math.abs(d - a), Math.abs(e - c)); s.fill ? g.fill() : g.stroke(); } else if (s.k === 'oval') { g.ellipse((a + d) / 2, (c + e) / 2, Math.abs(d - a) / 2, Math.abs(e - c) / 2, 0, 0, 7); s.fill ? g.fill() : g.stroke(); }
  else if (s.k === 'line') { g.moveTo(a, c); g.lineTo(d, e); g.stroke(); } else if (s.k === 'pen') { g.moveTo(a, c); for (let i = 2; i < s.p.length - 2; i += 2) g.quadraticCurveTo(s.p[i], s.p[i + 1], (s.p[i] + s.p[i + 2]) / 2, (s.p[i + 1] + s.p[i + 3]) / 2); g.lineTo(s.p.at(-2), s.p.at(-1)); g.stroke(); }
  else if (s.k === 'text') { g.font = `600 ${s.s || 0.8}px "IBM Plex Sans", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 0.16; g.strokeStyle = s.c === INK ? '#f3eee2cc' : '#1d1c1acc'; g.strokeText(s.txt, a, c); g.fillText(s.txt, a, c); } if (s.note) g.globalAlpha /= 0.75;
}
function wall(g, q, ink, mark) {
  const [a, c, d, e] = q.p, seg = (w, col, x1 = a, y1 = c, x2 = d, y2 = e) => { g.beginPath(); g.lineWidth = w; g.strokeStyle = col; g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }, thin = Math.max(0.08, 2.5 / M.z); g.lineCap = 'round';
  if (q.t === 'wall') ink ? seg(0.18, INK) : mark && seg(thin, '#ff4fa0');
  else if (q.t === 'window') { if (ink) { seg(0.2, INK); seg(0.09, '#9fc3d6'); } else if (mark) seg(thin, '#4fb4ff'); }
  else if (q.t === 'door') { const o = M.map.doors[q.id], l = Math.hypot(d - a, e - c) || 1; if (o) { seg(0.1, '#8a5a24', a, c, a - (e - c), c + (d - a)); g.globalAlpha *= 0.5; g.setLineDash([0.15, 0.2]); seg(0.05, '#8a5a24'); g.setLineDash([]); g.globalAlpha *= 2; } else { seg(0.26, INK); seg(0.16, q.secret ? '#7a4b8c' : '#c98a3c'); g.beginPath(); g.fillStyle = q.lock ? '#f0604d' : INK; g.arc(a + (d - a) * (l > 1.5 ? 0.85 : 0.75), c + (e - c) * (l > 1.5 ? 0.85 : 0.75), 0.09, 0, 7); g.fill(); } }
  else { const tall = q.t === 'box'; if (ink || mark) { const x = Math.min(a, d), y = Math.min(c, e), w = Math.abs(d - a), h = Math.abs(e - c); g.beginPath(); g.rect(x, y, w, h); if (ink) { g.fillStyle = tall ? '#57524a' : '#b49a6a'; g.fill(); } g.lineWidth = ink ? 0.1 : thin; g.strokeStyle = ink ? INK : tall ? '#ff9a3c' : '#c8e04f'; if (tall) { g.moveTo(x, y); g.lineTo(x + w, y + h); g.moveTo(x + w, y); g.lineTo(x, y + h); } g.stroke(); } }
}
function floor(g, k) {
  const f = M.map.floors[k], { w, h } = M.map, ink = f.ink ?? !f.img; let solid = null;
  if (k > 0 && f.open?.includes('1')) { floor(g, k - 1); g.fillStyle = '#1d1c1a59'; g.fillRect(0, 0, w, h); solid = M.solid?.[k]; if (!solid) { solid = new Path2D(); for (let y = 0; y < h; y++) for (let x = 0, s = -1; x <= w; x++) { const on = x < w && f.open[y * w + x] !== '1'; if (on && s < 0) s = x; if (!on && s >= 0) { solid.rect(s, y, x - s, 1); s = -1; } } } g.save(); g.clip(solid); }
  g.fillStyle = f.img ? '#2a2824' : '#e4dcc6'; g.fillRect(0, 0, w, h); if (f.img) { const i = picture(f.img.path); if (i) g.drawImage(i, -f.img.ox / f.img.cw, -f.img.oy / f.img.ch, f.img.w / f.img.cw, f.img.h / f.img.ch); }
  for (const s of f.shapes) if (s.k !== 'text') shape(g, s);
  if (M.z > 7 && !f.nogrid) { g.beginPath(); for (let x = 0; x <= w; x++) { g.moveTo(x, 0); g.lineTo(x, h); } for (let y = 0; y <= h; y++) { g.moveTo(0, y); g.lineTo(w, y); } g.lineWidth = 1 / M.z; g.strokeStyle = f.img ? '#ffffff30' : '#1d1c1a26'; g.stroke(); }
  if (solid) g.restore(); for (const [x, y] of f.stairs || []) { g.fillStyle = '#1d1c1acc'; g.fillRect(x + 0.08, y + 0.08, 0.84, 0.84); g.fillStyle = '#efe6d0'; for (let i = 0; i < 4; i++) g.fillRect(x + 0.18, y + 0.2 + i * 0.17, 0.2 + i * 0.14, 0.09); }
  if (k === M.f || f.ink !== false) for (const q of f.walls) wall(g, q, ink, plain() && k === M.f && M.tool !== 'play'); for (const s of f.shapes) if (s.k === 'text') shape(g, s);
}
const plain = () => M.boss && !M.as;
// Covers what isn't seen, one pixel a square. On open squares it's the floor below that counts.
function mask() {
  const { w, h } = M.map, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), d = g.createImageData(w, h), set = (i, r, gr, bl, a) => { d.data[i * 4] = r; d.data[i * 4 + 1] = gr; d.data[i * 4 + 2] = bl; d.data[i * 4 + 3] = a; }, lv = []; const below = i => { let k = M.f; while (k > 0 && M.map.floors[k].open?.[i] === '1') k--; return k; };
  for (let i = 0; i < w * h; i++) { const k = below(i); if (!plain()) { const v = (lv[k] ||= levels(k))[i]; set(i, 18, 17, 15, v === 3 ? 0 : v === 2 ? 95 : v === 1 ? 175 : 255); } else { const q = M.map.floors[M.f].fog?.[i]; if (q === '1') set(i, 92, 50, 130, 135); else if (q === '2' && M.tool === 'fog') set(i, 60, 150, 80, 80); else if (M.tool === 'light') { const n = light(geo(), i % w, Math.floor(i / w), M.f); set(i, 10, 10, 25, n === 2 ? 0 : n ? 90 : 165); } } }
  g.putImageData(d, 0, 0); return (M.mask = c);
}
function token(g, t, ghost) {
  const r = 0.4, x = t.x + 0.5, y = t.y + 0.5, up = t.f - M.f; g.save(); if (ghost || t.hidden || up) g.globalAlpha = up ? 0.65 : 0.6; if (t.acting) { g.beginPath(); g.arc(x, y, 0.49, 0, 7); g.lineWidth = 0.09; g.strokeStyle = '#ffd34f'; g.stroke(); }
  g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = t.color; g.fill(); g.lineWidth = t.id === M.sel ? 0.11 : 0.06; if (t.hidden) g.setLineDash([0.14, 0.1]); g.strokeStyle = t.id === M.sel ? '#fff' : '#f3eee2'; g.stroke(); g.setLineDash([]);
  const num = t.name.match(/\d+$/)?.[0] || '', ab = (num ? t.name[0] : t.name.slice(0, 2)) + num; g.fillStyle = '#fff'; g.font = `700 ${ab.length > 2 ? 0.28 : 0.36}px "IBM Plex Sans", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ab, x, y + 0.02);
  if (t.down) { g.beginPath(); g.lineWidth = 0.1; g.strokeStyle = RED; g.moveTo(x - 0.3, y - 0.3); g.lineTo(x + 0.3, y + 0.3); g.moveTo(x + 0.3, y - 0.3); g.lineTo(x - 0.3, y + 0.3); g.stroke(); }
  if (M.z > 26 || t.id === M.sel) { const s = Math.min(0.34, 13 / M.z); g.font = `600 ${s}px "IBM Plex Sans", sans-serif`; const n = t.name + (up ? ` ${up > 0 ? '▲' : '▼'}${Math.abs(up)}` : ''), w = g.measureText(n).width; g.fillStyle = '#1d1c1acc'; g.fillRect(x - w / 2 - 0.06, y + 0.43, w + 0.12, s * 1.25); g.fillStyle = '#fff'; g.fillText(n, x, y + 0.43 + s * 0.66); } g.restore();
}
function paint() {
  const g = cx, d = dpr(); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#12110f'; g.fillRect(0, 0, cv.width, cv.height); if (!M.z || (!M.map && !M.wiz)) return; g.setTransform(M.z * d, 0, 0, M.z * d, -M.x * M.z * d, -M.y * M.z * d);
  if (M.wiz) return paintWiz(g); const { w, h } = M.map; g.save(); g.beginPath(); g.rect(0, 0, w, h); g.clip(); floor(g, M.f);
  if (plain() && M.tool === 'light') for (const l of fl().lights) { g.beginPath(); g.arc(l.x + 0.5, l.y + 0.5, 0.3, 0, 7); g.fillStyle = '#ffd34f'; g.fill(); g.lineWidth = 0.06; g.strokeStyle = INK; g.stroke(); g.beginPath(); g.arc(l.x + 0.5, l.y + 0.5, l.d, 0, 7); g.lineWidth = 1.5 / M.z; g.strokeStyle = '#ffd34f99'; g.stroke(); }
  g.imageSmoothingEnabled = false; g.drawImage(M.mask || mask(), 0, 0, w, h); g.imageSmoothingEnabled = true; g.restore(); g.lineWidth = 2 / M.z; g.strokeStyle = '#4b463d'; g.strokeRect(0, 0, w, h);
  const shown = t => t.f === M.f || (!plain() && Math.abs(t.f - M.f) > 0) || (t.f < M.f && [...Array(M.f - t.f).keys()].every(i => M.map.floors[M.f - i].open?.[at(t.x, t.y)] === '1')); for (const t of M.tokens) if (shown(t) && t.id !== M.sel) token(g, t); const s = sel(); if (s && shown(s)) token(g, s);
  if (M.blast?.at && M.blast.f === M.f) { const [x, y] = M.blast.at, r = M.blast.r; g.fillStyle = '#f0604d55'; for (let v = y - r; v <= y + r; v++) for (let u = x - r; u <= x + r; u++) if (inMap(u, v) && inBlast(u, v, M.f)) g.fillRect(u, v, 1, 1); g.beginPath(); g.arc(x + 0.5, y + 0.5, r + 0.5, 0, 7); g.lineWidth = 2.5 / M.z; g.strokeStyle = RED; g.stroke(); tag(g, x + 0.5, y - r - 0.6, `${r} yd`); }
  const p = M.op?.k === 'tok' ? M.op : M.plan; if (p?.path && s) { const far = p.path.length + (M.fight ? s.moved : 0) > (M.stats[s.character_id]?.speed || 1e9); g.beginPath(); g.moveTo(s.x + 0.5, s.y + 0.5); for (const [x, y] of p.path) g.lineTo(x + 0.5, y + 0.5); g.lineWidth = 0.14; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = far ? RED : '#ffd34f'; g.stroke(); const [x, y] = p.path.at(-1); token(g, { ...s, x, y, acting: false }, true); tag(g, x + 0.5, y - 0.35, `${p.path.length} yd`, far); } else if (p?.to && s) { const [x, y] = p.to; token(g, { ...s, x, y, acting: false }, true); }
  const o = M.op; if (o?.draft) { g.globalAlpha = 0.8; if (o.draft.t) wall(g, o.draft, true, true); else shape(g, o.draft); g.globalAlpha = 1; const [a, c, x, y] = o.draft.p; if (o.draft.k !== 'pen') tag(g, (a + x) / 2, (c + y) / 2, o.draft.k === 'line' || (o.draft.t && !/box|low/.test(o.draft.t)) ? `${round(Math.hypot(x - a, y - c)).toFixed(1).replace('.0', '')} yd` : `${+Math.abs(x - a).toFixed(1)} × ${+Math.abs(y - c).toFixed(1)} yd`); }
  if (o?.box) { g.fillStyle = '#ffffff40'; const [x, y, u, v] = span(o.box); g.fillRect(x, y, u - x + 1, v - y + 1); } const q = picked(); if (q) { const c = q.p ? box4(q.p) : [q.x, q.y, q.x + 1, q.y + 1]; g.setLineDash([5 / M.z, 4 / M.z]); g.lineWidth = 2 / M.z; g.strokeStyle = '#fff'; g.strokeRect(c[0] - 0.2, c[1] - 0.2, c[2] - c[0] + 0.4, c[3] - c[1] + 0.4); g.setLineDash([]); }
}
function tag(g, x, y, t, red) { const s = 14 / M.z; g.font = `700 ${s}px "IBM Plex Sans", sans-serif`; const w = g.measureText(t).width; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = red ? '#a8261f' : '#1d1c1a'; g.fillRect(x - w / 2 - s * 0.4, y - s * 0.75, w + s * 0.8, s * 1.5); g.fillStyle = '#fff'; g.fillText(t, x, y); }
function paintWiz(g) {
  const w = M.wiz, W = w.bmp.width, H = w.bmp.height, cw = w.cw / w.per, ch = w.ch / w.per; g.drawImage(w.bmp, 0, 0); const line = (a, c, big) => { g.beginPath(); for (let x = w.ox; x <= W; x += a) { g.moveTo(x, 0); g.lineTo(x, H); } for (let y = w.oy; y <= H; y += c) { g.moveTo(0, y); g.lineTo(W, y); } g.lineWidth = (big ? 1.6 : 0.7) / M.z; g.strokeStyle = big ? '#ff2d2dd9' : '#ff2d2d80'; g.stroke(); };
  if (w.per > 1 && cw * M.z > 5) line(cw, ch); if (w.cw * M.z > 3) line(w.cw, w.ch, true); const o = M.op; if (o?.measure) { const [x, y, u, v] = o.measure; g.lineWidth = 2.5 / M.z; g.strokeStyle = '#ffd34f'; g.strokeRect(x, y, u - x, v - y); g.fillStyle = '#ffd34f33'; g.fillRect(x, y, u - x, v - y); }
}

/* Pointing at things */
const box4 = p => { let a = 1e9, c = 1e9, d = -1e9, e = -1e9; for (let i = 0; i < p.length; i += 2) { a = Math.min(a, p[i]); d = Math.max(d, p[i]); c = Math.min(c, p[i + 1]); e = Math.max(e, p[i + 1]); } return [a, c, d, e]; }, span = ([a, c, d, e]) => [Math.min(a, d), Math.min(c, e), Math.max(a, d), Math.max(c, e)];
const near = (p, x, y) => { let m = 1e9; for (let i = 0; i + 3 < p.length; i += 2) { const [a, c, d, e] = p.slice(i, i + 4), l = (d - a) ** 2 + (e - c) ** 2, u = l ? Math.max(0, Math.min(1, ((x - a) * (d - a) + (y - c) * (e - c)) / l)) : 0; m = Math.min(m, Math.hypot(a + (d - a) * u - x, c + (e - c) * u - y)); } return m; };
const inBox = (p, x, y) => { const [a, c, d, e] = box4(p); return x >= a && x <= d && y >= c && y <= e; };
function find(x, y, layer = M.tool) {
  const f = fl(), r = Math.max(0.3, 14 / M.z); if (layer === 'light') { const i = f.lights.findIndex(l => Math.hypot(l.x + 0.5 - x, l.y + 0.5 - y) < Math.max(0.6, r)); return i < 0 ? null : { k: 'lights', i }; }
  if (layer === 'walls') { let best = null, m = r; f.walls.forEach((q, i) => { const d = (q.t === 'box' || q.t === 'low') && inBox(q.p, x, y) ? r * 0.9 : near(q.p, x, y) - (q.t === 'door' ? 0.05 : 0); if (d < m) { m = d; best = { k: 'walls', i }; } }); return best; }
  for (let i = f.shapes.length - 1; i >= 0; i--) { const s = f.shapes[i]; if (s.k === 'text' ? Math.hypot(s.p[0] - x, s.p[1] - y) < Math.max(r, 0.7) : /rect|oval/.test(s.k) ? inBox(s.p, x, y) : near(s.p, x, y) < r) return { k: 'shapes', i }; } return null;
}
const picked = () => (M.pick && M.tool !== 'play' && plain() && M.map ? fl()[M.pick.k][M.pick.i] : null);
const point = e => { const r = cv.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top; return { px, py, x: M.x + px / M.z, y: M.y + py / M.z }; }, grid = v => (M.snap ? Math.round(v / M.snap) * M.snap : round(v));
const tokenAt = (x, y) => { const c = M.tokens.filter(t => Math.floor(x) === t.x && Math.floor(y) === t.y); return c.find(t => t.f === M.f) || c[0]; };
const canMove = t => t && (plain() || (!M.as && own(t) && !M.map.locked));
const known = t => { if (plain()) return () => true; const l = (M.lvl ||= {}), k = t.f; if (l.m !== M.vis) { l.m = M.vis; l.a = []; } const a = (l.a[k] ||= levels(k)); return i => a[i] > 0; };
const plan = (t, x, y) => (t.f === M.f && (x !== t.x || y !== t.y) ? route(geo(), t.f, t.x, t.y, x, y, known(t)) : null);
// A blast stops at walls and shut doors, and stays on its own floor.
const inBlast = (x, y, f) => { const q = M.blast; return f === q.f && Math.hypot(x - q.at[0], y - q.at[1]) <= q.r && clear(geo(), q.at[0], q.at[1], f, x, y, f); }, caught = () => (M.blast?.at ? M.tokens.filter(t => inBlast(t.x, t.y, t.f)) : []), blastPick = () => s_('blast', [['', 'Off'], ...[[2, '2 yd, anti-tank'], [3, '3 yd, explosive or smoke'], [5, '5 yd, gas'], [6, '6 yd, fragmentation'], [10, '10 yd, concussion or flashbang']]], M.blast?.r || '', 'Blast') + (M.blast ? `<small>${M.blast.at ? (caught().length ? `Caught: ${esc(caught().map(t => t.name).join(', '))}` : 'No one you can see is in it') : 'Tap where it lands. Only you see this'}</small>` : '');
function paintCells(x, y, u, v) {
  const f = fl(), k = M.tool === 'fog' ? 'fog' : 'open', val = M.kind[M.tool], n = M.map.w * M.map.h; let a = (f[k] || '').padEnd(n, '0').split('');
  if (M.tool === 'floors' && val === 'stairs') { const on = f.stairs.some(([p, q]) => p === x && q === y); if (M.op.put ??= !on) { if (!on) f.stairs.push([x, y]); const a2 = M.map.floors[M.f + 1]; if (a2) { const o = (a2.open || '').padEnd(n, '0').split(''); o[at(x, y)] = '1'; a2.open = o.join(''); } } else f.stairs = f.stairs.filter(([p, q]) => p !== x || q !== y); return; }
  for (let q = Math.max(0, y); q <= Math.min(M.map.h - 1, v); q++) for (let p = Math.max(0, x); p <= Math.min(M.map.w - 1, u); p++) a[at(p, q)] = val; f[k] = a.join('');
}
// A door or window drawn over a wall takes that stretch of wall out.
function cut(f, p) {
  const [a, c, d, e] = p, out = []; for (const q of f.walls) {
    if (q.t !== 'wall') { out.push(q); continue; } const [x, y, u, v] = q.p, l = Math.hypot(u - x, v - y), off = (m, n) => Math.abs((u - x) * (n - y) - (v - y) * (m - x)) / l, on = (m, n) => ((m - x) * (u - x) + (n - y) * (v - y)) / (l * l); if (!l || off(a, c) > 0.12 || off(d, e) > 0.12) { out.push(q); continue; }
    const s = Math.max(0, Math.min(on(a, c), on(d, e))), t = Math.min(1, Math.max(on(a, c), on(d, e))); if (t <= s) { out.push(q); continue; } const pt = k => [round(x + (u - x) * k), round(y + (v - y) * k)]; if (s * l > 0.02) out.push({ ...q, p: [x, y, ...pt(s)] }); if ((1 - t) * l > 0.02) out.push({ ...q, id: id().slice(0, 8), p: [...pt(t), u, v] });
  } f.walls = out;
}
function erase(x, y) { const q = find(x, y); if (!q) return; fl()[q.k].splice(q.i, 1); M.op.did = true; stale(); redraw(); }
function wire() {
  const pts = new Map(); let pinch = null; cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('wheel', e => { e.preventDefault(); const p = point(e); zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), p.px, p.py); }, { passive: false });
  cv.addEventListener('pointerdown', e => {
    if (!M.map && !M.wiz) return; cv.focus({ preventScroll: true }); try { cv.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ } const p = point(e); pts.set(e.pointerId, p);
    if (pts.size === 2) { if (M.op?.snap) { Object.assign(M.map, JSON.parse(M.undo.pop())); stale(); } M.op = null; const [a, c] = [...pts.values()]; pinch = { d: Math.hypot(a.px - c.px, a.py - c.py), x: (a.px + c.px) / 2, y: (a.py + c.py) / 2 }; return redraw(); } if (pts.size > 2) return;
    const pan = { k: 'pan', px: p.px, py: p.py, mx: M.x, my: M.y, x: p.x, y: p.y }; if (e.button > 0 || e.altKey) { M.op = { ...pan, no: true }; return; }
    if (M.wiz) { M.op = M.wiz.measuring ? { k: 'measure', measure: [p.x, p.y, p.x, p.y] } : pan; return; } if (!plain() || M.tool === 'play' || M.tool === 'setup') { const t = M.place ? null : tokenAt(p.x, p.y); M.op = t && canMove(t) && M.tool !== 'setup' ? { ...pan, k: 'tok', id: t.id } : pan; return; }
    const kind = M.kind[M.tool], X = Math.floor(p.x), Y = Math.floor(p.y);
    if (M.tool === 'fog' || M.tool === 'floors') { if (!inMap(X, Y)) { M.op = pan; return; } if (M.tool === 'floors' && kind !== 'stairs' && !M.f) { toast('The ground floor is always solid'); M.op = pan; return; } snap(); if (M.size === 'box' && kind !== 'stairs') M.op = { k: 'cells', snap: true, box: [X, Y, X, Y] }; else { M.op = { k: 'brush', snap: true }; brush(p); } return; }
    if (kind === 'erase') { snap(); M.op = { k: 'erase', snap: true }; return erase(p.x, p.y); } if (kind === 'pick' || kind === 'lamp' || kind === 'text') { M.op = pan; return; }
    const sx = grid(p.x), sy = grid(p.y), q = kind === 'pen' ? [round(p.x), round(p.y)] : [sx, sy, sx, sy]; M.op = { k: 'draft', draft: M.tool === 'walls' ? { t: kind, id: id().slice(0, 8), p: q } : { k: kind === 'room' ? 'rect' : kind, c: M.color, fill: kind === 'room' || M.fill !== false, lw: kind === 'pen' || kind === 'line' ? 0.16 : 0.12, p: q, ...(M.note ? { note: true } : {}) } };
  });
  const brush = p => { const X = Math.floor(p.x), Y = Math.floor(p.y), n = M.kind[M.tool] === 'stairs' ? 0 : (M.size === 'box' ? 0 : (M.size - 1) / 2); if (!inMap(X, Y) || (M.op.lx === X && M.op.ly === Y)) return; const x0 = M.op.lx ?? X, y0 = M.op.ly ?? Y, s = Math.max(1, Math.abs(X - x0), Math.abs(Y - y0)); for (let i = M.op.lx == null ? s : 1; i <= s; i++) { const u = Math.round(x0 + (X - x0) * i / s), v = Math.round(y0 + (Y - y0) * i / s); paintCells(u - n, v - n, u + n, v + n); } M.op.lx = X; M.op.ly = Y; stale(); redraw(); };
  cv.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return; const p = point(e); pts.set(e.pointerId, p); if (pinch && pts.size === 2) { const [a, c] = [...pts.values()], d = Math.hypot(a.px - c.px, a.py - c.py), x = (a.px + c.px) / 2, y = (a.py + c.py) / 2; M.x -= (x - pinch.x) / M.z; M.y -= (y - pinch.y) / M.z; zoom(d / (pinch.d || 1), x, y); pinch = { d, x, y }; return; }
    const o = M.op; if (!o) return; if (o.px !== undefined && Math.hypot(p.px - o.px, p.py - o.py) > 6) o.far = true;
    if (o.k === 'pan' && o.far) { M.auto = false; M.x = o.mx - (p.px - o.px) / M.z; M.y = o.my - (p.py - o.py) / M.z; } else if (o.k === 'tok' && o.far) { if (M.sel !== o.id) { M.sel = o.id; bars(); } M.plan = null; const X = Math.floor(p.x), Y = Math.floor(p.y), t = sel(); if (t && inMap(X, Y) && (o.to?.[0] !== X || o.to?.[1] !== Y)) { o.to = [X, Y]; o.path = plan(t, X, Y); } }
    else if (o.k === 'measure') { o.measure[2] = p.x; o.measure[3] = p.y; } else if (o.k === 'cells') { o.box[2] = Math.floor(p.x); o.box[3] = Math.floor(p.y); } else if (o.k === 'brush') brush(p); else if (o.k === 'erase') erase(p.x, p.y);
    else if (o.k === 'draft') { const q = o.draft.p; if (o.draft.k === 'pen') { if (Math.hypot(p.x - q.at(-2), p.y - q.at(-1)) > 0.12 && q.length < 1600) q.push(round(p.x), round(p.y)); } else { q[2] = grid(p.x); q[3] = grid(p.y); if (e.shiftKey && (o.draft.k === 'line' || o.draft.t)) Math.abs(q[2] - q[0]) > Math.abs(q[3] - q[1]) ? (q[3] = q[1]) : (q[2] = q[0]); } } redraw();
  });
  const end = (e, ok) => {
    const had = pts.delete(e.pointerId); if (pinch) { if (!pts.size) pinch = null; M.op = null; return; } const o = M.op; M.op = null; if (!o || !had) return; const p = point(e); if (!ok) { if (o.snap) { Object.assign(M.map, JSON.parse(M.undo.pop())); stale(); } return redraw(); }
    if (o.k === 'pan') { if (!o.far && !o.no) run(() => tap(p)); } else if (o.k === 'tok') { if (!o.far) run(() => tap(p)); else if (o.to) run(() => drop(sel(), o.to, o.path)); } else if (o.k === 'measure') measured(o.measure);
    else if (o.k === 'cells') { paintCells(...span(o.box)); changed(); } else if (o.k === 'brush') changed(); else if (o.k === 'erase') { if (o.did) { M.pick = null; changed(); } else M.undo.pop(); }
    else if (o.k === 'draft') { const d = o.draft, [a, c, x, y] = d.p, flat = a === x || c === y, dot = a === x && c === y; if (d.k === 'pen' ? d.p.length < 4 : dot || (flat && (d.t === 'box' || /rect|oval/.test(d.k)))) return redraw(); edit(f => { if (d.t) { if (/door|window/.test(d.t)) cut(f, d.p); f.walls.push(d); } else { f.shapes.push(d); if (M.kind.draw === 'room') { for (const q of [[a, c, x, c], [x, c, x, y], [x, y, a, y], [a, y, a, c]]) if (!f.walls.some(w => w.t !== 'box' && near(w.p, q[0], q[1]) < 0.02 && near(w.p, q[2], q[3]) < 0.02)) f.walls.push({ t: 'wall', id: id().slice(0, 8), p: q }); } if (M.f && d.fill && d.k === 'rect' && f.open) { const t = M.tool, k = M.kind.floors, [p, q, u, v] = span(d.p); M.tool = 'floors'; M.kind.floors = '0'; paintCells(Math.floor(p), Math.floor(q), Math.ceil(u) - 1, Math.ceil(v) - 1); M.tool = t; M.kind.floors = k; } } }); } redraw();
  };
  cv.addEventListener('pointerup', e => end(e, true)); cv.addEventListener('pointercancel', e => end(e, false));
  cv.addEventListener('keydown', e => {
    if (e.key === 'Escape') { M.plan = M.pick = M.place = null; M.sel = null; bars(); return redraw(); } if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); return plain() && run(mapActions.mUndo); } if ((e.key === 'Delete' || e.key === 'Backspace') && picked()) { e.preventDefault(); return mapActions.mDel(); } if (e.key === 'Enter' && M.plan?.path) return run(mapActions.mGo);
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], Home: [-1, -1], PageUp: [1, -1], End: [-1, 1], PageDown: [1, 1] }[e.key], t = sel(); if (!d || !t || !canMove(t) || M.walking) return; e.preventDefault(); const x = t.x + d[0], y = t.y + d[1]; if (step(geo(), t.f, t.x, t.y, x, y)) run(() => drop(t, [x, y], [[x, y]])); else if (plain() && inMap(x, y)) toast('Something is in the way. Drag the token to put it there anyway');
  });
}
const run = async f => { try { await f(); } catch (e) { toast(e.message); } };
function measured([a, c, d, e]) { const w = M.wiz, x = Math.min(a, d), y = Math.min(c, e), W = Math.abs(d - a) / w.n, H = Math.abs(e - c) / w.n; if (W < 4 || H < 4) return redraw(); if (w.square) w.cw = w.ch = round((W + H) / 2); else { w.cw = round(W); w.ch = round(H); } w.ox = round(x % w.cw); w.oy = round(y % w.ch); w.measuring = false; bars(); redraw(); }
async function tap(p) {
  if (M.wiz || !M.map) return; const X = Math.floor(p.x), Y = Math.floor(p.y), kind = M.kind[M.tool];
  if (plain() && M.tool !== 'play' && M.tool !== 'setup') {
    if (kind === 'lamp') { const q = find(p.x, p.y); if (q) { M.pick = q; return bars(), redraw(); } if (inMap(X, Y)) edit(f => { f.lights.push({ x: X, y: Y, r: M.lr, d: Math.max(M.lr, M.ld) }); M.pick = { k: 'lights', i: f.lights.length - 1 }; }); return; }
    if (kind === 'text') { const t = (await confirmBox('What does the label say?', 'Add', ''))?.trim().slice(0, 60); if (t) edit(f => f.shapes.push({ k: 'text', txt: t, p: [round(p.x), round(p.y)], s: 0.8, c: M.color === '#e4dcc6' ? '#f5f2ea' : M.color === '#9a968c' ? INK : M.color, ...(M.note ? { note: true } : {}) })); return; }
    M.pick = find(p.x, p.y); bars(); return redraw();
  }
  if (M.blast && !M.place) { if (inMap(X, Y)) { M.blast.at = [X, Y]; M.blast.f = M.f; } bars(); return redraw(); }
  if (M.place?.block && inMap(X, Y)) { const { block, foe, used } = M.place, name = nextName(block); used.add(name); bars(); try { await ask(db.from('tokens').insert({ map_id: M.map.id, campaign_id: M.cid, color: '#a8261f', name, foe, x: X, y: Y, f: M.f })); } catch (e) { used.delete(name); bars(); throw e; } poke(); return sync(); }
  if (M.place && inMap(X, Y)) { const q = M.place; M.place = null; await ask(db.from('tokens').insert({ map_id: M.map.id, campaign_id: M.cid, color: '#a8261f', ...q, x: X, y: Y, f: M.f })); M.tool = 'play'; return sync(); }
  const t = tokenAt(p.x, p.y); if (t) { M.plan = null; M.sel = M.sel === t.id ? null : t.id; bars(); return redraw(); }
  const dr = fl().walls.filter(q => q.t === 'door').map(q => [near(q.p, p.x, p.y), q]).sort((a, c) => a[0] - c[0])[0]; if (dr && dr[0] < Math.max(0.28, 11 / M.z) && !M.as) return door(dr[1]);
  const s = sel(); if (!s || !canMove(s) || !inMap(X, Y) || s.f !== M.f) return; if (M.plan?.to[0] === X && M.plan.to[1] === Y && M.plan.path) return mapActions.mGo(); M.plan = { to: [X, Y], path: plan(s, X, Y) }; if (!M.plan.path) { M.plan = null; toast(plain() ? 'No way there on foot. Drag the token to put it there anyway' : 'You can\'t see a way there'); } bars(); redraw();
}
async function door(q) {
  if (plain()) { const d = { ...M.map.doors }; if (d[q.id]) delete d[q.id]; else d[q.id] = true; M.map.doors = d; stale(); redraw(); await ask(db.from('maps').update({ doors: d }).eq('id', M.map.id)); return sync(); }
  const mine = M.tokens.filter(t => canMove(t) && t.f === M.f).sort((a, c) => near(q.p, a.x + 0.5, a.y + 0.5) - near(q.p, c.x + 0.5, c.y + 0.5))[0]; if (!mine) return; await ask(db.rpc('use_door', { tid: mine.id, door: q.id })); return sync();
}
// Walks there a square at a time, so what comes into view on the way is seen and remembered.
async function drop(t, to, path) {
  if (!t || M.walking) return; M.plan = null; if (!path && !plain()) { toast('You can\'t see a way there'); return redraw(); } const from = [t.x, t.y]; M.walking = true;
  try {
    if (path) { for (const [x, y] of path) { t.x = x; t.y = y; stale(); redraw(); await new Promise(r => setTimeout(r, path.length > 12 ? 30 : 55)); } await ask(db.rpc('move_token', { tid: t.id, path: { p: path } })); } else { if (to[0] === t.x && to[1] === t.y && t.f === M.f) return; await ask(db.from('tokens').update({ x: to[0], y: to[1], f: M.f }).eq('id', t.id)); }
  } catch (e) { [t.x, t.y] = from; stale(); throw e; } finally { M.walking = false; await sync(); }
}

/* The bars around the map */
let held = false, late = false; addEventListener('pointerdown', () => { held = true; }, true); for (const e of ['pointerup', 'pointercancel']) addEventListener(e, () => setTimeout(() => { held = false; if (late) { late = false; bars(); } }), true);
const fill = (e, h) => { if (!e || e.was === h) return; e.was = h; const a = document.activeElement, i = e.contains(a) ? a.id : '', x = e.querySelector('.tls')?.scrollLeft; e.innerHTML = h; if (x) e.querySelector('.tls').scrollLeft = x; if (i) document.getElementById(i)?.focus({ preventScroll: true }); };
const n_ = (k, v, label, x = '') => `<label class="mf"><span>${label}</span><input id="m-${k}" data-m="${k}" type="number" inputmode="decimal" value="${v}" ${x}></label>`, s_ = (k, l, v, label) => `<label class="mf"><span>${label}</span><select id="m-${k}" data-m="${k}">${opts(l, v)}</select></label>`, c_ = (k, v, label) => `<label class="mf ck"><input type="checkbox" id="m-${k}" data-m="${k}" ${v ? 'checked' : ''}><span>${label}</span></label>`, chips = (a, l, v) => `<div class="chips">${l.map(([k, t]) => b(a, k, t, String(v) === k ? 'on' : '', `aria-pressed="${String(v) === k}"`)).join('')}</div>`;
let shut = false; // the tools beside the map, put away
export function bars() {
  if (held) { late = true; return; } const m = M.map, none = $('#mnone'); if (!none) return; const X = document.querySelector('.mapx').classList; X.toggle('busy', !!M.wiz); X.toggle('side', !!M.wiz || (plain() && !!m && !shut)); X.toggle('shut', plain() && shut && !M.wiz);
  fill(none, m || M.wiz ? '' : M.boss ? `<div class="paper"><h2>Make your first map</h2><p>Start with an empty floor you can draw on. You can put a picture under it afterwards.</p>${b('mNew', 1, 'New map', 'go')}</div>` : '<div class="paper"><h2>No map on the table</h2><p>It appears here when your Spy Master puts one out.</p></div>');
  fill($('#mtop'), M.wiz ? '' : !m ? (mySheet() ? `<div class="row">${mySheet()}</div>` : '') : plain() ? deskTop() : playerTop()); fill($('#mbar'), M.wiz ? wizBar() : plain() ? deskBar() : playerBar()); fill($('#msel'), !m || M.wiz ? '' : selBar());
}
const floorPick = () => (M.map?.floors.length > 1 ? s_('f', M.map.floors.map((f, i) => [i, f.name || (i ? `Floor ${i + 1}` : 'Ground floor')]), M.f, 'Floor') : '');
function playerBar() {
  if (M.as) return `<div class="asbar"><label for="m-as">Seeing as</label><select id="m-as" data-m="as">${opts(M.tokens0.map(t => [t.id, t.name]), M.as[0])}</select>${b('mBack', 1, 'Back to your desk', 'sp')}<small>This is what that player gets, nothing more. Only agents' tokens have players behind them, but you can look through anyone's eyes.</small></div>`;
  return '';
}
const mySheet = () => (S.d && !M.as ? b('side', 1, 'My sheet', '', `aria-expanded="${sideOpen()}" aria-controls="mysheet"`) : '');
function playerTop() {
  if (M.as) return `<div class="row"><b>${esc(M.map.name)}</b>${floorPick()}</div>`; return `<div class="row">${mySheet()}<b>${esc(M.map.name)}</b>${floorPick()}${M.map.locked ? '<small>Movement is locked</small>' : ''}${M.map.share ? '<small>The team shares what it sees</small>' : ''}${M.tokens.some(own) ? b('mFind', 1, 'Find me') : '<small>Your agent isn\'t on this map yet</small>'}${blastPick()}</div>`;
}
const deskTop = () => { const m = M.map; return `<div class="row">${s_('map', [...M.list.map(q => [q.id, ((q.id === m.id ? m.live : q.live) ? '● ' : '') + q.name]), ['new', 'New map…']], m.id, 'Map')}${floorPick()}${m.live ? b('mLive', '', 'Take off the table') : b('mLive', m.id, 'Put on the table', 'go')}<button type="button" id="b-mTools" class="wideonly" data-a="mTools" aria-expanded="${!shut}">${shut ? 'Show tools' : 'Hide tools'}</button><span class="sp row">${M.undo.length ? b('mUndo', 1, 'Undo') : ''}<small id="msave">${M.dirty || M.saving ? 'Saving…' : 'Saved'}</small></span></div>`; };
function deskBar() {
  const m = M.map; if (!m) return ''; const k = M.kind[M.tool], K = KINDS[M.tool], f = fl(); let h = '';
  if (M.tool === 'play') { const t = table(), on = new Set(M.tokens.flatMap(t => [t.character_id, t.combatant_id])), ag = (t?.party || []).filter(p => !on.has(p.id)), foe = (t?.order || []).filter(c => c.foe && !on.has(c.id)); h = M.place ? `<b>Tap where ${esc(M.place.block ? nextName(M.place.block) : M.place.name)} goes</b>${M.place.used?.size ? b('mNo', 1, 'Done', 'go') : b('mNo', 1, 'Cancel', 'txt')}` : `${whoPick(ag, foe)}${ag.length > 1 ? b('mAll', 1, 'Add all agents') : ''}${M.tokens.length ? b('mSee', 1, 'View as player') : ''}${blastPick()}`; }
  else if (M.tool === 'setup') h = `${b('mFile', 1, f.img ? 'Replace the picture' : 'Upload a picture or map')}<input type="file" id="mfile" hidden accept="image/*,.dd2vtt,.uvtt,.df2vtt">${f.img ? b('mWiz', 1, 'Match the grid') + b('mNoPic', 1, 'Remove the picture', 'txt') : ''}${n_('w', m.w, 'Width, yd', 'min="4" max="150"')}${n_('h', m.h, 'Height, yd', 'min="4" max="150"')}${c_('grid', !f.nogrid, 'Show the grid')}${c_('ink', f.ink ?? !f.img, 'Draw the walls')}${c_('share', m.share, 'Team shares vision')}${c_('locked', m.locked, 'Lock player movement')}${b('mName', 1, 'Rename', 'txt')}${b('mCopy', 1, 'Duplicate', 'txt')}${b('mTrash', 1, 'Delete map', 'txt')}`;
  else { h = chips('mKind', K, k); if (M.tool === 'draw' || M.tool === 'walls') { if (!/pick|erase|text|pen/.test(k)) h += s_('snap', [[1, 'Squares'], [0.5, 'Half squares'], [0, 'Off']], M.snap, 'Snap'); }
    if (M.tool === 'draw' && !/pick|erase/.test(k)) h += s_('color', COLORS, M.color, 'Color') + (/rect|oval/.test(k) ? c_('fill', M.fill !== false, 'Filled') : '') + (k === 'room' ? '' : c_('note', M.note, 'Only I see it'));
    if (M.tool === 'light') h += s_('amb', [[2, 'Daylight or lit'], [1, 'Dim'], [0, 'Dark']], f.amb ?? 2, 'This floor is') + (k === 'lamp' ? n_('lr', M.lr, 'Bright, yd', 'min="0" max="60"') + n_('ld', M.ld, 'Dim out to, yd', 'min="1" max="60"') : '');
    if (M.tool === 'fog') h += s_('size', [[1, '1 square'], [3, '3 wide'], [5, '5 wide'], [9, '9 wide'], ['box', 'Drag a box']], M.size, 'Brush') + b('mFog', '1', 'Hide it all') + b('mFog', '0', 'Clear paint') + b('mForget', 1, 'Reset what players explored', 'txt');
    if (M.tool === 'floors') h += (k === 'stairs' ? '' : s_('size', [[1, '1 square'], [3, '3 wide'], [5, '5 wide'], ['box', 'Drag a box']], M.size === 9 ? 5 : M.size, 'Brush')) + b('mUp', 1, 'Add a floor') + b('mFName', 1, 'Rename floor', 'txt') + (m.floors.length > 1 && M.f === m.floors.length - 1 ? b('mDown', 1, 'Remove this floor', 'txt') : '');
    h += `<small class="hlp">${M.tool === 'fog' ? FOGH[k] : M.tool === 'floors' ? FLH[k] : HELP[k] || ''}${/draw|walls|fog|floors/.test(M.tool) && k !== 'pick' ? ' Two fingers move the map.' : ''}</small>`; }
  return `<div class="tls" role="tablist" aria-label="Map tools">${Object.entries(TOOLS).map(([q, t]) => `<button type="button" role="tab" id="b-mTool-${q}" data-a="mTool" data-x="${q}" aria-selected="${q === M.tool}">${t}</button>`).join('')}</div><div class="row opt">${h}</div>`;
}
function wizBar() {
  const w = M.wiz, W = Math.floor((w.bmp.width - w.ox) / (w.cw / w.per) + 0.1), H = Math.floor((w.bmp.height - w.oy) / (w.ch / w.per) + 0.1), nd = (k, v, t) => `<label class="mf"><span>${t}</span><span class="nud">${b('mNudge', k + '|-1', '−', '', `aria-label="${t}, less"`)}<input id="m-z${k}" data-m="z${k}" type="number" step="0.1" value="${+v.toFixed(2)}" aria-label="${t}">${b('mNudge', k + '|1', '+', '', `aria-label="${t}, more"`)}</span></label>`;
  return `<div class="row"><b>Match the grid</b><small>Line the red grid up with the one printed on the picture. ${w.measuring ? '' : 'Pinch or scroll to zoom in on a corner.'}</small></div><div class="row opt">${b('mMeasure', 1, w.measuring ? `Now drag over ${w.n} × ${w.n} printed squares` : 'Measure it', w.measuring ? 'on' : 'go')}${n_('zn', w.n, 'Squares to measure', 'min="1" max="30"')}${b('mGuess', 1, 'Find it for me')}${w.square ? nd('c', w.cw, 'Square size') : nd('cw', w.cw, 'Width') + nd('ch', w.ch, 'Height')}${nd('ox', w.ox, 'Shift right')}${nd('oy', w.oy, 'Shift down')}${c_('zsq', w.square, 'Keep squares square')}${s_('zper', [[1, '1 yard'], [2, '2 yards (close to 5 ft)'], [3, '3 yards (close to 10 ft)'], [5, '5 yards']], w.per, 'One printed square is')}${M.map.floors.length > 1 ? c_('zres', w.resize, 'Resize the map to fit') : ''}</div><div class="row"><small>No printed grid? Set the size so the squares look like a yard. This gives ${W} × ${H} squares.</small><span class="sp row">${b('mWizNo', 1, 'Cancel')}${b('mWizOk', 1, 'Use this grid', 'go')}</span></div>`;
}
function selBar() {
  const q = picked(); if (q) { const k = M.pick.k; return `<div class="row"><b>${k === 'lights' ? 'Light' : k === 'shapes' ? (q.k === 'text' ? esc(q.txt) : 'Drawing') : { wall: 'Wall', door: 'Door', window: 'Window', low: 'Low cover', box: 'Obstacle' }[q.t]}</b>${k === 'lights' ? n_('qr', q.r, 'Bright, yd', 'min="0" max="60"') + n_('qd', q.d, 'Dim out to, yd', 'min="1" max="60"') : ''}${q.t === 'door' ? c_('qlock', q.lock, 'Locked') + c_('qsecret', q.secret, 'Secret: looks like a wall') : ''}${q.t && q.t !== 'door' ? s_('qt', [['wall', 'Wall'], ['window', 'Window'], ['low', 'Low cover'], ['box', 'Obstacle']].filter(([t]) => /box|low/.test(t) === /box|low/.test(q.t)), q.t, 'Kind') : ''}${k === 'shapes' ? s_('qc', COLORS, q.c, 'Color') + c_('qnote', q.note, 'Only I see it') + (q.k === 'text' ? '' : b('mBackmost', 1, 'Send to back')) : ''}${b('mDel', 1, 'Delete')}</div>`; }
  const t = sel(); if (!t || (plain() && M.tool !== 'play')) return M.boss || !M.tokens.some(own) ? '' : '<small>Tap your agent to move. Tap a door beside you to open or shut it.</small>'; const sp = M.stats[t.character_id]?.speed, pl = M.plan?.path, can = canMove(t), st = i => M.map.floors[i]?.stairs.some(([x, y]) => x === t.x && y === t.y);
  return `<div class="row"><b>${esc(t.name)}</b>${t.down ? '<small class="bad">Down</small>' : ''}${waits(t) ? `<small>HP ${t.foe.hp} / ${t.foe.max}, AC ${t.foe.ac}</small>${M.fight && t.foe.hp ? b('mJoin', 1, 'Add to the fight', 'go') : ''}${t.foe.hp < t.foe.max ? b('mHeal', 1, 'Full HP') : ''}` : ''}${M.fight && (can || M.as) ? `<small>${t.moved}${sp ? ` of ${sp}` : ''} yd used this round</small>` : sp && can ? `<small>Speed ${sp} yd</small>` : ''}${pl ? b('mGo', 1, `Move ${pl.length} yd`, 'go') + b('mNo', 1, 'Cancel', 'txt') : can && !M.as ? '<small>Tap a square, or drag.</small>' : ''}${can && st(t.f) && M.map.floors[t.f + 1] ? b('mClimb', 1, 'Go up, 3 yd') : ''}${can && st(t.f - 1) ? b('mClimb', -1, 'Go down, 3 yd') : ''}${can && t.light ? b('mLit', t.lit ? '' : 1, t.lit ? 'Light off' : 'Light on') : ''}
  ${plain() ? `<span class="row">${b('mHide', t.hidden ? '' : 1, t.hidden ? 'Show to players' : 'Hide from players')}${c_('tnv', t.nv, 'Night vision')}${n_('tl', t.light, 'Carries light, yd', 'min="0" max="60"')}${s_('tc', TOK.some(([c]) => c === t.color) ? TOK : [[t.color, 'Own'], ...TOK], t.color, 'Color')}${M.map.floors.length > 1 ? s_('tf', M.map.floors.map((f, i) => [i, f.name || (i ? `Floor ${i + 1}` : 'Ground floor')]), t.f, 'On') : ''}${b('mTName', 1, 'Rename', 'txt')}${b('mTDel', 1, 'Remove', 'txt')}</span>` : ''}</div>`;
}
const waits = t => plain() && t.foe && !t.combatant_id; // an enemy with stats who isn't in a fight
const whoPick = (ag, foe) => { const g = (t, l) => (l.length ? `<optgroup label="${t}">${opts(l, '')}</optgroup>` : ''); return `<label class="mf"><span>Tokens</span><select id="m-who" data-m="who">${opts([['', 'Add a token…']], '')}${g('Agents', ag.map(p => ['a' + p.id, p.codename]))}${g('In the fight', foe.map(c => ['f' + c.id, c.name]))}${g('New enemy', Object.entries(R.foe).map(([n, o]) => ['b' + n, `${n}, ${o.tier}`]))}${g('Anyone else', [['x', 'Name only…']])}</select></label>`; };
// The next free name of its kind: Thug, Thug 2, Thug 3. Names in the fight count too.
const nextName = n => { const l = new Set([...M.tokens, ...(table()?.order || [])].map(t => t.name)); let i = 1, t = n; while (l.has(t) || M.place?.used.has(t)) t = `${n} ${++i}`; return t; };
const tok = async v => { await ask(db.from('tokens').update(v).eq('id', M.sel)); await sync(); }, num = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(+v) || 0)), setMap = async v => { Object.assign(M.map, v); bars(); await ask(db.from('maps').update(v).eq('id', M.map.id)); await sync(); };
const openMap = async x => { if (M.dirty) await save(); M.mid = x; M.key = null; M.map = null; M.sel = M.pick = M.plan = M.place = M.as = null; M.z = 0; try { sessionStorage.setItem('dz-map', x); } catch { /* storage is blocked */ } await list(); await sync(); };
export const mapActions = {
  mTools: () => { shut = !shut; bars(); }, mZoom: x => zoom(+x), mFit: () => { fit(); redraw(); }, mFind: () => { const t = M.tokens.find(own); M.sel = t.id; M.f = t.f; stale(); center(t); bars(); redraw(); },
  mTool: x => { M.tool = x; M.pick = M.plan = M.place = M.blast = null; stale(); bars(); redraw(); }, mKind: x => { M.kind[M.tool] = x; M.pick = null; bars(); redraw(); }, mUndo: () => { if (!M.undo.length) return; Object.assign(M.map, JSON.parse(M.undo.pop())); M.f = Math.min(M.f, M.map.floors.length - 1); M.pick = null; changed(); },
  mNew: async () => { const n = (await confirmBox('Name the new map', 'Create', `Map ${M.list.length + 1}`))?.trim().slice(0, 60); if (!n) { $('#mtop').was = ''; return bars(); } const r = await ask(db.from('maps').insert({ campaign_id: M.cid, name: n, w: 30, h: 20, floors: [{ name: 'Ground floor', walls: [], shapes: [], lights: [], stairs: [] }] }).select('id').single()); await openMap(r.id); M.tool = 'setup'; bars(); },
  mLive: async x => { if (M.dirty) await save(); await ask(db.rpc('show_map', { cid: M.cid, mid: x || null })); await list(); await sync(); toast(x ? 'On the table. Players can open it now' : 'The map is off the table'); },
  mName: async () => { const n = (await confirmBox('Rename the map', 'Rename', M.map.name))?.trim().slice(0, 60); if (n) { await setMap({ name: n }); await list(); bars(); } },
  mCopy: async () => { if (M.dirty) await save(); const fs = structuredClone(M.map.floors); for (const f of fs) if (f.img) { const p = `${M.cid}/${id()}.${f.img.path.split('.').pop()}`; toast('Copying…'); const file = await ask(db.storage.from('maps').download(f.img.path)); await ask(db.storage.from('maps').upload(p, file, { contentType: file.type })); f.img.path = p; } const r = await ask(db.from('maps').insert({ campaign_id: M.cid, name: (M.map.name + ' copy').slice(0, 60), w: M.map.w, h: M.map.h, floors: fs }).select('id').single()); await openMap(r.id); },
  mTrash: async () => { if (!(await confirmBox(`Permanently delete ${M.map.name}, with its tokens and picture?`, 'Delete for good'))) return; const p = M.map.floors.map(f => f.img?.path).filter(Boolean); clearTimeout(M.timer); M.dirty = false; await ask(db.from('maps').delete().eq('id', M.map.id)); if (p.length) db.storage.from('maps').remove(p); await list(); if (M.list[0]) await openMap(M.list[0].id); else { M.mid = M.map = null; M.tokens = []; bars(); redraw(); } },
  mFile: () => $('#mfile').click(), mWiz: () => { const i = fl().img, p = picture(i.path); if (!p) return toast('The picture is still loading'); M.wiz = { bmp: p, path: i.path, cw: i.cw, ch: i.ch, ox: i.ox, oy: i.oy, per: 1, n: 5, square: i.cw === i.ch, resize: M.map.floors.length === 1 }; startWiz(); }, mNoPic: async () => { if (!(await confirmBox('Remove this floor\'s picture? Walls and drawings stay.', 'Remove'))) return; const p = fl().img.path; edit(f => { delete f.img; }); M.undo = []; await save(); db.storage.from('maps').remove([p]); bars(); },
  mMeasure: () => { M.wiz.measuring = !M.wiz.measuring; bars(); redraw(); }, mGuess: () => { guess(); bars(); redraw(); }, mNudge: x => { const [k, n] = x.split('|'), w = M.wiz, s = +n * (/^o/.test(k) ? 1 : 0.1); if (k === 'c') w.cw = w.ch = Math.max(4, round(w.cw + s)); else w[k] = /^o/.test(k) ? round(w[k] + s) : Math.max(4, round(w[k] + s)); bars(); redraw(); }, mWizNo: () => { M.wiz = null; M.z = 0; fit(); bars(); redraw(); }, mWizOk: useWiz,
  mDel: () => { const { k, i } = M.pick; M.pick = null; edit(f => f[k].splice(i, 1)); }, mBackmost: () => { const i = M.pick.i; M.pick = { k: 'shapes', i: 0 }; edit(f => f.shapes.unshift(f.shapes.splice(i, 1)[0])); },
  mFog: x => edit(f => { f.fog = x === '1' ? '1'.repeat(M.map.w * M.map.h) : ''; }), mForget: async () => { if (await confirmBox('Make players forget what they\'ve explored on this map? What their tokens see right now stays visible.', 'Reset it')) { await ask(db.rpc('forget_seen', { mid: M.map.id })); toast('Done. They\'ll see it fresh'); } },
  mUp: () => { if (M.map.floors.length >= 8) return toast('A map can have 8 floors'); snap(); const n = M.map.floors.length, open = Array(M.map.w * M.map.h).fill('1').join(''); M.map.floors.push({ name: `Floor ${n + 1}`, walls: [], shapes: [], lights: [], stairs: [], amb: M.map.floors[n - 1].amb ?? 2, open }); M.f = n; changed(); toast('The new floor is all open air. Draw rooms or paint solid floor'); },
  mDown: async () => { if (!(await confirmBox('Remove this floor and everything on it? Its tokens drop to the floor below.', 'Remove floor'))) return; const n = M.map.floors.length - 1; for (const t of M.tokens.filter(t => t.f === n)) await ask(db.from('tokens').update({ f: n - 1 }).eq('id', t.id)); snap(); M.map.floors.pop(); M.f = n - 1; changed(); }, mFName: async () => { const n = (await confirmBox('Name this floor', 'Save', fl().name || ''))?.trim().slice(0, 40); if (n) edit(f => { f.name = n; }); },
  mGo: () => { const t = sel(), p = M.plan; if (t && p?.path) return drop(t, p.to, p.path); }, mNo: () => { M.plan = M.place = null; bars(); redraw(); }, mClimb: async x => { await ask(db.rpc('climb', { tid: M.sel, dir: +x })); M.f += +x; stale(); await sync(); }, mLit: async x => { await ask(db.rpc('switch_light', { tid: M.sel, is_on: !!x })); await sync(); },
  mHide: x => tok({ hidden: !!x }), mTDel: async () => { if (!(await confirmBox(`Take ${sel().name} off the map?`, 'Remove'))) return; await ask(db.from('tokens').delete().eq('id', M.sel)); M.sel = null; poke(); await sync(); }, mJoin: async () => { await ask(db.rpc('join_fight', { cid: M.cid, who: [M.sel] })); poke(); await sync(); }, mHeal: async () => { const { foe } = sel(); await tok({ foe: { ...foe, hp: foe.max } }); poke(); }, mTName: async () => { const n = (await confirmBox('Name this token. Players who see it see the name.', 'Save', sel().name))?.trim().slice(0, 60); if (n) await tok({ name: n }); },
  mAll: async () => { const on = new Set(M.tokens.map(t => t.character_id)), c = [Math.floor(M.x + cv.width / dpr() / M.z / 2), Math.floor(M.y + cv.height / dpr() / M.z / 2)]; let i = 0; for (const p of (table()?.party || []).filter(p => !on.has(p.id))) { let x, y; do { x = c[0] + (i % 5) - 2; y = c[1] + Math.floor(i / 5); i++; } while (i < 200 && (!inMap(x, y) || M.tokens.some(t => t.x === x && t.y === y && t.f === M.f))); if (!inMap(x, y)) { x = y = 0; } await ask(db.from('tokens').insert({ map_id: M.map.id, campaign_id: M.cid, character_id: p.id, name: p.codename, color: '#23457a', nv: !!M.stats[p.id]?.nv, x, y, f: M.f })); } await sync(); },
  mSee: async () => { if (M.dirty) await save(); M.tokens0 = M.tokens.slice().sort((a, c) => c.agent - a.agent); const t = sel() || M.tokens0[0]; M.as = [t.id]; M.f = t.f; M.key = null; M.seen = {}; M.plan = null; M.sel = t.id; S.as = t.id; S.who = table()?.party.find(p => p.id === t.character_id)?.owner_id || 'any'; await sync(); }, mBack: async () => { M.as = null; M.key = null; S.as = S.who = null; stale(); await sync(); },
};
const IN = {
  blast: x => { M.blast = x ? { r: +x } : null; M.plan = null; bars(); redraw(); },
  map: x => (x === 'new' ? mapActions.mNew() : openMap(x)), f: x => { M.f = +x; M.pick = M.plan = null; stale(); bars(); redraw(); }, as: async x => { const t = M.tokens0.find(t => t.id === x); M.as = [x]; M.f = t.f; M.sel = x; M.key = null; M.seen = {}; S.as = x; S.who = table()?.party.find(p => p.id === t.character_id)?.owner_id || 'any'; await sync(); if (sel()) M.f = sel().f; center(); bars(); redraw(); },
  who: async x => { if (!x) return; if (x[0] === 'b') { const n = x.slice(1), o = R.foe[n]; M.place = { block: n, used: new Set(), foe: { block: n, hp: o.hp, max: o.hp, ac: o.ac, atk: o.atk, dex: o.dex, mook: o.tier === 'Mook', vest: o.vest } }; } else if (x === 'x') { const n = (await confirmBox('Who is it?', 'Next', 'Guard'))?.trim().slice(0, 60); if (n) M.place = { name: n }; } else { const i = x.slice(1), t = table(); if (x[0] === 'a') { const p = t.party.find(p => p.id === i); M.place = { name: p.codename, character_id: i, color: '#23457a', nv: !!M.stats[i]?.nv }; } else { const c = t.order.find(c => c.id === i); M.place = { name: c.name, combatant_id: i, hidden: c.hidden }; } } $('#mbar').was = ''; bars(); },
  w: x => { snap(); size2(num(x, 4, 150), M.map.h); changed(); fit(); }, h: x => { snap(); size2(M.map.w, num(x, 4, 150)); changed(); fit(); }, grid: (x, on) => edit(f => { f.nogrid = !on; }), ink: (x, on) => edit(f => { f.ink = on; }), share: (x, on) => setMap({ share: on }), locked: (x, on) => setMap({ locked: on }),
  snap: x => { M.snap = +x; }, color: x => { M.color = x; }, fill: (x, on) => { M.fill = on; }, note: (x, on) => { M.note = on; }, size: x => { M.size = x === 'box' ? x : +x; }, lr: x => { M.lr = num(x, 0, 60); M.ld = Math.max(M.ld, M.lr); bars(); }, ld: x => { M.ld = Math.max(1, M.lr, num(x, 1, 60)); bars(); }, amb: x => edit(f => { f.amb = +x; }),
  qr: x => edit(() => { const q = picked(); q.r = num(x, 0, 60); q.d = Math.max(q.d, q.r, 1); }), qd: x => edit(() => { const q = picked(); q.d = num(x, 1, 60); q.r = Math.min(q.r, q.d); }), qlock: (x, on) => edit(() => { picked().lock = on; }), qsecret: (x, on) => edit(() => { picked().secret = on; }), qt: x => edit(() => { picked().t = x; }), qc: x => edit(() => { picked().c = x; }), qnote: (x, on) => edit(() => { picked().note = on; }),
  tnv: (x, on) => tok({ nv: on }), tl: x => tok({ light: num(x, 0, 60) }), tc: x => tok({ color: x }), tf: async x => { await tok({ f: +x }); M.f = +x; stale(); bars(); redraw(); },
  zn: x => { M.wiz.n = num(x, 1, 30); }, zc: x => { M.wiz.cw = M.wiz.ch = Math.max(4, +x || 4); }, zcw: x => { M.wiz.cw = Math.max(4, +x || 4); }, zch: x => { M.wiz.ch = Math.max(4, +x || 4); }, zox: x => { M.wiz.ox = +x || 0; }, zoy: x => { M.wiz.oy = +x || 0; }, zsq: (x, on) => { M.wiz.square = on; if (on) M.wiz.ch = M.wiz.cw; }, zper: x => { M.wiz.per = +x; }, zres: (x, on) => { M.wiz.resize = on; },
};
document.addEventListener('change', e => { const t = e.target; if (t.id === 'mfile') { const f = t.files[0]; t.value = ''; return run(() => takeFile(f)); } const k = t.dataset?.m; if (k && IN[k]) run(async () => { await IN[k](t.value, t.checked); if (/^z|^snap|^color|^fill|^note|^size/.test(k)) { bars(); redraw(); } }); });
export const spy = () => M; // for the browser tests
