#!/usr/bin/env node
/**
 * Ablation study runner (docs/article/PROTOCOL.md).
 *
 *   node benchmark/ablation/run.js --out <dir> [--blocks 30] [--variants S0,S1,...]
 *                                  [--seed 1] [--only-block N] [--allow-dirty]
 *
 * Each block runs every variant once in seeded random order, with the app
 * container restarted before every run. One record per run is appended to
 * <dir>/runs.jsonl; rerunning the same command resumes after the last one.
 * --only-block runs one block of the same seeded order (CI: one block per machine).
 * --allow-dirty is for pilots only: main-study runs need committed code.
 */
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseArgs } = require('util');

process.env.BASE_URL ||= 'http://localhost:8082';
process.env.BENCH_CONTAINER ||= 'ucm-bench';
const { restartContainer, waitReady, CONTAINER, BASE_URL } = require('../lib/container');
const { RELATIVE_SPECS } = require('../lib/comparable-specs');
const { startSampler } = require('../lib/resources');
const { chromium } = require('@playwright/test');

const PLAYWRIGHT_DIR = path.resolve(__dirname, '..', '..');
const SELENIUM_DIR = path.resolve(PLAYWRIGHT_DIR, '..', 'Selenium-masters-thesis-code');
// Worktree of the Selenium repo, branch article-s3: S2 with a shared wait helper.
const S3_DIR = `${SELENIUM_DIR}-s3`;
const EXPECTED_TESTS = 42;

const { values: args } = parseArgs({
  options: {
    out: { type: 'string' },
    blocks: { type: 'string', default: '30' },
    variants: { type: 'string', default: 'S0,S1,S2,S3,P0,P1,P2,P3' },
    seed: { type: 'string', default: '1' },
    'only-block': { type: 'string' },
    'allow-dirty': { type: 'boolean', default: false },
  },
});
if (!args.out) throw new Error('--out <dir> is required');
const OUT = path.resolve(args.out);
const RUNS_FILE = path.join(OUT, 'runs.jsonl');
const variants = args.variants.split(',');

const git = (dir, ...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf-8' }).trim();
const version = (dir, pkg) =>
  JSON.parse(fs.readFileSync(path.join(dir, 'node_modules', pkg, 'package.json'), 'utf-8')).version;

/** Mulberry32: small seeded generator, so the run order is reproducible. */
function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(items, next) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Resolves the chromedriver matching Playwright's Chromium, once, before any run. */
function resolveDriver(browser) {
  const { binaryPaths } = require(path.join(SELENIUM_DIR, 'node_modules/selenium-webdriver/common/seleniumManager'));
  // GitHub's machines have a chromedriver for another version on the PATH.
  return binaryPaths(['--browser', 'chrome', '--browser-path', browser, '--skip-driver-in-path', '--output', 'json']).driverPath;
}

function environment() {
  const browser = chromium.executablePath();
  const chromedriver = resolveDriver(browser);
  const chromedriverVersion = execFileSync(chromedriver, ['--version'], { encoding: 'utf-8' }).trim();
  const { browserVersion } = JSON.parse(fs.readFileSync(path.join(PLAYWRIGHT_DIR, 'node_modules/playwright-core/browsers.json'), 'utf-8'))
    .browsers.find((b) => b.name === 'chromium');
  const build = browserVersion.split('.').slice(0, 3).join('.');
  if (!chromedriverVersion.includes(` ${build}.`)) throw new Error(`Chromium ${browserVersion} does not match ${chromedriverVersion}`);
  return {
    playwrightCommit: git(PLAYWRIGHT_DIR, 'rev-parse', 'HEAD'),
    seleniumCommit: git(SELENIUM_DIR, 'rev-parse', 'HEAD'),
    s3Commit: git(S3_DIR, 'rev-parse', 'HEAD'),
    dirty: [PLAYWRIGHT_DIR, SELENIUM_DIR, S3_DIR].some((d) => git(d, 'status', '--porcelain', '--untracked-files=no') !== ''),
    appImage: execFileSync('docker', ['inspect', CONTAINER, '--format', '{{.Config.Image}}'], { encoding: 'utf-8' }).trim(),
    otherContainers: execFileSync('docker', ['ps', '--format', '{{.Names}}'], { encoding: 'utf-8' })
      .trim().split('\n').filter((n) => n !== CONTAINER),
    playwright: version(PLAYWRIGHT_DIR, '@playwright/test'),
    seleniumWebdriver: version(SELENIUM_DIR, 'selenium-webdriver'),
    mocha: version(SELENIUM_DIR, 'mocha'),
    browser,
    chromedriver,
    browserVersion,
    chromedriverVersion,
    node: process.version,
    os: `${os.type()} ${os.release()}`,
    cpu: os.cpus()[0].model.trim(),
    cores: os.cpus().length,
    memoryGb: Math.round(os.totalmem() / 2 ** 30),
    runnerImage: process.env.ImageVersion && `${process.env.ImageOS} ${process.env.ImageVersion}`,
    variants,
    seed: Number(args.seed),
  };
}

/** Both runners start via node directly, so no npm/npx startup is measured. */
function command(variant, reportFile) {
  const specs = RELATIVE_SPECS.map((s) => `tests/${s}`);
  if (variant.startsWith('P')) {
    return {
      cwd: PLAYWRIGHT_DIR,
      argv: ['node_modules/@playwright/test/cli.js', 'test', '-c', 'playwright.bench.config.ts', ...specs],
      env: { PLAYWRIGHT_JSON_OUTPUT_NAME: reportFile },
    };
  }
  return {
    cwd: variant === 'S3' ? S3_DIR : SELENIUM_DIR,
    argv: ['node_modules/mocha/bin/mocha.js', '--retries', '0', '--reporter', 'json', '--reporter-option', `output=${reportFile}`],
    // Playwright strips types without checking them; do the same here.
    env: { TS_NODE_TRANSPILE_ONLY: 'true' },
  };
}

/** Returns [{ test, passed, error }] for the 42 compared tests (setup logins excluded). */
function readResults(variant, reportFile) {
  if (!fs.existsSync(reportFile)) return [];
  const report = JSON.parse(fs.readFileSync(reportFile, 'utf-8'));
  if (variant.startsWith('S')) {
    // Failed hooks appear only in `failures`; tests they skipped appear nowhere.
    const failed = new Map(report.failures.map((f) => [f.fullTitle, f.err.message]));
    const names = new Set([...report.tests.map((t) => t.fullTitle), ...failed.keys()]);
    return [...names].map((test) => ({ test, passed: !failed.has(test), error: failed.get(test) }));
  }
  const results = [];
  const walk = (suite, trail) => {
    for (const child of suite.suites || []) walk(child, [...trail, child.title]);
    for (const spec of suite.specs || []) {
      for (const t of spec.tests) {
        if (t.projectName === 'setup' && t.status === 'expected') continue;
        const last = t.results.at(-1);
        results.push({
          test: `[${t.projectName}] ${[...trail, spec.title].join(' > ')}`,
          passed: last?.status === 'passed',
          error: last?.error?.message,
        });
      }
    }
  };
  for (const s of report.suites || []) walk(s, [s.title]);
  return results;
}

/** Runs one suite to its end, measuring wall time, CPU and memory. */
async function measure(argv, options, sampler) {
  const t = performance.now();
  const child = spawn(process.execPath, argv, { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
  sampler.start(child.pid);
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf-8').on('data', (d) => (stdout += d));
  child.stderr.setEncoding('utf-8').on('data', (d) => (stderr += d));
  const exitCode = await new Promise((resolve, reject) => child.on('error', reject).on('close', resolve));
  const wallMs = Math.round(performance.now() - t);
  return { wallMs, exitCode, stdout, stderr, resources: await sampler.stop() };
}

async function runOnce(variant, block, order, env, sampler) {
  restartContainer();
  await waitReady();
  const id = `${String(block).padStart(2, '0')}-${variant}`;
  const files = Object.fromEntries(
    [['report', 'report.json'], ['timing', 'timing.jsonl'], ['log', 'output.log']]
      .map(([k, suffix]) => [k, path.join(OUT, 'raw', `${id}-${suffix}`)]),
  );
  for (const f of Object.values(files)) fs.rmSync(f, { force: true }); // leftovers of an interrupted run
  const { cwd, argv, env: extra } = command(variant, files.report);
  const startedAt = new Date().toISOString();
  const { wallMs, exitCode, stdout, stderr, resources } = await measure(argv, {
    cwd,
    env: {
      ...process.env, ...extra, CI: 'true', HEADLESS: 'true', BASE_URL, VARIANT: variant,
      TIMING_FILE: files.timing, CHROME_BINARY: env.browser, CHROMEDRIVER: env.chromedriver,
    },
  }, sampler);
  fs.writeFileSync(files.log, `${stdout}\n--- stderr ---\n${stderr}`);

  const tests = readResults(variant, files.report);
  const failures = tests.filter((x) => !x.passed).map(({ test, error }) => ({ test, error: error?.slice(0, 500) }));
  const passed = tests.length - failures.length;
  const phases = { session: 0, login: 0, close: 0, body: 0 };
  if (fs.existsSync(files.timing)) {
    for (const line of fs.readFileSync(files.timing, 'utf-8').trim().split('\n')) {
      const entry = JSON.parse(line);
      for (const p of Object.keys(phases)) phases[p] += entry[p];
    }
  }
  for (const p of Object.keys(phases)) phases[p] = Math.round(phases[p]);
  // Everything outside the tests: runner startup, compilation, final shutdown.
  phases.runner = wallMs - phases.session - phases.login - phases.close - phases.body;

  return { variant, block, order, startedAt, wallMs, exitCode, passed, notPassed: EXPECTED_TESTS - passed, failures, phases, resources };
}

async function main() {
  fs.mkdirSync(path.join(OUT, 'raw'), { recursive: true });
  const env = environment();
  if (env.dirty && !args['allow-dirty']) throw new Error('Uncommitted changes: commit first, or use --allow-dirty for a pilot');

  const envFile = path.join(OUT, 'environment.json');
  if (fs.existsSync(envFile)) {
    const before = JSON.parse(fs.readFileSync(envFile, 'utf-8'));
    const changed = Object.keys(env).filter((k) => JSON.stringify(env[k]) !== JSON.stringify(before[k]));
    if (changed.length) throw new Error(`Cannot resume, environment changed: ${changed.join(', ')}`);
  } else {
    fs.writeFileSync(envFile, JSON.stringify(env, null, 2) + '\n');
  }

  const done = new Set(
    fs.existsSync(RUNS_FILE)
      ? fs.readFileSync(RUNS_FILE, 'utf-8').trim().split('\n').filter(Boolean).map((l) => {
          const r = JSON.parse(l);
          return `${r.block}/${r.variant}`;
        })
      : [],
  );

  const sampler = await startSampler();
  const next = random(env.seed);
  for (let block = 1; block <= Number(args.blocks); block++) {
    const order = shuffled(variants, next);
    if (args['only-block'] && Number(args['only-block']) !== block) continue;
    for (const [i, variant] of order.entries()) {
      if (done.has(`${block}/${variant}`)) continue;
      const r = await runOnce(variant, block, i + 1, env, sampler);
      fs.appendFileSync(RUNS_FILE, JSON.stringify(r) + '\n');
      console.log(`${r.startedAt} block ${block} ${variant}: ${r.wallMs} ms, ${r.passed}/${EXPECTED_TESTS} passed`, JSON.stringify(r.phases), JSON.stringify(r.resources));
    }
  }
  sampler.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
