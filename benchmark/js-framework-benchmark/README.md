# js-framework-benchmark

A keyed comparison of vanilla JS, React Hooks, React Redux, Effect UI's HTML host, and current and published builds of `effect-ui-react`, using [krausest/js-framework-benchmark](https://github.com/krausest/js-framework-benchmark).

## Latest results

Measured on the evening of December 7, 2026 (December 8 UTC), on an Apple M1 Pro (8 CPUs, 32 GB RAM), macOS 27.2.1, Node 26.13.1, and headless Chromium 159.0.8154.6. The harness is pinned to [`0f4e789`](https://github.com/krausest/js-framework-benchmark/tree/0f4e78932bf85ed60b163b801bbdbd720fdda54f).

Two full cycles ran in this exact order each time: vanilla JS → React Hooks → Effect UI → Effect UI React main → Effect UI React npm. React Redux was added the next morning as two passes of its own, on the same machine, harness, browser and port. All six entries passed the harness's keyed checks. Every cycle used the defaults: 15 samples per CPU operation (25 for selection), and one sample per memory and size metric. Each reported cell is the median of both cycles' pooled samples.

| Implementation | JavaScript × vanilla | Total × vanilla |
| --- | ---: | ---: |
| Vanilla JS | **1.00×** | 1.00× |
| React Hooks | **7.99×** | 1.71× |
| React Redux | **14.17×** | 2.07× |
| Effect UI 4.2.1 | **4.72×** | 1.26× |
| Effect UI React · main (`c4bcc0b`) | **12.52×** | 2.01× |
| Effect UI React · npm 0.3.2 | **14.97×** | 2.17× |

The **JavaScript × vanilla** column matches the headline metric on [ui.effect.website](https://ui.effect.website): the unweighted geometric mean of JavaScript time across the nine operations, relative to vanilla JS. Lower is better; vanilla is 1.00×. Total time includes layout and paint and is shown separately.

Shareable result: **Current main used 16.3% less JavaScript time than npm 0.3.2 across the nine keyed workloads (geometric mean, two cycles). Its JavaScript time was 1.57× React Hooks.** These measurements compare complete builds with the dependency versions below.

Open the [six-way visualization](results/chart.html), [full metric tables and per-operation comparison](results/summary.md), [machine and build manifest](results/manifest.txt), or [framework start loads](results/load.txt).

## Versions and interpretation

| Entry | Library / source | Effect | React |
| --- | --- | --- | --- |
| Vanilla JS | Harness `0f4e789` | — | — |
| React Hooks | Harness `0f4e789` | — | 19.2.0 |
| React Redux | Harness `0f4e789` (`react-redux` entry, React Redux 9.2.0) | — | 19.0.0 |
| Effect UI | Checked-in `effect-ui/` entry | 4.2.1 | — |
| Effect UI React main | `c4bcc0b70dcffec4ff39730364c175c3477eae22` (package version 0.3.2) | 4.2.1 | 19.3.0 |
| Effect UI React npm | Published 0.3.2; integrity in manifest | 4.2.0 | 19.3.0 |

The published npm build fails to mount with Effect 4.2.1 (`Main reads the shared state of undefined`). It was therefore measured with its original build-time Effect version, 4.2.0. Main and npm results compare the released and current stacks; they do not isolate React-host changes from the Effect patch update.

The first cycle's framework start loads were 15.72, 5.21, 2.58, 4.88 and 2.97; the complete second-cycle loads are in `results/load.txt`. Background macOS services were busy early in the run. Both cycles preserve the requested order, so they do not counterbalance machine drift. The detailed comparison flags per-operation changes only when both cycles' medians separate in the same direction and the pooled change is at least 2%; this is a consistency check, not a statistical significance test.

Memory, size and first paint have only two samples each. First paint also includes the harness server synchronously Brotli-compressing scripts, so bundle size affects it. The harness applies 4× CPU slowdown to update, select, swap and clear, and 2× to removal, equally for every entry.

## Recorded files

`results/pass1/` and `results/pass2/` replace the previous results and contain all raw samples for vanilla JS, React Hooks, React Redux, Effect UI and current main: 75 files per cycle. The six-way summary, chart and aggregate values also include npm 0.3.2. Its 30 raw files and all build/run logs remain outside git in `${XDG_CACHE_HOME:-~/.cache}/effect-ui-react/js-framework-benchmark/runs/current-main-two-cycles/`.

The HTML-host entry matches upstream Effect UI at `fc8c5443`. Its data, Model, Message, update logic and `h.lazy` row structure match the React-host entry; only the host and rendering syntax differ.

## Reproducing

Install this checkout's dependencies with `pnpm install` and ensure Chromium is installed (`pnpm exec playwright install chromium`, or set `CHROMIUM`). Then run:

```sh
PORT=8088 benchmark/js-framework-benchmark/run.sh \
  --ref c4bcc0b=main \
  --npm 0.3.2=npm \
  --with vanillajs,react-hooks,effect-ui \
  --order vanillajs,react-hooks,effect-ui,effect-ui-react-main,effect-ui-react-npm \
  --pass-order cycle \
  --passes 2
```

`--ref` builds an archived commit, `--worktree` builds an on-disk checkout, and `--npm` installs a registry tarball. Git/worktree builds use this checkout's pinned Effect version; npm builds use the Effect version in their published devDependencies. Effect UI pins its version in `effect-ui/package.json`. `--pass-order` defaults to `alternate` (reverse even passes); `cycle` repeats the order. `--order` must list every selected harness entry exactly once. `--with` also accepts `vue`, `svelte`, and `solid`. `PORT` defaults to 8080 and must be free.

The runner records versions, source commits, npm integrity, machine details, framework order, load and logs in its output directory. It builds every entry, checks keyed behavior and runs each framework serially. Other useful options are `--out`, `--harness`, and `-- <harness arguments>`; see `run.sh --help`.

That reproduces the original five entries. Add `react-redux` to `--with` and `--order` to include it in the same cycles.

To regenerate the full six-way summary, copy the checked-in `react-redux` files into the local run's pass directories, then:

```sh
node benchmark/js-framework-benchmark/summarize.mjs <run-directory> \
  --compare effect-ui-react-npm,effect-ui-react-main \
  --chart <run-directory>/chart.html
```

To summarize only the five checked-in raw datasets:

```sh
node benchmark/js-framework-benchmark/summarize.mjs benchmark/js-framework-benchmark/results
```
