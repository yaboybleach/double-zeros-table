import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { buildFoe, foeStats, VARIANTS } from '../site/rules.js';
const read = f => JSON.parse(readFileSync(new URL('../site/' + f, import.meta.url))), R = { ...read('rules.json'), foe: read('foes.json') };
const make = (n, o) => { const f = buildFoe(R, n, o); return [f, foeStats(R, f)]; };

test('every block keeps its own numbers and has what a Spy Master needs to run it', () => {
  for (const [n, B] of Object.entries(R.foe)) { const [f, s] = make(n); assert.deepEqual([f.hp, f.max, f.ac, f.atk, f.vest, f.mook], [B.hp, B.hp, B.ac, B.atk, B.vest, B.tier === 'Mook'], n); assert.equal(s.per, +B.per); assert.ok(B.alert && B.about && s.acts.length && s.breaks, n); if (n !== 'Rogue Agent') assert.ok(s.w.length && s.w.every(w => w.rounds || w.modes[0].dice.length), n); }
});
test('every save and check in the text can be called for', () => {
  for (const [n, B] of Object.entries(R.foe)) for (const a of [...B.traits, ...B.acts, ...B.reacts]) if (/DC \d/.test(a.t)) assert.ok(a.ask?.length && a.t.includes('DC ' + a.dc), `${n}: ${a.n}`);
  assert.deepEqual(R.foe.Grenadier.acts[0].ask, ['save:DEX', 'save:CON']); assert.deepEqual(R.foe.Breacher.acts[1].uses, [1, 'phase']); assert.equal(R.foe.Assaulter.acts[1].ammo, 2);
});
test('bulky thug from the notes matches a thug with the variant', () => {
  const [f, s] = make('Thug', { v: ['Bulky'] }), B = R.foe['Bulky Thug']; assert.deepEqual([f.hp, f.ac, f.atk], [B.hp, B.ac, B.atk]); assert.equal(s.w.find(w => w.name === 'Bat').dice, '1d4+3'); assert.equal(s.w.find(w => /Hi-Point/.test(w.name)).dice, '1d4+1');
  assert.match(s.breaks, /Three-quarters/); assert.ok(s.traits.some(a => a.n === 'Thick Skull')); assert.ok(f.mook, 'a headshot still kills him');
});
test('veteran, lookout and armored', () => {
  const [f, s] = make('Security Guard', { v: ['Veteran', 'Lookout'] }); assert.equal(f.atk, 2); assert.equal(s.per, 5); assert.equal(s.acts[0].dc, 14); assert.match(s.acts[0].t, /DC 14/);
  const [g] = make('Security Guard', { v: ['Armored'], armor: 'Plate carrier' }); assert.equal(g.ac, 16); assert.ok(g.vest); const [h] = make('Security Guard', { v: ['Armored', 'Bulky'], armor: 'Riot gear' }); assert.equal(h.ac, 14); assert.equal(h.vest, false);
  assert.deepEqual(VARIANTS.filter(v => !R.fvar[v]), []);
});
test('ammo and fire modes', () => {
  const [f] = make('Assaulter'); f.state.shot = { M4: 4 }; const w = foeStats(R, f).w[0]; assert.deepEqual([w.left, w.max], [11, 15]); assert.deepEqual(w.modes.map(m => [m.short, m.cost, !!m.best]), [['Semi', 1, false], ['Full', 3, true]]);
  const mg = make('Machine Gunner')[1].w[0]; assert.deepEqual([mg.max, mg.modes[0].cost, mg.modes[0].best], [40, 1, true]); assert.equal(make('Thug')[1].w[0].modes[0].cost, 0); assert.deepEqual(make('Rocket Gunner')[1].w[0].rounds.map(r => r.Round), ['Anti-tank', 'Fragmentation']);
});
test('a rogue agent carries what you give them, and a hand-typed enemy still works', () => {
  const [f] = make('Rogue Agent'); f.state = { arms: ['MP5', 'M1014', 'M320', ''] }; const w = foeStats(R, f).w; assert.deepEqual(w.map(x => x.dice).slice(0, 2), ['2d4+3', '2d8']); assert.equal(w[0].modes[1].adv, -1); assert.equal(w[0].modes[1].dice[0][0], 3); assert.equal(w[2].rounds.length, 4);
  const s = foeStats(R, { block: null, hp: 5, ac: 10, atk: 0 }); assert.equal(s.w.length, 0); assert.equal(s.tier, 'Professional');
});
test('semi-auto pistols and SMGs roll 2d4 on sheets and stat blocks alike', async () => {
  const { readFileSync } = await import('node:fs'), get = f => JSON.parse(readFileSync(new URL('../site/' + f, import.meta.url))), rules = get('rules.json'), foes = get('foes.json');
  for (const [n, w] of Object.entries(rules.weapon)) if (/pistol|SMG/.test(w.Class)) assert.equal(w.Damage, n === 'Suppressed pistol' ? '1d6' : '2d4', n);
  let seen = 0; for (const [n, f] of Object.entries(foes)) { for (const [name, dice] of f.w || []) if (name === 'Glock 17') { seen++; assert.match(dice, /^2d4/, n); } assert.ok(!/Glock 17 \(1d6/.test(f.gear || ''), n); } assert.equal(seen, 8);
});
