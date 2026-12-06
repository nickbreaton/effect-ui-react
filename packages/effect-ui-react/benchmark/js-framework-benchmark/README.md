# js-framework-benchmark

Runs [krausest/js-framework-benchmark](https://github.com/krausest/js-framework-benchmark), the
keyed table benchmark that [Effect UI's performance section](https://ui.effect.website/#performance)
uses, against builds of effect-ui-react. It runs them next to Effect UI's HTML host and any other
frameworks you choose, all in one session.

## What's here

| File | Purpose |
| --- | --- |
| `run.sh` | Clones and builds the harness, packs each effect-ui-react build, checks they're keyed, and runs every benchmark in alternating passes |
| `summarize.mjs` | Turns results into Markdown tables, a two-build comparison that separates real changes from noise, and an HTML chart |
| `startup.mjs` | Startup diagnostic: first paint with and without the harness server's per-request compression |
| `apps/effect-ui-react/` | The benchmark app on `React.component` and `ReactDomHost` |
| `apps/effect-ui/` | Effect UI's own benchmark app on its HTML host, built against the same `effect` release |

The two apps are the same program: the same data, Model, Message and `update`. Only the view
syntax and the host differ, so a difference between them is a difference between the hosts. Keep
them in step.

## Running

You need git, node, npm, pnpm and curl, plus `pnpm install` in this repository. Each framework
takes about 5 minutes per pass, so a default two-build run takes 40 to 50 minutes. Close other heavy
work first: the script logs the load average and warns when it's high.

```sh
B=packages/effect-ui-react/benchmark/js-framework-benchmark

# The current checkout against Effect UI's HTML host and React
$B/run.sh

# Did my branch help? Two builds measured together.
$B/run.sh --ref main --worktree .

# An uncommitted experiment in another worktree against a commit, with readable labels
$B/run.sh --ref abc1234=before --worktree ../experiment=after --with react-hooks

# Everything from Effect UI's chart
$B/run.sh --with vanillajs,effect-ui,react-hooks,vue,svelte,solid

# A quick check of two operations, 5 iterations each
$B/run.sh --ref main --worktree . -- --count 5 --benchmark 04_ 06_
```

Every run writes a timestamped directory, under `~/.cache/effect-ui-react/js-framework-benchmark/runs/`
unless you pass `--out`:

- `summary.md`: the tables, plus the two-build comparison when exactly two effect-ui-react builds ran
- `chart.html`: the same data as a chart
- `manifest.txt`: what each build was (commit, or worktree plus how many paths were uncommitted), and the machine, browser and versions
- `load.txt` and `logs/`: load average before each framework, and every build and benchmark log
- `pass1/`, `pass2/`, ...: raw harness results

To summarize again, or combine runs: `node summarize.mjs <run dir>... [--baseline react-hooks] [--compare a,b] [--chart out.html]`.

For the startup diagnostic, list frameworks a run has built (the command is printed at the end of every run):

```sh
node $B/startup.mjs effect-ui-react-wt-1234567 effect-ui react-hooks
```

## Reading the results

- **Only compare builds from the same run.** The machine's temperature, background load and Chrome
  state drift between sessions, often by as much as the change you're looking for. To compare two
  builds, pass both to one run rather than comparing against old numbers.
- **Script time is the main signal.** `total` includes layout and paint, which the browser does the
  same work for whatever the framework. `script` is the JavaScript time the framework controls. That's
  what Effect UI ranks by, and what the geometric means use.
- **Passes alternate order** so slow drift lands on both builds. In a comparison, a change counts only
  when every pass moves the same way without overlapping and the pooled change is at least 2%.
  Anything else is noise.
- **First paint mostly measures bundle size.** The harness measures it in the same page load as
  size, and its server Brotli-compresses each script on every request. Compression costs roughly
  1.2–1.4 ms per uncompressed kB, so a 487 kB bundle waits about 690 ms where a 190 kB one waits
  about 225 ms. `startup.mjs` serves precompressed scripts to show the real startup cost.
- **Results are per machine.** Compare ratios (× React, × vanilla) with Effect UI's published
  chart, not milliseconds: theirs come from a Linux VM, yours from your machine.

## How builds are made

- **`--ref`** exports the commit with `git archive` into a temporary directory. It borrows this
  checkout's `node_modules` and packs it with `pnpm pack`, as it would be published. No checkout
  or branch changes.
- **`--worktree`** packs the tree as it is on disk, uncommitted and untracked files included.
  Packing runs the package's build, which rewrites that tree's gitignored `dist/`; nothing else in
  it changes.
- Each build gets its own harness entry, `effect-ui-react-<label>`. The label is the short commit
  for a ref, or `wt-<commit>` (plus `-dirty` with uncommitted changes) for a worktree, unless you
  give one with `=<label>`.
- Every effect-ui-react build and `apps/effect-ui` use the `effect` version that this checkout's
  `packages/effect-ui-react/package.json` pins, so builds differ only in effect-ui-react.
- The harness is pinned to `0f4e789`, the revision Effect UI's published results use.
