# js-framework-benchmark

`effect-ui-react` next to Effect UI's HTML host (`effect-ui`), React (`react-hooks`) and vanilla JS on [krausest/js-framework-benchmark](https://github.com/krausest/js-framework-benchmark), the keyed table benchmark that most UI frameworks publish numbers for.

The harness already has entries for React, vanilla JS, Vue, Svelte and Solid. `effect-ui-react/` is the entry for `effect-ui-react`, tracking [Effect UI's upstream benchmark entry](https://github.com/Effect-TS/effect/blob/main/packages/effect/benchmark/ui/js-framework-benchmark/effect-ui/src/main.ts) with the same data, `Model`, `Message`, and `update` so differences reflect the React host. It isn't in the harness, and it doesn't need `effect-ui-react` on npm: `run.sh` builds `packages/effect-ui-react` from this checkout (or a git ref), packs it the way `pnpm publish` would, and installs the tarball.

## Results

Measured on 2026-12-07 with harness revision [`0f4e789`](https://github.com/krausest/js-framework-benchmark/tree/0f4e78932bf85ed60b163b801bbdbd720fdda54f), headless Chromium 159.0.8154.6, Node 26.13.1 and macOS 27.2.1 on an Apple M1 Pro (8 CPUs) with 32 GB of RAM. `effect-ui-react` is commit `15e60e6` (PR #4, with `effect` 4.2.0 and `react` 19.3.0), measured before PR #6 replaced internal placement atoms with a host-owned store.

There was one full pass (`results/pass1`) of the harness's defaults: 15 iterations of each CPU benchmark and one of each memory and size benchmark. The 1-minute load average when each framework started was 2.69 for `effect-ui-react`, 3.43 for `react-hooks`, 4.12 for `effect-ui`, and 3.53 for `vanillajs`.

Each cell is the median of the pass's values. Lower is better everywhere.

| CPU, total (ms)       | vanillajs | effect-ui | effect-ui-react | react-hooks |
| --------------------- | --------: | --------: | --------------: | ----------: |
| create 1,000 rows     |      28.4 |      36.0 |            45.2 |        35.9 |
| replace 1,000 rows    |      29.9 |      38.9 |            55.4 |        43.4 |
| update every 10th row |      17.4 |      27.3 |            32.9 |        26.5 |
| select row            |       4.7 |       7.7 |            14.4 |         9.8 |
| swap rows             |      20.2 |      24.5 |             139 |         139 |
| remove row            |      16.6 |      17.8 |            21.0 |        18.3 |
| create 10,000 rows    |       322 |       373 |             484 |         515 |
| append 1,000 rows     |      32.6 |      40.6 |            53.3 |        41.6 |
| clear 1,000 rows      |      13.1 |      17.7 |            28.6 |        26.4 |
| **vs vanilla**        |  **1.00** |  **1.30** |        **2.10** |    **1.78** |

| CPU, script (ms)      | vanillajs | effect-ui | effect-ui-react | react-hooks |
| --------------------- | --------: | --------: | --------------: | ----------: |
| create 1,000 rows     |       2.1 |       9.4 |            19.1 |         9.4 |
| replace 1,000 rows    |       4.2 |      12.1 |            28.6 |        16.0 |
| update every 10th row |       0.8 |       8.1 |            13.3 |         5.9 |
| select row            |       0.5 |       2.9 |             8.8 |         4.6 |
| swap rows             |       0.3 |       2.8 |            28.6 |        29.2 |
| remove row            |       0.6 |       1.3 |             3.7 |         1.8 |
| create 10,000 rows    |      20.7 |      64.1 |             165 |         199 |
| append 1,000 rows     |       2.1 |       9.9 |            22.6 |        10.5 |
| clear 1,000 rows      |       9.9 |      13.9 |            25.4 |        23.1 |

| Memory and size           | vanillajs | effect-ui | effect-ui-react | react-hooks |
| ------------------------- | --------: | --------: | --------------: | ----------: |
| ready memory (MB)         |       0.6 |       1.3 |             2.4 |         1.2 |
| run memory (MB)           |       1.9 |       4.2 |             8.6 |         4.3 |
| create/clear 5 times (MB) |       0.6 |       1.5 |             4.2 |         2.0 |
| uncompressed size (kB)    |      11.3 |       175 |             487 |         190 |
| compressed size (kB)      |       2.5 |      54.5 |             137 |        51.4 |
| first paint (ms)          |      67.5 |       293 |             823 |         322 |

`vs vanilla` is the geometric mean, over the nine CPU benchmarks, of each framework's median total over vanilla JS's. It's unweighted, unlike the harness's own result page. Compare frameworks within a run (or ratios across runs), not milliseconds across different machines or sessions.

`total` is the harness's duration from the click to the end of the next paint, read from the Chrome trace. On this machine, painting 1,000 rows takes roughly 25 ms whatever the framework, so the `script` table (the JavaScript that ran in that window) separates the frameworks better. Sizes and first paint are one sample per run, so treat them as rough. First paint is measured in the same page load as size while the harness server Brotli-compresses each script synchronously on request, so larger bundles also pay for compression (roughly 1.2–1.4 ms per uncompressed kB on this machine). The harness slows the CPU down 4 times for update every 10th row, select row, swap rows and clear 1,000 rows, and 2 times for remove row, so those rows of the tables are 4 (or 2) times what the same work takes at full speed.

## What the results say

Against React (`react-hooks`), `effect-ui-react` sits at `2.10` vs vanilla in total time against `1.78` for `react-hooks` (1.18× React total, 1.58× React script). Both pay React's known cost on `swap rows` (139 ms total and ~29 ms script when two distant keyed rows trade places). Without `swap rows`, `vs vanilla` is `1.81` for `effect-ui-react` and `1.51` for `react-hooks`. On creating 10,000 rows, `effect-ui-react` is ahead of `react-hooks` (165 ms script / 484 ms total against 199 ms / 515 ms), and on swapping and clearing 1,000 rows the two are close.

Against Effect UI's HTML host (`effect-ui`), `effect-ui-react` layers the React host and React's fiber reconciler on top of Effect UI's kernel, so it is behind `effect-ui` (`1.30` vs vanilla total) on every operation—about 2.7× in script time and roughly 2× in live memory with 1,000 rows (8.6 MB against 4.2 MB), since each row lives in both the host tree and React's fiber tree.

On small updates, like `effect-ui`, each message runs `update`, then the whole `view`, and `h.lazy` compares the arguments of all 1,000 rows to skip unchanged ones. Updating every 10th row, selecting a row and removing a row cost `effect-ui-react` 3.7 to 13.3 ms of script with the CPU slowed down (about 1.8 to 3.3 ms at full speed), paying both Effect UI's reconciliation and React's commit pass.

`effect-ui-react`'s bundle in this pass—137 kB compressed (487 kB uncompressed)—ships Effect UI, the React bridge and React together, against 54.5 kB for `effect-ui` and 51.4 kB for `react-hooks`. That size drives the 823 ms first paint under the harness's synchronous Brotli server (against 293 ms for `effect-ui` and 322 ms for `react-hooks`). PR #6 subsequently removed internal `Atom` / `AtomRegistry` usage from the React host; re-running the benchmark will reflect the smaller bundle.

## What the workloads measure

| Benchmark                        | What happens                                                               |
| -------------------------------- | -------------------------------------------------------------------------- |
| create 1,000 rows                | 1,000 rows into an empty table, after 5 warm-up runs                       |
| replace 1,000 rows               | 1,000 new rows over 1,000 existing ones                                    |
| update every 10th row            | the label of every 10th row of 1,000 gets `!!!` appended (16 warm-up runs) |
| select row                       | a click on a row's label highlights it                                     |
| swap rows                        | rows 2 and 999 of 1,000 swap places                                        |
| remove row                       | a click removes one of 1,000 rows                                          |
| create 10,000 rows               | 10,000 rows into an empty table                                            |
| append 1,000 rows                | 1,000 rows after 1,000 existing ones                                       |
| clear 1,000 rows                 | all 1,000 rows removed                                                     |
| ready memory                     | JS heap after the page loads                                               |
| run memory                       | JS heap after creating 1,000 rows                                          |
| create/clear 5 times             | JS heap after creating and clearing 1,000 rows 5 times                     |
| uncompressed and compressed size | the JavaScript the page loads                                              |
| first paint                      | from navigation to the first paint                                         |

Every entry renders the same DOM, and the harness checks that each one is keyed: a row's DOM node follows its data when rows move or are removed. The `effect-ui-react` entry, like `effect-ui`, puts each row behind `h.lazy`, so a row whose data and selection haven't changed isn't built again.

## Versions

| Entry             | Package                               | Version                     |
| ----------------- | ------------------------------------- | --------------------------- |
| `effect-ui-react` | `effect-ui-react`, `effect`, `react`  | `15e60e6` (0.3.2), 4.2.0, 19.3.0 |
| `effect-ui`       | `effect/ui`, `effect`                 | 4.2.0                       |
| `react-hooks`     | `react`                               | 19.2.0                      |
| `vanillajs`       |                                       |                             |

The React and vanilla JS entries are the harness's own, installed from its lockfiles. `effect-ui` is Effect UI's HTML host on `effect` 4.2.0, and `effect-ui-react` is packed from this repository.

## Reproducing

From the repository root, with Chromium installed (via `$CHROMIUM`, `pnpm exec playwright install chromium`, or `chromium` on `PATH`):

```sh
pnpm install
benchmark/js-framework-benchmark/run.sh --with vanillajs,react-hooks
```

`run.sh` clones the harness at the pinned revision with only the selected entries, installs it, builds and packs `effect-ui-react`, builds every entry, starts the harness's server on port 8080, checks that every entry is keyed, and runs the benchmarks one framework at a time across alternating passes. Each framework takes about 5 minutes per pass. Pass `--ref` / `--worktree` to compare builds, `--passes <n>` to control pass count, `--with <a,b,...>` to pick harness frameworks (`vanillajs`, `react-hooks`, `vue`, `svelte`, `solid`, or `""` for none), and `-- <bench args>` for harness flags such as `-- --count 5 --benchmark 01_ 07_`.

To summarize one or more runs:

```sh
node benchmark/js-framework-benchmark/summarize.mjs <run or pass dir>...
```

## Files

| Path               | What it is                                                                                     |
| ------------------ | ---------------------------------------------------------------------------------------------- |
| `effect-ui-react/` | the harness entry for `effect-ui-react`                                                        |
| `run.sh`           | sets up the harness and runs it                                                                |
| `summarize.mjs`    | turns the harness's result files into the tables above (plus optional comparisons and charts)  |
| `results/pass1`    | the harness's raw result files from the pass above, with every iteration's value               |
