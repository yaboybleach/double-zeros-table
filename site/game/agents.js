// Turns a sheet from the table into what the game needs. Everyone carries the mission's standard kit, so only the agent's own numbers count.
import { clean, derive } from '../rules.js';

export function agentOf(data, codename, R) {
  const d = clean(data, R), x = derive(d, R), kit = x.kits.find(k => k.n === 'Lockpicking kit'), inf = d.skillset === 'Infiltrator', bonus = Object.fromEntries(Object.keys(R.skill).map(n => [n, x.skill(n)]).filter(q => Number.isFinite(q[1])));
  const sheet = { name: String(codename || 'Agent').slice(0, 24), cls: d.skillset, cl: d.cl, mods: x.m, st: x.st, saves: x.saveProf, pb: x.pb, skills: [...x.prof, ...x.expert].filter((n, i, l) => l.indexOf(n) === i), bonus, hp: x.max, ac: x.ac, downMax: x.downMax, speed: x.speed, sp: x.sp,
    ghost: inf, quick: inf && d.cl >= 2, silent: inf && d.cl >= 3, medic: d.feats.includes('Field Medic') || d.specs.includes('Field Medic'), medkit: x.medkit, stealth: bonus.Stealth, picks: kit ? kit.mod : x.m[1], hands: bonus['Sleight of Hand'], search: bonus.Investigation, climb: bonus.Athletics, tech: bonus.Hacking, force: bonus.Breaching, med: bonus.Medicine, spares: kit ? 3 : 1, coins: 2 };
  // What the features say stays in the player's own browser. Teammates' browsers only get the numbers.
  return { sheet, about: '', features: x.features.map(f => [f.group, f.n, f.text.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()]) };
}
