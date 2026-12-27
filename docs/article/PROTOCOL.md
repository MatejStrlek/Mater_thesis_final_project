# Study protocol: framework vs. suite design in Playwright and Selenium

**Status: registered 2026-12-25**, git tag `protocol-v1` in this repo;
`study-v1` marks the measured code in both repos. No main-study run was made
before these tags. The thresholds were drafted (commit 28cae91) before the
six-variant pilot described below and were not changed after it. Each tag
`protocol-v1` to `protocol-v5` holds the text as it was at that point; later
edits for wording do not change what was registered.

**Amendment 1, 2026-12-25** (tag `protocol-v2`), made after seeing the results of
batch A and before its repeat:

- **What happened.** Batch A (`results/batch-a-local`, 180 runs, no failures)
  shifted partway. From about 13:59 to 15:14 local time (blocks 12-27, plus the
  last run of block 11) the Selenium variants were slower: S0 by about 2 s, S1
  by 5 s, S2 by 3 s. The Playwright variants were not. Windows logged session
  state changes at 13:58:57 and 15:13:53, matching both ends. The likely
  trigger is the screen turning off or locking; this is not confirmed.
- **Why it matters.** S2 -> P0 is 13.0 % in the full batch but 2.5 % outside the
  shifted blocks, so the H1 verdict depends on them.
- **Change.** All variants are measured again as batch B
  (`results/batch-b-local`), with the screen on and unlocked throughout. n, seed,
  the original comparisons, their analysis and thresholds are unchanged.
- **Added: S3 and P3**, so batch B has 8 variants and 240 runs. Definitions are
  under "Variants". S2 -> S3, P3 -> P0 and S3 -> P0 are secondary comparisons of
  the waiting strategy, a Holm family of their own, with no threshold. S3 has not
  had its expert review yet; if the review changes it, S2 and S3 are repeated.
- **Added: CPU and memory** of the test side, sampled every 500 ms over the
  run's whole process tree (runner, drivers, browsers; not the app container).
  Memory is private bytes, so pages shared by browser processes count once.
- **Pilot of batch B**, not part of the data: one run of each variant (all 42/42):
  S0 61.5 s, S1 32.4 s, S2 30.3 s, S3 26.4 s, P2 43.7 s, P1 29.1 s, P0 27.6 s,
  P3 31.6 s. Four more runs each of P0 and P3 had medians of 26.3 s and 26.7 s.
- **Reporting.** Batch B is the primary data set. Batch A is reported in full
  beside it, with this explanation; the two are not pooled and no blocks are
  dropped from either.
- **Drift check.** Medians per third of the blocks are reported for each
  variant. This is descriptive and does not change a verdict.

**Amendment 2, 2026-12-25**, made after batch B: how RQ3 is measured. RQ3 is
descriptive and has no threshold.

- **What is counted.** The measured code selects variants with a switch and
  contains timing code, which would charge every variant for all of them. So each
  variant is rebuilt as a standalone suite (`benchmark/ablation/standalone`)
  with only its own code: no switches, timing, Firefox support or specs outside the
  42 tests. The rest comes unchanged from the measured commits. Each standalone suite
  passes all 42 tests. These suites are counted, not timed.
- **Metrics** (`benchmark/ablation/code-metrics.js`, TypeScript parser):
  SLOC is lines with at least one token, so comments and blank lines do not
  count. Cyclomatic complexity is summed over functions: functions plus decision
  points (if, ?:, loops, case, catch, &&, ||, ??). Locators are calls that create
  one (`By.*`, `getBy*`, `locator`), counted where they are written; calls to
  Selenium's label helpers are listed separately, because one locator serves
  them all.
- **Cost of a step** is the lines added and removed between two standalone
  suites, ignoring comments and blank lines.
- **Unused code.** The Playwright suite also serves specs outside this study, so
  sizes are also given without declarations that nothing uses.

**Amendment 3, 2026-12-27** (tag `protocol-v3`), made after batch B and before any
CI run: batch C, the CI part of RQ4.

- **What runs.** The same 8 variants and commits of the suites on GitHub Actions
  `ubuntu-latest` (`.github/workflows/ablation.yml`), 30 blocks, seed 1. Each block
  is a job on its own fresh machine and runs every variant once, one after the
  other, so each comparison has both sides on every machine. The jobs run in
  parallel, each with its own application container.
- **Same as locally:** pinned application image, browser and driver versions,
  Node version, retries, timeouts, one worker, container restart before every run.
- **Different from locally:** Linux, fewer cores, machines whose CPU model may
  vary (recorded per block), no other containers, and two warm-up runs (S3, P2)
  per machine that are discarded, because a fresh machine has cold disk caches.
- **Analysis.** The same comparisons, tests and thresholds, reported separately
  from batch B and never pooled with it. RQ4 is answered yes for a hypothesis if
  its verdict is the same as in batch B. Reductions within each block are added as
  a description, because machines differ. The drift check says little here,
  since blocks run in parallel.
- **CPU and memory** come from a cgroup instead of a Windows job object. Memory is
  anonymous memory, so its absolute values are not compared with batch B.
- **Repeats.** A test failure never stops a job and stays in the data. A job that
  dies for another reason (machine lost, download failed) is repeated whole, and
  each repeat is reported.
- **Pilot.** One block (tag `ci-pilot-*`) checks the workflow first and is not part
  of the data. Two were needed (tag `protocol-v4`):
  - `ci-pilot-1`: every Selenium test failed, because Selenium Manager chose the
    machine's own ChromeDriver 159 for Chromium 151. The runner now ignores
    installed drivers and stops if browser and driver versions differ. The suites
    did not change.
  - `ci-pilot-2`: all 8 variants passed 42/42. Its S3 warm-up run failed in one hook
    (ChromeDriver "unknown error" while a page was being replaced). The suites stay
    as they are, and warm-up results are kept in `warmup.jsonl`, outside the analysis.

**Batch C as run, 2026-12-27** (tag `ci-batch-1`, `results/batch-c-ci`): 240 runs,
30 blocks. Block 28 is a repeat. In its first attempt the first run, S3, had not
finished after 40 minutes, against about 30 seconds normally. The job was cancelled
by hand and the block repeated whole, before any batch C result had been seen. The
cancelled attempt left no files, so whether the suite, the browser or the resource
sampler froze is not known. S3 is in no H2 pair. The other 29 blocks ran once.

Added after seeing the results, so not registered:

- **Direction of H1.** H1 is "not supported" in both batches, which the rule above
  counts as the same answer, but the direction differs: Playwright is faster in all
  three pairs in batch B and slower in two of them (S1/P1, S2/P0) in batch C. The
  article reports the direction beside the verdict.
- **Cause of the failures.** All 13 Selenium runs with a failure stopped on the same
  ChromeDriver error. `benchmark/ablation/chromedriver-race` reproduces it without
  the suite.
- **Time limit for later batches.** A run still going after 20 minutes is ended and
  recorded as failed (`timedOut`), so a frozen run stays in the data.

**Amendment 4, 2026-12-27** (tag `protocol-v5`), made after seeing batch C and before
its repeat: batch D (tag `ci-batch-2`) runs batch C again to check that its results
reproduce.

- **Same as batch C:** suites, workflow, 30 blocks, seed, run order, versions, warm-up
  runs, analysis and thresholds. GitHub assigns the machines, so CPU models may differ.
- **Different:** the time limit of 20 minutes per run, and helper code of the runner
  moved to shared files.
- **Reporting.** Batch C stays the CI data set that answers RQ4. Batch D is reported
  beside it whatever it shows, and the two are not pooled. Compared are the three H1
  verdicts and directions, H1b, H2, and the number of failed runs per framework.

**Scope of this registration:** batches A and B on the local machine and batches C
and D on CI: S0-S3, P0-P3 (S3 and P3 not in batch A).
S-initial, the headless shell, 4 workers and the second application
are later batches. Each is added here before it runs, and each repeats the
variants it is compared with.

## Research questions

- **RQ1** How much of the execution-time difference comes from the framework,
  and how much from suite design (browser lifecycle, login reuse)?
- **RQ2** How much of the stability difference comes from each?
- **RQ3** What does each optimization cost in code (SLOC, tokens, locators)?
- **RQ4** Do the answers hold on a CI runner and on a second application?

## Findings from the audit (pilot data, 2026-12-25)

These come before the main study and must be disclosed as pilot results. "Earlier
comparison" is an older one of the same two suites, run on 2026-09-08, whose
faults led to this study.

1. **Login race in the initial Selenium suite.** 32 of 42 tests clicked "Login"
   and navigated away without waiting for the login to finish, which can cancel
   it. The test then lands on `/login` and waits until timeout. Playwright's
   suite waits (`expectLoggedIn` in `auth.setup.ts`), so the suites were not
   equivalent.
   - Earlier data (15 runs): all 15 failures are in those 32 tests, none in the other 10.
   - Rerun with retries off: 17 of 42 failed, all among those 32.
   - Same run with only the wait added (one line per spec file, 9 files):
     0 of 42 failed. One run each, eight parallel groups.
2. **The earlier comparison's 9.7x speed difference does not reproduce once the
   race is fixed.** Sequential, container restarted, two rounds: Selenium 47.2 s
   and 50.7 s; Playwright 33.6 s and 30.3 s. About 1.5x. n=2, so indicative only.
3. **Different browsers were compared.** Selenium drives installed Google
   Chrome, which auto-updates (159 at audit time); Playwright drives its own
   pinned headless shell (build 1234, Chromium 151).
4. **The earlier comparison measured uncommitted code.** Its logs show 20 s
   timeouts, but that change was committed only a day after the runs. This study's
   runner refuses to start on uncommitted code.
5. **No fixed waits.** `waitForTimeout` does not occur in either measured suite.
   Nothing to remove.

**Six-variant pilot** (one block, machine not idle): S0 60.6 s, S1 32.9 s, S2 27.7 s,
P2 48.1 s, P1 30.9 s, P0 25.9 s; all 42/42. It hints that H1 may miss its threshold
in two pairs. Pilot runs are not part of the main data.

## Variants

All 42 tests run in every variant.

| ID | Browser | Login | Waiting |
|---|---|---|---|
| S-initial | new per test | UI, per test, **race present** | as in the initial suite |
| S0 | new per test | UI, per test | explicit, per page object |
| S1 | one per spec file, state reset | UI, per test | as S0 |
| S2 | as S1 | once per role, cookies injected | as S0 |
| S3 | as S2 | as S2 | one shared helper: 50 ms polling instead of the default 200 ms, retries on stale elements |
| P0 | one per role project, new context per test | once per role, `storageState` | web-first |
| P1 | as P0 | UI, per test | web-first |
| P2 | new per test | UI, per test | web-first |
| P3 | as P0 | as P0 | shared helper: explicit wait, then one plain check |

"Login" applies to the 32 role tests. The 10 public and shared tests manage
their own login in every variant, in both frameworks.

**Matched pairs.** Three pairs share a suite design and differ in framework:
S0/P2, S1/P1, S2/P0. This gives a 2 (framework) x 3 (design) layout, so the
framework effect is estimated within a design instead of only as the residual
of a S0 -> P0 waterfall. The waterfall stays as the main figure.

Remaining mismatches, to report as threats:

- S1/S2 start 12 browsers per run (one per spec file); P0 starts 6 and P1 5,
  because Playwright starts a new worker for each project.
- S1/S2 reset one browser by clearing cookies and storage; P0/P1 get a new
  context, which isolates more (cache, permissions).
- S2 must open a page of the app before it can inject cookies.
- Each framework passes its own command-line flags to the browser.

The variants are selected with `VARIANT` (`utils/session.ts` in the Selenium
repo, `fixtures/variants.ts` here), so all test bodies are shared. S3 is the exception:
it replaces every explicit wait in the page objects and in three specs, so it is a
branch of its own (`article-s3`), whose diff is the cost of that step.

## Controlled settings

| Setting | Value (both sides) |
|---|---|
| Retries | 0 (retry-enabled runs are secondary) |
| Workers | 1 (4 workers is a separate experiment) |
| Wait/assertion/navigation timeout | 10 s |
| Test timeout | 30 s (Mocha applies it per hook and per test; Playwright to the test including `beforeEach`) |
| Browser | same Chromium binary, headless, 1920x1080 |
| Driver | explicit path; Selenium Manager not called during runs |
| App image | `ghcr.io/matejstrlek/uni_course_management@sha256:1b06d6b8e9a9064f7e6fada2de9894ffbf539de6683190c6cf631ccbb28ca701` |
| App state | restarted before every run; ready after 2 consecutive 200s |
| TypeScript | types stripped, not checked, at run time (Playwright's default; ts-node set to match) |
| Runner start | `node` directly, no npm or npx |
| Other containers | the same idle ones throughout, recorded in `environment.json` |

Playwright's default headless shell is reported as a secondary variant of P0,
because it is what users get by default.

Each run records: git commit of both repos (dirty tree = refuse to run), image
digest, and versions of Playwright, selenium-webdriver, browser, driver, Node
and OS.

## Procedure

- n = 30 runs per variant, in blocks: each block runs every variant once, in
  random order from a recorded seed.
- Run with `benchmark/ablation/run.js`, seed 1; analysed with
  `benchmark/ablation/analyze.js`. The PC is otherwise unused during runs,
  with the screen on and unlocked.
- Per test, timestamps split time into session (browser and context), login,
  test body and close. The rest of the run is reported as runner time.
- Failed runs stay in the data. Timing is reported for all runs and, separately,
  for runs without failures.
- No variant's code changes after its first main-study run. A change restarts
  data collection for all variants.

## Analysis

- Time: median with 95 % bootstrap CI (10,000 resamples), Mann-Whitney U,
  Cliff's delta.
- Stability: Fisher's exact test on runs with at least one failure; per-test
  failure rate as a table.
- Holm correction within each family of comparisons.

## Thresholds

| Hypothesis | Supported if |
|---|---|
| H1 Framework effect on time | In all 3 matched pairs Playwright's median is at least 10 % lower, adjusted p < 0.05 and abs(Cliff's delta) >= 0.474 |
| H1b Design effect on time | S0 -> S2 cuts Selenium's median by at least 10 %, same p and delta criteria |
| H2 Framework effect on stability | In at least 1 matched pair Fisher's adjusted p < 0.05 favouring Playwright, and in none favouring Selenium |

Results that miss a threshold are reported as not supported, including the case
where most of the difference turns out to be suite design.
