import test from 'node:test'; import assert from 'node:assert/strict';
import { raise, slipsFor, medals, breaks } from '../site/alarm.js';
const Q = { alarm: 0, slips: 0, cooled: false }, run = (s, t, ...l) => l.reduce((s, w) => raise(s, t, w), s), at = s => [s.alarm, s.slips];
test('three slips raise the level, two on Extreme', () => {
  assert.equal(slipsFor(2), 3); assert.deepEqual(at(run(Q, 1, 'slip', 'slip')), [0, 2]); assert.deepEqual(at(run(Q, 1, 'slip', 'slip', 'slip')), [1, 0]); assert.deepEqual(at(run(Q, 3, 'slip', 'slip')), [1, 0]);
  assert.deepEqual(at(run(Q, 1, ...Array(9).fill('slip'))), [3, 0]); assert.deepEqual(at(run(Q, 1, ...Array(12).fill('slip'))), [3, 0]); assert.deepEqual(at(run(Q, 1, 'slip', 'unslip', 'unslip')), [0, 0]);
});
test('a report goes straight to Alert, an alarm to Lockdown, and neither lowers it', () => {
  assert.deepEqual(at(run(Q, 1, 'slip', 'alert')), [2, 0]); assert.deepEqual(at(run(Q, 1, 'siren')), [3, 0]); assert.deepEqual(at(run(Q, 1, 'siren', 'alert')), [3, 0]); assert.deepEqual(at(run(Q, 1, 'alert', 'slip', 'alert')), [2, 1]);
});
test('only Suspicious cools off, and only one check can do it', () => {
  const s = run(Q, 1, 'slip', 'slip', 'slip', 'slip'); assert.deepEqual(at(raise(s, 1, 'time')), [0, 0]); const c = raise(s, 1, 'talk'); assert.deepEqual(at(c), [0, 0]); assert.equal(c.cooled, true);
  assert.deepEqual(at(run(c, 1, 'slip', 'slip', 'slip', 'talk')), [1, 0]); assert.deepEqual(at(run(Q, 1, 'alert', 'time', 'talk')), [2, 0]); assert.deepEqual(at(raise(run(Q, 1, 'siren'), 1, '1')), [1, 0]);
});
test('medals follow the Leveling table', () => {
  assert.equal(medals('Clean', 1, 0), 4); assert.equal(medals('Dirty', 2, 1), 5); assert.equal(medals('Failed', 3, 1), 3); assert.equal(medals('Clean', 3, 2), 8);
  assert.equal(breaks('Cover', 2), true); assert.equal(breaks('Breach', 3), false); assert.equal(breaks('', 1), false);
});
