// The mission rules: budgets by threat level, the site's alarm and the medals. No page code here, so tests can run it.
export const PHASES = ['Briefing', 'Planning', 'Infiltration', 'Execution', 'Exfiltration', 'Debrief'], THREATS = ['Low', 'Medium', 'High', 'Extreme'], ALARMS = ['Quiet', 'Suspicious', 'Alert', 'Lockdown'];
export const BUDGET = [[4, 0, 1], [3, 4, 2], [2, 8, 2], [1, 12, 3]], RESPONSE = [10, 8, 6, 4]; // questions, shared Requisition and contingencies; rounds until help arrives
export const EFFECT = ['No effect yet.', 'Enemy Perception and cover check DCs go up by 2.', 'Enemy Perception and cover check DCs go up by 5. The result is Dirty at best.', 'Enemy Perception and cover check DCs go up by 5, and agents are Hunted. The result is Dirty at best.'];
export const slipsFor = threat => (threat === 3 ? 2 : 3);
// What something does to the alarm. Slips fill up a level and then start again. Alert and Lockdown never come back down by themselves.
export function raise({ alarm, slips, cooled }, threat, what) {
  const to = n => ({ alarm: Math.max(alarm, n), slips: n > alarm ? 0 : slips, cooled });
  if (what === 'slip') return alarm >= 3 ? { alarm, slips: 0, cooled } : slips + 1 >= slipsFor(threat) ? to(alarm + 1) : { alarm, slips: slips + 1, cooled };
  if (what === 'unslip') return { alarm, slips: Math.max(0, slips - 1), cooled }; if (what === 'alert') return to(2); if (what === 'siren') return to(3);
  if (what === 'time') return alarm === 1 ? { alarm: 0, slips: 0, cooled } : { alarm, slips, cooled };
  if (what === 'talk') return alarm === 1 && !cooled ? { alarm: 0, slips: 0, cooled: true } : { alarm, slips, cooled };
  return { alarm: Math.min(3, Math.max(0, +what || 0)), slips: 0, cooled };
}
// Medals each agent earns, before any commendation: the main objective, how clean it was, secondary objectives and the threat level.
export const medals = (result, threat, goals) => (result === 'Failed' ? 0 : 2 + (result === 'Clean' ? 2 : 1)) + goals + [0, 0, 1, 2][threat];
export const breaks = (approach, alarm) => alarm >= 2 && approach !== 'Breach'; // loud was the plan on a Breach
