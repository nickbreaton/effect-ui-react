# Running benchmarks

This directory holds standalone benchmarks outside `packages/` and pnpm workspaces so they are never picked up by workspace builds, tests, or published packages.

## `js-framework-benchmark`

Runs [krausest/js-framework-benchmark](https://github.com/krausest/js-framework-benchmark) (keyed) against one or more builds of `effect-ui-react` alongside harness frameworks (`vanillajs`, `react-hooks`, `effect-ui`, `vue`, `svelte`, `solid`) in one session.

Keep `js-framework-benchmark/effect-ui-react/src/main.ts` in lockstep with upstream Effect UI's benchmark entry ([`Effect-TS/effect`](https://github.com/Effect-TS/effect/blob/main/packages/effect/benchmark/ui/js-framework-benchmark/effect-ui/src/main.ts)): data, `Model`, `Message`, `update`, and `h.lazy(row, ...)` must stay identical so differences reflect the React host.

### Prerequisites

- `git`, `node`, `npm`, `pnpm`, and `curl` on `PATH`
- `pnpm install` completed in this repository (and in any `--worktree` target)
- Chromium available via `$CHROMIUM`, Playwright's installed Chromium (`pnpm exec playwright install chromium`), or `chromium` / `chromium-browser` on `PATH`
- Port `${PORT:-8080}` free (used by the harness server)
- Machine reasonably idle: each framework takes ~5 minutes per pass (a default 2-pass, 2-build run takes ~20 minutes with `--with ""`, or ~30–40 minutes with `react-hooks`). `run.sh` logs load average before each framework and warns if 1-minute load exceeds half the CPU count.

### Commands

```sh
B=benchmark/js-framework-benchmark

# Current checkout against React (2 passes)
$B/run.sh

# Compare two builds of effect-ui-react in one session (recommended for A/B checks)
$B/run.sh --ref main --worktree . --with ""

# Compare an uncommitted experiment in another worktree against a commit, with readable labels
$B/run.sh --ref abc1234=before --worktree ../experiment=after --with react-hooks

# Compare against Vanilla JS and other harness frameworks
$B/run.sh --with vanillajs,react-hooks,vue,svelte,solid

# Quick targeted smoke check (1 pass, 5 iterations, two operations)
$B/run.sh --ref main --worktree . --passes 1 --with "" -- --count 5 --benchmark 04_ 06_
```

### Flags

| Flag | Purpose |
| --- | --- |
| `--ref <git-ref>[=<label>]` | Build `effect-ui-react` from a commit (repeatable). Exported via `git archive`; never touches your working tree or branch. |
| `--worktree <path>[=<label>]` | Build `effect-ui-react` from an on-disk tree, including uncommitted and untracked files (repeatable). Packing rebuilds that tree's gitignored `dist/`. Defaults to the current checkout if no `--ref` or `--worktree` is passed. |
| `--npm <version>[=<label>]` | Include a published npm build, using the Effect version in its build-time devDependencies. |
| `--order <a,b,...>` | Explicit run order using harness entry directory names; must list every entry once. |
| `--pass-order <mode>` | `alternate` (default) reverses even passes; `cycle` repeats the same order. |
| `--with <a,b,...>` | Harness frameworks to include: `vanillajs`, `react-hooks`, `effect-ui`, `vue`, `svelte`, `solid`, or `""` for none. Default: `react-hooks`. |
| `--passes <n>` | Number of full passes (default `2`). Even passes run in reverse framework order so drift lands on both ends. |
| `--harness <dir>` | Harness clone/cache directory. Default: `${XDG_CACHE_HOME:-~/.cache}/effect-ui-react/js-framework-benchmark/harness`. |
| `--out <dir>` | Output directory. Default: `${XDG_CACHE_HOME:-~/.cache}/effect-ui-react/js-framework-benchmark/runs/<UTC timestamp>`. |
| `-- <bench args>` | Extra arguments forwarded to every `npm run bench` call (e.g. `-- --count 5 --benchmark 01_ 07_`). |

### Outputs and summarizing

Every run writes:

- `summary.md`: Markdown tables, plus a two-build comparison when exactly two `effect-ui-react` builds ran
- `chart.html`: self-contained HTML chart of pooled medians
- `manifest.txt`: exact commits/worktrees, uncommitted path count, machine, Chromium, harness revision, and `effect` version
- `load.txt` and `logs/`: load average before each framework, plus build, keyed-check, server, and per-pass logs
- `pass1/`, `pass2/`, ...: raw harness JSON results

To re-summarize or combine runs:

```sh
node benchmark/js-framework-benchmark/summarize.mjs <run dir | pass dir>... [--baseline react-hooks] [--compare a,b] [--chart out.html]
```

### How builds are made

- `--ref` exports the commit with `git archive` into a temporary directory, symlinks this checkout's `node_modules`, and packs `packages/effect-ui-react` with `pnpm pack`.
- `--worktree` packs the working tree directly with `pnpm pack` (rewriting only gitignored `dist/`).
- Each build becomes harness entry `effect-ui-react-<label>`, where `<label>` defaults to the 7-char commit SHA for `--ref` or `wt-<sha>` (`wt-<sha>-dirty` if modified) for `--worktree`, unless overridden with `=<label>`.
- Git and working-tree builds install the `effect` version pinned in this checkout's `packages/effect-ui-react/package.json` (`devDependencies.effect`). Published npm builds use their original build-time Effect version, recorded in the manifest: incompatible Effect internals can change between releases. The standalone `effect-ui` entry pins its own Effect version in its package.json.
- The harness is pinned to `0f4e78932bf85ed60b163b801bbdbd720fdda54f`, matching upstream Effect UI's published results.

### Reading and validating results

- **Only compare builds from the same run.** Temperature, background load, and browser state drift between sessions—often by as much as the optimization being tested. Always pass both builds to one `run.sh` invocation instead of comparing against old numbers.
- **Use `script` time as the primary signal.** `total` includes layout and paint (roughly fixed per machine regardless of framework); `script` isolates framework JS cost.
- **Require multi-pass separation for A/B claims.** With `--passes 2` (or more), `--compare` marks a change as real (`better` / `worse`) only when every pass agrees in direction with no overlap between per-pass medians and the pooled median shifts by at least `2%`. Anything else is `≈ noise`. Single-pass runs (`--passes 1`) are only for smoke checks. Repeated cycles (`--pass-order cycle`) preserve the requested order but do not counterbalance drift; report that limitation.
- **Account for first paint.** The harness measures first paint in the same page load as bundle size while Brotli-compressing each script synchronously on request (~1.2–1.4 ms per uncompressed kB on an M1 Pro), so first paint mostly reflects uncompressed bundle size.
- **Compare ratios across machines, not milliseconds.** Use `× react-hooks` or `× vanillajs` when comparing with upstream Effect UI's Linux VM numbers.
- **Updating checked-in results.** When refreshing `benchmark/js-framework-benchmark/results/`, update the tables, environment metadata, versions, and analysis in `benchmark/js-framework-benchmark/README.md` to match.
