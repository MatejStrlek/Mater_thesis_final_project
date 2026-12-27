# Ablation study

How much of the difference between a Playwright and a Selenium suite comes from the
framework, and how much from the suite's design? Rules, variants (S0-S3, P0-P3) and
thresholds are in [`docs/article/PROTOCOL.md`](../../docs/article/PROTOCOL.md).

## Results

| Folder | Where | Role |
|---|---|---|
| [`results/batch-b-local`](results/batch-b-local/summary.md) | Windows PC | main data set, with code metrics and the waterfall figure |
| [`results/batch-c-ci`](results/batch-c-ci/summary.md) | GitHub Actions, Ubuntu | does it hold on CI? |
| [`results/batch-a-local`](results/batch-a-local/summary.md) | Windows PC | earlier batch with a slowdown partway; reported, not used for the conclusions |

Each has `runs.jsonl` (one record per run), `environment.json`, `summary.md` and `raw/`.

## Files

| File | Purpose |
|---|---|
| `run.js` | runs the variants in random order and records time, phases, failures, CPU and memory |
| `analyze.js` | the registered analysis; writes `summary.md` |
| `merge.js` | joins the blocks of a CI batch |
| `code-metrics.js` | size, complexity and locators per variant, and the cost of each step |
| `waterfall.js` | the main figure |
| `standalone/` | each variant as a suite of its own, which is what `code-metrics.js` counts |
| `chromedriver-race/` | reproduces the ChromeDriver error behind the Selenium failures on CI |

## Running it

Needs Docker, Node 24 and three sibling folders: this repo, the Selenium repo
(branch `article`) and its worktree for S3 (branch `article-s3`, folder name ending in
`-s3`). `../../.github/workflows/ablation.yml` shows every setup step, including how the
application container `ucm-bench` is started.

```bash
node benchmark/ablation/run.js --out <dir>       # 30 blocks x 8 variants, about 3 hours
node benchmark/ablation/analyze.js <dir>
node benchmark/ablation/standalone/build.js --run  # checks that each standalone suite passes
```

On GitHub, pushing a tag `ci-pilot-*` runs one block and `ci-batch-*` runs all 30.
