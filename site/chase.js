// Chases, by the rules in Rules/Chases. Pure sums: no page code, so tests can run it. Dice come in as a function.
export const GAPS = ['Caught', 'On their heels', 'Close', 'Near', 'Far', 'Fading', 'Lost'];
export const MOVES = {
  foot: { open: ['Opening sprint'], sprint: ['Sprint', 'Open ground: streets, corridors, rooftops'], parkour: ['Parkour', 'Fences, walls, stairs. Winning by 5 moves the Gap 2'], weave: ['Weave', 'A crowd, a market, a platform'], shortcut: ['Shortcut', 'When you know the area better'], break: ['Break line of sight', 'A win ends the chase'], spot: ['Keep eyes on them', 'Perception, against someone slipping away'], stop: ['Stop and act', 'Shoot or do something else. The Gap moves 1 against you'] },
  wheels: { open: ['Opening'], floor: ['Floor It', 'Open road'], cut: ['Cut Through', 'Traffic and alleys. Losing by 5 is a collision'], ram: ['Ram', 'Loser takes the winner\'s ram damage. Both take 1d6'], lose: ['Lose Them', 'A win ends the chase'], spot: ['Keep eyes on them', 'Perception, against someone slipping away'], hold: ['Hold Steady', 'No roll. The Gap moves 1 against you, and passengers shoot with advantage'] },
};
export const still = m => !m || m === 'stop' || m === 'hold', slips = m => m === 'break' || m === 'lose';
const sk = (s, n) => s.sk?.[n] ?? (n === 'Perception' ? s.per : s.all) ?? 0, best = (s, ...l) => l.sort((a, b) => sk(s, b) - sk(s, a))[0], live = r => !r.out;
export const chasers = (c, q) => c.runners.filter(r => r.after === q.id && live(r));
export const damaged = r => r.stats.car && r.dur <= r.stats.max / 2, stamina = con => Math.max(1, 3 + con);

// What a runner can do this beat. The quarry moves first, and the pursuers answer.
export function choices(c, r) {
  if (!live(r) || r.man || !r.stats) return []; if (c.beat === 0) return ['open']; const q = r.side === 'quarry', l = q ? chasers(c, r) : [c.runners.find(x => x.id === r.after)], foot = c.kind === 'foot';
  if (!l.filter(x => x && live(x)).length) return []; const far = l.every(x => (q ? x.gap : r.gap) >= 4), near = l.some(x => (q ? x.gap : r.gap) === 1);
  if (!q) { if (!l[0].moved) return []; if (slips(l[0].man)) return ['spot', foot ? 'stop' : 'hold']; }
  return (foot ? ['sprint', 'parkour', q && 'weave', 'shortcut', q && far && 'break', 'stop'] : ['floor', !r.stats.noCut && 'cut', near && 'ram', q && far && 'lose', 'hold']).filter(Boolean);
}
export function parts(c, r, m) {
  const s = r.stats, one = n => [[n, sk(s, n)]], drive = (n, v) => [['Driving', sk(s, 'Driving')], [n, v]];
  return { open: () => (c.kind === 'foot' ? [['DEX', s.dex || 0]] : drive('Speed', s.speedUp || 0)), sprint: () => one('Athletics'), parkour: () => one('Acrobatics'), weave: () => one(best(s, 'Stealth', 'Deception')), shortcut: () => one(best(s, 'Perception', 'Survival')), break: () => one('Stealth'), spot: () => one('Perception'),
    floor: () => drive('Speed', s.speedUp || 0), cut: () => drive('Handling', s.handling || 0), lose: () => drive('Handling', s.handling || 0), ram: () => drive('Mass', +String(s.mass || '0').split('d')[0] || 0) }[m]?.() || [];
}
// Advantage and disadvantage, with the reasons. One of each cancels out.
export function edge(c, r, m, push) {
  const up = [], down = [], s = r.stats, foot = c.kind === 'foot'; if (r.edge > 0) up.push('Spy Master'); if (r.edge < 0) down.push('Spy Master'); if (push) up.push(foot ? 'Burst' : 'Redline');
  if (foot && r.fails) down.push('Winded'); if (m === 'parkour' && s.heavy) down.push('heavy armor'); if (!foot && m !== 'spot' && damaged(r)) down.push('damaged'); if (m === 'cut' && s.goodCut) up.push(s.car); if (m === 'lose' && s.goodLose) up.push(s.car);
  return { adv: up.length && !down.length ? 1 : down.length && !up.length ? -1 : 0, why: [...up.map(w => [w, 1]), ...down.map(w => [w, -1])] };
}
export const canPush = (c, r, m) => c.beat > 0 && !still(m) && m !== 'spot' && (c.kind === 'foot' ? r.stam > 1 : r.dur > 0);
export function carStats(name, v) { return { car: name, speedUp: v.speed, handling: v.handling, mass: v.mass, max: v.dur, ac: v.ac, armor: v.armor, noCut: /Can't Cut Through/.test(v.profile), goodCut: /Advantage on Cut Through/.test(v.profile), goodLose: /Advantage on Lose Them/.test(v.profile), open: /no cover/.test(v.profile) }; }

const dice = (t, d) => { const [n, f] = t.split('d').map(Number); let a = 0; for (let i = 0; i < n; i++) a += d(f); return a; };
// Ends a beat. Gives back what changed for each runner, and what to tell the table. secret lines are for the Spy Master.
export function beat(c, d) {
  const rs = c.runners.map(r => ({ ...r })), lines = [], say = (t, secret) => lines.push(secret ? { t, secret: true } : { t }), by = id => rs.find(r => r.id === id), foot = c.kind === 'foot', hurt = (r, n, why) => { const t = Math.max(0, n - (r.stats.armor || 0)); r.dur = Math.max(0, r.dur - t); say(`${r.name} ${why}. The ${r.stats.car} loses ${t} Durability`, !r.character_id); };
  for (const q of rs.filter(r => r.side === 'quarry' && live(r))) {
    const ps = rs.filter(r => r.after === q.id && live(r)); let worst = 0; if (!ps.length) continue;
    for (const p of ps) {
      const qs = still(q.man), pst = still(p.man), was = p.gap; let mv = 0;
      if (c.beat === 0) { const run = foot ? Math.sign((q.stats.speed || 0) - (p.stats.speed || 0)) * 2 : 0, x = (q.total ?? 0) - (p.total ?? 0) + run, n = Math.abs(x) >= 10 ? 2 : Math.abs(x) >= 5 ? 1 : 0; mv = Math.sign(x) * n; }
      else if (qs || pst) mv = qs && pst ? 0 : qs ? -1 : 1;
      else {
        const x = q.total - p.total, n = Math.abs(x), win = x > 0 ? q : p; if (x < 0) worst = Math.max(worst, n);
        if (!foot && (q.man === 'ram' || p.man === 'ram') && p.gap === 1) {
          if (x) { const l = x > 0 ? p : q; hurt(l, dice(win.stats.mass || '1d6', d), `is rammed by ${win.name}`); } hurt(q, d(6), 'takes the knock'); hurt(p, d(6), 'takes the knock');
        } else if (slips(q.man) && x > 0) { p.gap = 6; p.out = 'lost'; say(`${q.name} slips away from ${p.name}`); continue; }
        else if (x) mv = Math.sign(x) * (n >= 10 || (n >= 5 && win.man === 'parkour') ? 2 : 1);
        if (!foot && p.man === 'cut' && x >= 5) { hurt(p, dice('2d10', d) + (p.stats.armor || 0), 'hits something'); say(`Everyone in ${p.name}'s ${p.stats.car} takes 1d6, non-vital`); }
      }
      p.gap = Math.min(6, Math.max(0, p.gap + mv));
      if (p.gap === 6) { p.out = 'lost'; say(`${p.name} loses ${q.name}`); } else if (p.gap === 0) { q.out = 'caught'; say(`${p.name} catches ${q.name}`); } else say(`${q.name} and ${p.name}: ${p.gap === was ? 'no change' : p.gap > was ? 'pulling away' : 'closing'}. ${GAPS[p.gap]}, Gap ${p.gap}`);
    }
    if (!foot && q.man === 'cut' && worst >= 5) { hurt(q, dice('2d10', d) + (q.stats.armor || 0), 'hits something'); say(`Everyone in ${q.name}'s ${q.stats.car} takes 1d6, non-vital`); }
  }
  if (c.beat > 0) for (const r of rs.filter(r => live(r) || r.out === 'caught')) {
    if (!foot) { if (r.push) { const n = d(6); r.dur = Math.max(0, r.dur - n); say(`${r.name} redlines the ${r.stats.car}. It loses ${n} Durability`, !r.character_id); } if (!r.dur && r.stats.car) { r.out = 'wrecked'; say(`${r.name}'s ${r.stats.car} is wrecked`); } continue; }
    if (still(r.man) || r.out) continue; r.stam = Math.max(0, r.stam - 1 - (r.push ? 1 : 0) - (r.bleeding ? 1 : 0) - (r.hobbled ? 1 : 0)); if (r.stam) continue;
    const dc = 10 + 2 * r.dry, e = sk(r.stats, 'Endurance'), n = d(20) + e; r.dry++; if (n >= dc) { say(`${r.name} is out of Stamina. Endurance ${n} against DC ${dc}: keeps going`, !r.character_id); continue; }
    r.fails = Math.min(2, r.fails + 1); if (r.fails === 1) say(`${r.name} is Winded. Endurance ${n} against DC ${dc}`, !r.character_id); else { r.out = 'spent'; say(`${r.name} is Spent and stops. They gain 1 level of Exhausted`); }
  }
  for (const q of rs.filter(r => r.side === 'quarry')) { // a quarry who stops is caught, and one nobody is after is gone
    const ps = rs.filter(r => r.after === q.id && live(r)); if (['spent', 'wrecked'].includes(q.out) && ps.length) { const p = ps.sort((a, b) => a.gap - b.gap)[0]; if (q.out === 'spent') { p.gap = 0; q.out = 'caught'; say(`${p.name} catches ${q.name}`); } }
    else if (live(q) && !ps.length && rs.some(r => r.after === q.id)) { q.out = 'away'; say(`${q.name} gets away`); }
  }
  return { rows: rs.map(({ id, gap, stam, dry, fails, dur, out }) => ({ id, gap, stam, dry, fails, dur, out })), lines };
}
export const ready = c => c.runners.filter(r => live(r) && !r.moved && (r.side === 'quarry' ? chasers(c, r).length : live(c.runners.find(q => q.id === r.after) || { out: 'x' })));
