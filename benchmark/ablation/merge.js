#!/usr/bin/env node
/**
 * Joins the blocks of a CI batch, one machine each, into one data set:
 *   node benchmark/ablation/merge.js <dir with block-N/results> <out dir>
 * environments.json keeps what differs between machines, environment.json the rest.
 * The discarded warm-up runs go to warmup.jsonl, which no analysis reads.
 */
const fs = require('fs');
const path = require('path');

const [from, out] = process.argv.slice(2).map((p) => path.resolve(p));
fs.mkdirSync(path.join(out, 'raw'), { recursive: true });

const readRuns = (file) => fs.readFileSync(file, 'utf-8').trim().split('\n').map((l) => JSON.parse(l));
const runs = [];
const warmup = [];
const environments = {};
for (const name of fs.readdirSync(from).filter((n) => /^block-\d+$/.test(n))) {
  const dir = path.join(from, name, 'results');
  if (!fs.existsSync(path.join(dir, 'runs.jsonl'))) {
    console.error(`${name}: no runs`);
    continue;
  }
  runs.push(...readRuns(path.join(dir, 'runs.jsonl')));
  const warmupFile = path.join(from, name, 'warmup', 'runs.jsonl');
  if (fs.existsSync(warmupFile)) warmup.push(...readRuns(warmupFile).map((r) => ({ ...r, block: Number(name.slice(6)) })));
  environments[Number(name.slice(6))] = JSON.parse(fs.readFileSync(path.join(dir, 'environment.json'), 'utf-8'));
  fs.cpSync(path.join(dir, 'raw'), path.join(out, 'raw'), { recursive: true });
}
if (!runs.length) throw new Error(`No runs under ${from}`);

const all = Object.values(environments);
const same = (key) => all.every((e) => JSON.stringify(e[key]) === JSON.stringify(all[0][key]));
const mustMatch = ['playwrightCommit', 'seleniumCommit', 's3Commit', 'appImage', 'playwright', 'seleniumWebdriver', 'mocha', 'browserVersion', 'chromedriverVersion', 'node', 'seed', 'variants'];
const different = mustMatch.filter((key) => !same(key));
if (different.length) throw new Error(`Blocks cannot be joined, they differ in: ${different.join(', ')}`);

const pick = (e, keep) => Object.fromEntries(Object.entries(e).filter(([key]) => keep(key)));
runs.sort((a, b) => a.block - b.block || a.order - b.order);
fs.writeFileSync(path.join(out, 'runs.jsonl'), runs.map((r) => JSON.stringify(r) + '\n').join(''));
fs.writeFileSync(path.join(out, 'warmup.jsonl'), warmup.sort((a, b) => a.block - b.block).map((r) => JSON.stringify(r) + '\n').join(''));
fs.writeFileSync(path.join(out, 'environment.json'), JSON.stringify(pick(all[0], same), null, 2) + '\n');
fs.writeFileSync(path.join(out, 'environments.json'), JSON.stringify(
  Object.fromEntries(Object.entries(environments).map(([block, e]) => [block, pick(e, (key) => !same(key))])), null, 2) + '\n');
console.log(`${runs.length} runs from ${all.length} blocks`);
