#!/usr/bin/env node
/** Checks stats.js against values worked out by hand or from standard tables. */
const assert = require('assert');
const { median, medianCI, twoSidedP, mannWhitney, cliffsDelta, fisher, holm } = require('./stats');

const near = (actual, expected, tolerance) =>
  assert(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);

assert.equal(median([3, 1, 2]), 2);
assert.equal(median([4, 1, 3, 2]), 2.5);

near(twoSidedP(0), 1, 1e-12);
near(twoSidedP(1.959964), 0.05, 1e-6);
near(twoSidedP(3.290527), 0.001, 1e-8);
near(twoSidedP(2.9999999), twoSidedP(3), 1e-8); // both branches agree where they meet

// Complete separation, n = 15 each: U = 0, z = (112.5 - 0.5) / sqrt(225 * 31 / 12)
const low = Array.from({ length: 15 }, (_, i) => i);
const high = low.map((x) => x + 100);
assert.equal(mannWhitney(low, high).u, 0);
near(mannWhitney(low, high).p, twoSidedP(112 / Math.sqrt((225 * 31) / 12)), 1e-15);
near(mannWhitney(low, high).p, 3.39e-6, 1e-7);
near(mannWhitney(low, low).p, 1, 1e-12);

assert.equal(cliffsDelta(high, low), 1);
assert.equal(cliffsDelta(low, low), 0);
near(cliffsDelta([1, 2], [2, 3]), -0.75, 1e-12);

// 10/15 vs 0/15 (the thesis H2 data): 2 * C(15,10) / C(30,10)
near(fisher(10, 15, 0, 15), (2 * 3003) / 30045015, 1e-10);
near(fisher(3, 4, 1, 4), 34 / 70, 1e-10); // the lady tasting tea
assert.equal(fisher(0, 30, 0, 30), 1);

holm([0.01, 0.04, 0.03]).forEach((p, i) => near(p, [0.03, 0.06, 0.06][i], 1e-12));

const [lo, hi] = medianCI(low);
assert(lo < 7 && hi > 7 && lo >= 0 && hi <= 14);

console.log('stats.js: all checks passed');
