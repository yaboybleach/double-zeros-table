// Everyone in the Quiet House tonight, and where they go. Angles: 0 looks east, S south, WW west, N north.
const E = 0, S = Math.PI / 2, WW = Math.PI, N = -Math.PI / 2;
const at = (x, y, f, ...look) => ({ x, y, f, look: look.map(a => [a, 1.8]) }), stop = (x, y, f, what, ang, t) => ({ x, y, f, do: what, look: [[ang, t]] });
const inHouse = (x, y) => x >= 9 && x < 41 && y >= 8 && y < 29, garden = (x, y, f) => f === 0 && !inHouse(x, y), on = (...r) => (x, y, f) => r.some(([k, a, b, c, d]) => k === f && x >= a && y >= b && x < c && y < d);
const CARDS = stop(35, 11, 0, 'cards', WW, 14), DEAL = stop(33, 13, 0, 'cards', N, 14), SMOKE = stop(27, 7, 0, 'smoke', N, 11), SCREENS = stop(38, 9, 0, 'screens', N, 8), ROUND = [at(25, 7, 0, S, WW), at(12, 6, 0, WW, S), at(5, 10, 0, S), at(5, 24, 0, N, S), at(11, 32, 0, E, N), at(25, 31, 0, S, N), at(38, 31, 0, E, N), at(44, 25, 0, N), at(44, 16, 0, WW), at(40, 6, 0, WW, S)];
// He walks his list in order, starting partway round
const from = i => [...ROUND.slice(i), ...ROUND.slice(0, i)];
export const CAST = [
  { n: 'the front guard', x: 25, y: 30, f: 0, ang: S, lap: true, dir: 1, home: on([0, 15, 29, 36, 37]), beat: [{ x: 25, y: 30, f: 0, look: [[S, 3], [WW, 2.5], [S, 2], [E, 2.5]] }, ...from(5).slice(1, 5), SMOKE, ...from(5).slice(6)] },
  { n: 'the house guard', key: true, x: 25, y: 20, f: 1, ang: E, home: inHouse, beat: [
    at(25, 20, 1, S, WW), at(33, 11, 1, E), at(37, 23, 1, WW), at(17, 24, 1, WW, N), at(17, 15, 1, N), at(23, 25, 0, WW, E), CARDS, SCREENS, at(35, 20, 0, S, WW), at(16, 21, 0, WW, S), at(18, 14, 0, WW), at(26, 12, 0, WW, N), at(26, 13, 2, E, WW), at(20, 24, 2, WW, N)] },
  { kind: 'camera', n: 'the camera', x: 30, y: 15, f: 0, look: [[0.02, 3], [0.5, 3]] },
  { kind: 'civ', who: 'maid', n: 'the housekeeper', x: 17, y: 14, f: 0, ang: WW, reach: 8, half: 0.7, home: on([0, 9, 8, 20, 18], [1, 20, 8, 30, 14]), beat: [
    stop(17, 14, 0, 'cooking', WW, 9), stop(11, 10, 0, 'cooking', N, 10), at(16, 11, 0, N), at(31, 26, 0, E, N), at(22, 26, 0, N), stop(24, 11, 1, 'sewing', WW, 12), at(14, 25, 1, N, WW), at(16, 24, 0, N)] },
  { kind: 'civ', who: 'owner', n: 'the owner', away: true, x: 43, y: 29, f: 0, ang: N, reach: 9, half: 0.8, home: inHouse, beat: [stop(36, 10, 1, 'safe', N, 6), stop(36, 16, 1, 'desk', N, 20), at(15, 23, 1, WW), stop(33, 21, 0, 'supper', E, 10)] },
];
export const CELLAR = { n: 'the cellar guard', x: 24, y: 23, f: 2, ang: WW, home: (x, y, f) => f === 2, beat: [at(24, 23, 2, WW, N), at(18, 14, 2, E, S), at(26, 13, 2, E, WW), at(34, 21, 2, S, WW), at(20, 24, 2, N, E)] };
// Two guards for each agent. These six come on shift as the team grows.
export const SHIFT = [
  { n: 'the garden guard', x: 25, y: 7, f: 0, ang: S, lap: true, dir: -1, home: garden, beat: from(0) },
  { n: 'the upstairs guard', x: 17, y: 24, f: 1, ang: E, home: (x, y, f) => f === 1, beat: [at(17, 24, 1, E, WW), at(25, 20, 1, E, WW), at(12, 15, 1, N), at(37, 23, 1, N, WW), at(24, 12, 1, E)] },
  { n: 'the kitchen guard', x: 18, y: 14, f: 0, ang: N, home: (x, y, f) => f === 0 && x < 20, beat: [at(18, 14, 0, N, WW), at(16, 21, 0, E, WW), at(12, 27, 0, N, E), at(23, 17, 0, S, E), at(18, 13, 2, E)] },
  { n: 'the lawn guard', x: 38, y: 32, f: 0, ang: N, home: garden, beat: [at(38, 32, 0, N, WW), at(29, 31, 0, E), at(11, 32, 0, N, E), at(40, 32, 0, WW), { ...SMOKE, x: 44, y: 28 }] },
  { n: 'the dining room guard', x: 35, y: 20, f: 0, ang: WW, home: (x, y, f) => f === 0 && x >= 30, beat: [at(35, 20, 0, WW, S), at(37, 16, 0, WW, E), DEAL, at(32, 26, 0, N, E), at(26, 12, 0, S)] },
  { n: 'the study guard', x: 33, y: 11, f: 1, ang: N, home: (x, y, f) => f === 1 && x >= 30, beat: [at(33, 11, 1, N, E), at(39, 12, 1, S), at(37, 23, 1, WW), at(27, 24, 1, N)] },
];
