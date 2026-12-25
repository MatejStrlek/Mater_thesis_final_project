# Study protocol: framework vs. suite design in Playwright and Selenium

**Status: registered 2026-12-25**, git tag `protocol-v1` in this repo;
`study-v1` marks the measured code in both repos. No main-study run was made
before these tags. The thresholds were drafted (commit 28cae91) before the
six-variant pilot described below and were not changed after it.

**Scope of this registration:** batch A, local machine: S0, S1, S2, P0, P1, P2.
S-thesis, S3, P3, the headless shell, 4 workers, CI and the second application
are later batches. Each is added here before it runs, and each repeats the
batch A variants it is compared with.

## Research questions

- **RQ1** How much of the execution-time difference comes from the framework,
  and how much from suite design (browser lifecycle, login reuse)?
- **RQ2** How much of the stability difference comes from each?
- **RQ3** What does each optimization cost in code (SLOC, tokens, locators)?
- **RQ4** Do the answers hold on a CI runner and on a second application?

## Findings from the audit (pilot data, 2026-12-25)

These come before the main study and must be disclosed as pilot results.

1. **Login race in the thesis Selenium suite.** 32 of 42 tests clicked "Login"
   and navigated away without waiting for the login to finish, which can cancel
   it. The test then lands on `/login` and waits until timeout. Playwright's
   suite waits (`expectLoggedIn` in `auth.setup.ts`), so the suites were not
   equivalent.
   - Thesis data: all 15 failures are in those 32 tests, none in the other 10.
   - Rerun with retries off: 17 of 42 failed, all among those 32.
   - Same run with only the wait added (one line per spec file, 9 files):
     0 of 42 failed. One run each, eight parallel groups.
2. **The 9.7x figure does not reproduce once the race is fixed.** Sequential,
   container restarted, two rounds: Selenium 47.2 s and 50.7 s; Playwright
   33.6 s and 30.3 s. About 1.5x. n=2, so indicative only.
3. **Different browsers were compared.** Selenium drives installed Google
   Chrome, which auto-updates (159 at audit time); Playwright drives its own
   pinned headless shell (build 1234, Chromium 151).
4. **When was H2 measured?** H2 reuses the H1 runs of 2026-09-08. Their logs
   show 20 s timeouts, so they ran with the raised timeout, but the change was
   committed only on 2026-09-09. The measured code was therefore uncommitted.
   Six-variant pilot (one block, machine not idle): S0 60.6 s, S1 32.9 s,
   S2 27.7 s, P2 48.1 s, P1 30.9 s, P0 25.9 s; all 42/42. It hints that H1 may
   miss its threshold in two pairs. Pilot runs are not part of the main data.
5. **No fixed waits.** `waitForTimeout` does not occur in either measured suite.
   Nothing to remove. (It exists only in lab-course exercises.)

## Variants

All 42 tests run in every variant.

| ID | Browser | Login | Waiting |
|---|---|---|---|
| S-thesis | new per test | UI, per test, **race present** | as in thesis |
| S0 | new per test | UI, per test | explicit, per page object |
| S1 | one per spec file, state reset | UI, per test | as S0 |
| S2 | as S1 | once per role, cookies injected | as S0 |
| S3 | as S2 | as S2 | shared helper, after expert review |
| P0 | one per role project, new context per test | once per role, `storageState` | web-first |
| P1 | as P0 | UI, per test | web-first |
| P2 | new per test | UI, per test | web-first |
| P3 | as P0 | as P0 | manual |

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
repo, `fixtures/variants.ts` here), so all test bodies are shared.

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
  `benchmark/ablation/analyze.js`. The PC is otherwise unused during runs.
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
