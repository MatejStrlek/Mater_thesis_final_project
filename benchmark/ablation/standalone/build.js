/**
 * Builds each variant as the suite a team would have if it had only that
 * variant: no switches between variants, no timing code, no Firefox support
 * and no specs outside the 42 compared tests. Everything else comes unchanged
 * from the measured commits; the files that replace measured ones are next to
 * this script, one folder per variant (S3 shares S2's session handling).
 *
 *   node benchmark/ablation/standalone/build.js [--run] [variant ...]
 *
 * writes to .standalone/<variant>; --run also runs each built suite against
 * BENCH_CONTAINER / BASE_URL and fails unless all 42 tests pass.
 */

const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { RELATIVE_SPECS } = require('../../lib/comparable-specs');

const PLAYWRIGHT_DIR = path.resolve(__dirname, '..', '..', '..');
const SELENIUM_DIR = path.resolve(PLAYWRIGHT_DIR, '..', 'Selenium-masters-thesis-code');
const OUT = path.join(PLAYWRIGHT_DIR, '.standalone');
const VARIANTS = ['S0', 'S1', 'S2', 'S3', 'P0', 'P1', 'P2', 'P3'];
const SPECS = RELATIVE_SPECS.map((s) => `tests/${s}`);

const git = (repo, ...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf-8', maxBuffer: 1 << 26 });

/** Files of `ref` under the given paths, as { path: content } with LF endings. */
function filesAt(repo, ref, paths) {
  const names = git(repo, 'ls-tree', '-r', '--name-only', ref, '--', ...paths).trim().split('\n');
  return Object.fromEntries(names.map((n) => [n, git(repo, 'show', `${ref}:${n}`).replace(/\r\n/g, '\n')]));
}

/** Replaces a pattern that must occur exactly once. */
function edit(files, file, pattern, replacement) {
  const count = files[file].match(new RegExp(pattern.source, pattern.flags + 'g'))?.length ?? 0;
  if (count !== 1) throw new Error(`${file}: expected one match of ${pattern}, found ${count}`);
  files[file] = files[file].replace(pattern, () => replacement);
}

function overlay(files, variant) {
  const root = path.join(__dirname, variant);
  for (const entry of fs.readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const full = path.join(entry.parentPath, entry.name);
    const name = path.relative(root, full).replace(/\\/g, '/');
    files[name] = fs.readFileSync(full, 'utf-8').replace(/\r\n/g, '\n');
  }
}

function selenium(variant) {
  const files = filesAt(SELENIUM_DIR, variant === 'S3' ? 'study-v2-s3' : 'study-v1', ['pages', 'utils', ...SPECS, 'tsconfig.json']);
  delete files['utils/timing.ts'];
  overlay(files, variant === 'S3' ? 'S2' : variant);

  const driver = 'utils/driver.ts';
  edit(files, driver, /import \* as fs from 'fs';\n/, '');
  edit(files, driver, /import \* as firefox from .*\n/, '');
  edit(files, driver, /import \{ DOWNLOAD_DIR \} from .*\n/, '');
  edit(files, driver, / {2}if \(process\.env\.BROWSER === 'firefox'\) \{\n[\s\S]*?\n {2}\}\n\n/, '');
  edit(files, driver, / {2}if \(process\.env\.CHROME_BINARY\) .*\n/, '');
  edit(files, driver, / {2}if \(process\.env\.CHROMEDRIVER\) .*\n/, '');
  edit(files, driver, / {2}const builder = (.*;)\n[\s\S]*? {2}return builder\.build\(\);\n/, '  return new Builder().forBrowser(\'chrome\').setChromeOptions(options).build();\n');
  edit(files, 'utils/downloads.ts', / {2}if \(process\.env\.BROWSER !== 'firefox'\) \{\n([\s\S]*?\n) {2}\}\n/,
    '  await (driver as unknown as { setDownloadPath(path: string): Promise<void> }).setDownloadPath(DOWNLOAD_DIR);\n');
  return files;
}

function playwright(variant) {
  // study-v2 only moved `expect` into utils/expect.ts, which P3 needs.
  const reusesLogin = variant === 'P0' || variant === 'P3';
  const files = filesAt(PLAYWRIGHT_DIR, variant === 'P3' ? 'study-v2' : 'study-v1', [
    'pages', 'fixtures/index.ts', 'utils/env.ts', 'utils/test-data.ts', ...SPECS, ...(reusesLogin ? ['tests/auth.setup.ts'] : []),
  ]);
  overlay(files, variant);
  edit(files, 'fixtures/index.ts', /from '\.\/variants'/, reusesLogin ? "from '@playwright/test'" : "from './session'");
  if (!reusesLogin) {
    edit(files, 'utils/env.ts', /import type \{ Role \} from .*\n\n/, '');
    edit(files, 'utils/env.ts', /\n\/\*\* Where tests\/auth\.setup\.ts[\s\S]*?\n\}\n/, '');
  }
  return files;
}

/** The variant's files as { path: content }. */
const build = (variant) => (variant.startsWith('S') ? selenium(variant) : playwright(variant));

function write(variant) {
  const dir = path.join(OUT, variant);
  fs.rmSync(dir, { recursive: true, force: true });
  for (const [name, content] of Object.entries(build(variant))) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}

function run(variant, dir) {
  const report = path.join(dir, 'report.json');
  const modules = path.join(SELENIUM_DIR, 'node_modules');
  const argv = variant.startsWith('S')
    ? [path.join(modules, 'mocha/bin/mocha.js'), '--reporter', 'json', '--reporter-option', `output=${report}`]
    : [path.join(PLAYWRIGHT_DIR, 'node_modules/@playwright/test/cli.js'), 'test', '--reporter=json'];
  const { status, stdout, stderr } = spawnSync(process.execPath, argv, {
    cwd: dir,
    encoding: 'utf-8',
    maxBuffer: 1 << 26,
    env: { ...process.env, NODE_PATH: modules, TS_NODE_TRANSPILE_ONLY: 'true', HEADLESS: 'true', PLAYWRIGHT_JSON_OUTPUT_NAME: report, VARIANT: '' },
  });
  if (!fs.existsSync(report)) throw new Error(`${variant}: no report\n${stdout}\n${stderr}`);
  const { stats } = JSON.parse(fs.readFileSync(report, 'utf-8'));
  const setupLogins = variant === 'P0' || variant === 'P3' ? 3 : 0;
  const passed = (stats.passes ?? stats.expected) - setupLogins;
  const failed = stats.failures ?? stats.unexpected + stats.flaky;
  return { ok: status === 0 && passed === 42 && failed === 0, passed, failed, stdout };
}

module.exports = { VARIANTS, build, SELENIUM_DIR };

if (require.main === module) {
  const { restartContainer, waitReady } = require('../../lib/container');
  const args = process.argv.slice(2);
  const wanted = args.filter((a) => a !== '--run');
  (async () => {
    for (const variant of wanted.length ? wanted : VARIANTS) {
      const dir = write(variant);
      if (!args.includes('--run')) continue;
      restartContainer();
      await waitReady();
      const { ok, passed, failed, stdout } = run(variant, dir);
      console.log(`${variant}: ${passed}/42 passed, ${failed} failed`);
      if (!ok) {
        console.log(stdout.slice(-3000));
        process.exitCode = 1;
      }
    }
  })();
}
