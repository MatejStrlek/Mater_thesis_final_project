/** Statistics used by the ablation study (docs/article/PROTOCOL.md, "Analysis"). */

const sum = (a) => a.reduce((x, y) => x + y, 0);

function median(values) {
  const s = [...values].sort((x, y) => x - y);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Percentile bootstrap 95 % CI of the median, seeded so reports are reproducible. */
function medianCI(values, resamples = 10000, seed = 1) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const medians = Array.from({ length: resamples }, () =>
    median(values.map(() => values[Math.floor(next() * values.length)])),
  ).sort((x, y) => x - y);
  return [medians[Math.floor(0.025 * resamples)], medians[Math.ceil(0.975 * resamples) - 1]];
}

/** Two-sided normal tail probability (Abramowitz & Stegun 7.1.26 is too coarse; series/continued fraction). */
function twoSidedP(z) {
  const x = Math.abs(z);
  if (x < 3) {
    let term = x;
    let total = x;
    for (let k = 1; k < 200; k++) {
      term *= (x * x) / (2 * k + 1);
      total += term;
    }
    return 1 - 2 * total * (Math.exp((-x * x) / 2) / Math.sqrt(2 * Math.PI));
  }
  let f = 0;
  for (let k = 100; k > 0; k--) f = k / (x + f);
  return (2 * Math.exp((-x * x) / 2)) / Math.sqrt(2 * Math.PI) / (x + f);
}

/** Mann-Whitney U, two-sided, normal approximation with tie and continuity correction. */
function mannWhitney(a, b) {
  const all = [...a.map((v) => [v, 0]), ...b.map((v) => [v, 1])].sort((x, y) => x[0] - y[0]);
  const n = all.length;
  let rankSumA = 0;
  let ties = 0;
  for (let i = 0; i < n; ) {
    let j = i;
    while (j < n && all[j][0] === all[i][0]) j++;
    const rank = (i + j + 1) / 2;
    for (let k = i; k < j; k++) if (all[k][1] === 0) rankSumA += rank;
    ties += (j - i) ** 3 - (j - i);
    i = j;
  }
  const u = rankSumA - (a.length * (a.length + 1)) / 2;
  const mean = (a.length * b.length) / 2;
  const sd = Math.sqrt(((a.length * b.length) / 12) * (n + 1 - ties / (n * (n - 1))));
  const z = sd === 0 ? 0 : Math.max(0, Math.abs(u - mean) - 0.5) / sd;
  return { u, p: twoSidedP(z) };
}

/** Cliff's delta: P(a > b) - P(a < b). */
const cliffsDelta = (a, b) => sum(a.map((x) => sum(b.map((y) => Math.sign(x - y))))) / (a.length * b.length);

/** Fisher's exact test, two-sided, for k1 of n1 against k2 of n2. */
function fisher(k1, n1, k2, n2) {
  const lf = [0];
  for (let i = 1; i <= n1 + n2; i++) lf[i] = lf[i - 1] + Math.log(i);
  const choose = (n, k) => lf[n] - lf[k] - lf[n - k];
  const k = k1 + k2;
  const prob = (x) => Math.exp(choose(n1, x) + choose(n2, k - x) - choose(n1 + n2, k));
  const observed = prob(k1);
  let p = 0;
  for (let x = Math.max(0, k - n2); x <= Math.min(k, n1); x++) if (prob(x) <= observed * (1 + 1e-7)) p += prob(x);
  return Math.min(1, p);
}

/** Holm-adjusted p-values, in input order. */
function holm(ps) {
  const order = ps.map((p, i) => [p, i]).sort((x, y) => x[0] - y[0]);
  const adjusted = [];
  let max = 0;
  order.forEach(([p, i], rank) => {
    max = Math.max(max, Math.min(1, p * (ps.length - rank)));
    adjusted[i] = max;
  });
  return adjusted;
}

module.exports = { median, medianCI, twoSidedP, mannWhitney, cliffsDelta, fisher, holm };
