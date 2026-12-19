import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { clean, derive, newMission, SKILLSETS, SKILL, OWN, bgKits } from '../site/rules.js';
const read = f => JSON.parse(readFileSync(new URL('../site/' + f, import.meta.url))), R = { ...read('rules.json'), foe: read('foes.json') }, mk = o => { const d = clean(o, R); return [d, derive(d, R)]; };
test('16 backgrounds cover every skill, with real kits and one habit each', () => {
  const l = Object.values(R.bg); assert.equal(l.length, 16); assert.deepEqual([...new Set(l.flatMap(b => b.skills))].sort(), Object.keys(SKILL).sort()); assert.ok(l.every(b => b.skills.length === 2 && R.kit[b.kit] && b.t && b.loose)); assert.equal(new Set(l.map(b => b.habit)).size, 16);
  assert.ok(!bgKits(R).some(k => /Hacking rig|Poisoner|Scope/.test(k)));
});
test('level 1 picks: 2 each, 3 for the Handler, plus 2 from the background', () => {
  for (const s of SKILLSETS) { const [, x] = mk({ skillset: s, bg: 'Soldier' }); assert.equal(x.picks, s === 'Handler' ? 3 : 2, s); assert.equal(x.prof.size, 2); assert.ok(!x.list.includes('Perception') && !x.list.includes('Endurance')); } assert.deepEqual([3, 6, 9].map(cl => mk({ skillset: 'Bruiser', cl, bg: 'Soldier' })[1].picks), [3, 4, 5]);
});
test('the kit counts as proficient and can be the free one', () => { const [, x] = mk({ skillset: 'Bruiser', bg: 'Grifter', kit: 'Forgery kit' }); assert.ok(x.freeKits.includes('Forgery kit') && x.kits[0].prof && !x.problems.some(p => /kit/.test(p))); assert.ok(mk({ skillset: 'Bruiser', bg: 'Soldier', kit: 'Forgery kit' })[1].problems.some(p => /kit/.test(p))); });
test('a short list opens up to any skill, but only for the missing picks', () => {
  const base = { skillset: 'Infiltrator', cl: 9, bg: 'Burglar' }, four = ['Acrobatics', 'Athletics', 'Deception', 'Perception']; assert.equal(mk(base)[1].picks, 5); assert.ok(!mk({ ...base, skills: [...four, 'Hacking'] })[1].problems.some(p => /skill/.test(p))); assert.ok(mk({ ...base, skills: [...four.slice(1), 'Hacking', 'Driving'] })[1].problems.some(p => /outside/.test(p))); assert.equal(mk({ ...base, cl: 8 })[1].list.length, 4);
});
test('old habits are once per mission, twice from CL8, and come back with a new mission', () => { const [d, x] = mk({ cl: 7, bg: 'Detective' }), f = x.features.find(f => f.group === 'Background'); assert.deepEqual(f.uses, [{ key: 'One More Question/mission', per: 'mission', max: 1 }]); assert.equal(mk({ cl: 8, bg: 'Detective' })[1].features.find(f => f.group === 'Background').uses[0].max, 2); d.state.used[f.uses[0].key] = 1; newMission(d); assert.ok(!d.state.used[f.uses[0].key]); });
test('agents made before backgrounds still work', () => { const [d, x] = mk({ skillset: 'Infiltrator', cl: 3, skills: ['Stealth', 'Deception', 'Sleight of Hand', 'Acrobatics'] }); assert.equal(d.bg, ''); assert.equal(x.prof.size, 4); assert.ok(x.problems.includes('Choose a background') && x.problems.includes('1 skill too many')); });
test('writing your own', () => {
  const own = { job: 'Beekeeper', s: ['Survival', 'Medicine'], kit: 'Survival kit', habit: 'Protocol' }, [d, x] = mk({ skillset: 'Faceman', bg: OWN, own, loose: 'The bees.' }); assert.equal(x.bg.name, 'Beekeeper'); assert.ok(x.prof.has('Survival') && x.kitOk('Survival kit') && x.bg.loose === 'The bees.' && !x.problems.some(p => /background/.test(p)));
  assert.ok(mk({ bg: OWN, own: { ...own, kit: 'Hacking rig' } })[1].problems.includes('Finish your own background')); assert.deepEqual(mk({ bg: OWN, own: { s: ['Survival', 'Survival'], habit: 'x' } })[0].own, { job: '', s: ['Survival', ''], kit: '', habit: '' }); assert.deepEqual(clean(d, R), d);
});
