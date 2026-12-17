// Finds the grid printed on a map picture. Grid lines are evenly spaced edges, so we look for the spacing at which edges repeat.
export function findGrid(px, W, H, lo = 14) {
  const gray = (x, y) => { const i = (y * W + x) * 4; return px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11; };
  const axis = (n, m, at) => {
    const g = new Float64Array(n), st = Math.max(1, Math.floor(m / 500)); for (let a = 1; a < n - 1; a++) for (let c = 0; c < m; c += st) g[a] += Math.min(40, Math.abs(2 * at(a, c) - at(a - 1, c) - at(a + 1, c))); // thin lines stand out, however faint
    const s = new Float64Array(n); for (let a = 0; a < n; a++) { let t = 0, k = 0; for (let d = -6; d <= 6; d++) if (g[a + d] !== undefined) { t += g[a + d]; k++; } s[a] = Math.max(0, g[a] - t / k); }
    const top = [...s].sort((p, q) => q - p)[Math.floor(n / 60)] || 1; for (let a = 0; a < n; a++) s[a] = Math.min(s[a], top); // one strong wall shouldn't outweigh fifty grid lines
    const mean = s.reduce((p, q) => p + q, 0) / n || 1, comb = (p, o) => { let t = 0, k = 0; for (let a = o; a < n - 1; a += p) { const i = Math.floor(a), f = a - i; t += Math.max(s[i] * (1 - f) + s[i + 1] * f, 0.7 * Math.max(s[i], s[i + 1])); k++; } return k < 3 ? 0 : t / k / mean; };
    const ac = []; let max = 0; for (let p = lo; p < Math.min(260, n / 3); p++) { let t = 0; for (let a = 0; a + p < n; a++) t += s[a] * Math.max(s[a + p], 0.6 * (s[a + p + 1] || 0), 0.6 * s[a + p - 1]); ac[p] = t / (n - p); if (ac[p] > max) max = ac[p]; }
    const first = ac.findIndex((v, p) => v > 0.72 * max && v >= (ac[p - 1] || 0) && v >= (ac[p + 1] || 0)); if (first < 0) return null;
    let best = { v: 0 }; for (let p = first - 1.5; p <= first + 1.5; p += 0.02) for (let o = 0; o < p; o += 0.5) { const v = comb(p, o); if (v > best.v) best = { v, p, o }; } return best;
  };
  const x = axis(W, H, gray), y = axis(H, W, (a, c) => gray(c, a)); if (!x?.p || !y?.p) return null;
  return { cw: x.p, ch: y.p, ox: x.o + 0.5, oy: y.o + 0.5, sure: Math.min(x.v, y.v) > 2.2 && Math.abs(x.p - y.p) < x.p * 0.06 };
}
