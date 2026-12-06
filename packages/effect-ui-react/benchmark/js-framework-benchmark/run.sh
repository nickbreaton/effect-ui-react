#!/usr/bin/env bash
# Runs krausest/js-framework-benchmark (keyed) for one or more builds of effect-ui-react, side by
# side with Effect UI's HTML host and other frameworks, in one session. See README.md.
#
#   packages/effect-ui-react/benchmark/js-framework-benchmark/run.sh [options] [-- <bench args>]
#
#   --ref <git-ref>[=<label>]     Build effect-ui-react from a commit (repeatable). The commit is
#                                 exported with `git archive`; no checkout is touched.
#   --worktree <path>[=<label>]   Build effect-ui-react from a working tree as it is on disk,
#                                 uncommitted and untracked files included (repeatable). Packing
#                                 builds that tree's gitignored `dist/`; its source is not changed.
#                                 With no --ref or --worktree, the current checkout is used.
#   --with <a,b,...>              Frameworks to compare against: effect-ui (Effect UI's HTML host,
#                                 built from apps/effect-ui), vanillajs, react-hooks, vue, svelte,
#                                 solid. Default: effect-ui,react-hooks.
#   --passes <n>                  Full passes over every framework (default 2). Even passes run
#                                 in reverse order, so slow drift on the machine hits both ends.
#   --harness <dir>               Where the harness is cloned and built. Default:
#                                 ${XDG_CACHE_HOME:-~/.cache}/effect-ui-react/js-framework-benchmark
#   --out <dir>                   Where results go. Default: <harness>/runs/<UTC timestamp>
#   -- <bench args>               Passed to every `npm run bench`, e.g. -- --count 5
#                                 or -- --benchmark 01_ 04_
#
# The browser is $CHROMIUM, else the newest Chromium Playwright installed, else `chromium` on PATH.
# Every effect-ui-react build and the effect-ui app use the `effect` version this checkout's
# packages/effect-ui-react/package.json pins, so builds differ only in effect-ui-react itself.
#
# Needs git, node, npm, pnpm and curl, plus `pnpm install` in this repository (and in any
# --worktree). Takes about 5 minutes per framework per pass.
set -euo pipefail

HARNESS_REV=0f4e78932bf85ed60b163b801bbdbd720fdda54f
HARNESS_FRAMEWORKS="vanillajs react-hooks vue svelte solid"
PORT=8080

here=$(cd "$(dirname "$0")" && pwd)
repo=$(git -C "$here" rev-parse --show-toplevel)
lib="$repo/packages/effect-ui-react"

usage() {
  sed -n '2,/^set -euo/p' "$0" | sed '$d' | sed 's/^# \{0,1\}//'
  exit "${1:-0}"
}
die() {
  echo "error: $*" >&2
  exit 1
}

harness="${XDG_CACHE_HOME:-$HOME/.cache}/effect-ui-react/js-framework-benchmark"
out=""
passes=2
with="effect-ui,react-hooks"
specs=()
bench_args=()
while [ $# -gt 0 ]; do
  case "$1" in
    --ref) [ $# -ge 2 ] || die "--ref needs a value"; specs+=("ref:$2"); shift 2 ;;
    --worktree) [ $# -ge 2 ] || die "--worktree needs a value"; specs+=("tree:$2"); shift 2 ;;
    --with) [ $# -ge 2 ] || die "--with needs a value"; with=$2; shift 2 ;;
    --passes) [ $# -ge 2 ] || die "--passes needs a value"; passes=$2; shift 2 ;;
    --harness) [ $# -ge 2 ] || die "--harness needs a value"; harness=$2; shift 2 ;;
    --out) [ $# -ge 2 ] || die "--out needs a value"; out=$2; shift 2 ;;
    -h | --help) usage ;;
    --) shift; bench_args=("$@"); break ;;
    *) echo "unknown argument: $1" >&2; usage 1 ;;
  esac
done
[ ${#specs[@]} -gt 0 ] || specs=("tree:$repo")
case "$passes" in '' | *[!0-9]* | 0) die "--passes must be a positive integer" ;; esac

for tool in git node npm pnpm curl; do
  command -v "$tool" > /dev/null || die "$tool is not on PATH"
done
[ -d "$lib/node_modules" ] || die "run pnpm install in $repo first"

# Labels become directory names and harness version strings: keep them to [a-z0-9.-].
sanitize() { printf '%s' "$1" | LC_ALL=C sed 's/[^A-Za-z0-9.]/-/g' | tr 'A-Z' 'a-z'; }

effect_version=$(node -p 'require(process.argv[1]).devDependencies.effect' "$lib/package.json")
lib_version=$(node -p 'require(process.argv[1]).version' "$lib/package.json")

mkdir -p "$harness"
harness=$(cd "$harness" && pwd)
out=${out:-"$harness/runs/$(date -u +%Y%m%dT%H%M%SZ)"}
mkdir -p "$out/logs"
out=$(cd "$out" && pwd)
logs="$out/logs"
work=$(mktemp -d "${TMPDIR:-/tmp}/effect-ui-react-jfb.XXXXXX")

server=""
cleanup() {
  if [ -n "$server" ]; then kill -- "-$server" 2> /dev/null || kill "$server" 2> /dev/null || true; fi
  rm -rf "${work:?}"
}
trap cleanup EXIT

# Keep a Mac awake for as long as this script runs.
if command -v caffeinate > /dev/null; then caffeinate -i -w $$ & fi

load_average() {
  if [ -r /proc/loadavg ]; then cut -d' ' -f1-3 /proc/loadavg; else sysctl -n vm.loadavg | tr -d '{}' | xargs; fi
}

find_chromium() {
  if [ -n "${CHROMIUM:-}" ]; then
    echo "$CHROMIUM"
    return
  fi
  local found="" c
  for c in "$HOME"/Library/Caches/ms-playwright/chromium-*/chrome-mac*/"Google Chrome for Testing.app"/Contents/MacOS/"Google Chrome for Testing" \
    "$HOME"/.cache/ms-playwright/chromium-*/chrome-linux*/chrome; do
    if [ -x "$c" ]; then found=$c; fi
  done
  if [ -n "$found" ]; then
    echo "$found"
    return
  fi
  command -v chromium || command -v chromium-browser ||
    die "no Chromium found: set CHROMIUM, or run \`pnpm exec playwright install chromium\`"
}
chromium=$(find_chromium)

# --- what to build -------------------------------------------------------------------------------

names=()    # harness entry directory names, in run order
sources=()  # "ref:<sha>" or "tree:<path>" for effect-ui-react builds, "" for the others
for spec in "${specs[@]}"; do
  kind=${spec%%:*}
  value=${spec#*:}
  target=${value%%=*}
  label=""
  case "$value" in *=*) label=${value#*=} ;; esac
  if [ "$kind" = ref ]; then
    sha=$(git -C "$repo" rev-parse --verify --quiet "$target^{commit}") || die "unknown ref: $target"
    label=${label:-$(git -C "$repo" rev-parse --short=7 "$sha")}
    source="ref:$sha"
  else
    [ -f "$target/packages/effect-ui-react/package.json" ] || die "not an effect-ui-react checkout: $target"
    [ -d "$target/packages/effect-ui-react/node_modules" ] || die "run pnpm install in $target first"
    target=$(cd "$target" && pwd)
    if [ -z "$label" ]; then
      label="wt-$(git -C "$target" rev-parse --short=7 HEAD)"
      if [ -n "$(git -C "$target" status --porcelain)" ]; then label="$label-dirty"; fi
    fi
    source="tree:$target"
  fi
  name="effect-ui-react-$(sanitize "$label")"
  for existing in ${names[@]+"${names[@]}"}; do
    [ "$existing" != "$name" ] || die "two builds are both named $name: give one a label with =<label>"
  done
  names+=("$name")
  sources+=("$source")
done

harness_frameworks=()
for f in $(printf '%s' "$with" | tr ',' ' '); do
  if [ "$f" = effect-ui ]; then
    names+=(effect-ui)
    sources+=("")
    continue
  fi
  case " $HARNESS_FRAMEWORKS " in
    *" $f "*) ;;
    *) die "unknown framework in --with: $f (choose from effect-ui $HARNESS_FRAMEWORKS)" ;;
  esac
  harness_frameworks+=("$f")
  names+=("$f")
  sources+=("")
done

# --- harness -------------------------------------------------------------------------------------

echo "== harness at $harness"
if [ ! -d "$harness/.git" ]; then
  git clone --filter=blob:none --sparse https://github.com/krausest/js-framework-benchmark.git "$harness"
fi
git -C "$harness" checkout --quiet "$HARNESS_REV"
sparse=('/*' '!/frameworks/')
for f in ${harness_frameworks[@]+"${harness_frameworks[@]}"}; do sparse+=("/frameworks/keyed/$f/"); done
git -C "$harness" sparse-checkout set --no-cone "${sparse[@]}"

marker="$harness/.effect-ui-react-setup"
if [ "$(cat "$marker" 2> /dev/null || true)" != "$HARNESS_REV" ]; then
  echo "== installing the harness (once per revision)"
  {
    # The root package.json only holds lint tools, whose peer ranges conflict.
    (cd "$harness" && npm ci --legacy-peer-deps)
    (cd "$harness/server" && npm ci)
    (cd "$harness/webdriver-ts" && npm ci && npm run compile)
  } > "$logs/harness-install.log" 2>&1 || die "harness install failed: see $logs/harness-install.log"
  echo "$HARNESS_REV" > "$marker"
fi

# --- builds --------------------------------------------------------------------------------------

# install_app <entry name> <app dir under apps/> <frameworkVersion> [<effect-ui-react tarball>]
install_app() {
  local name=$1 app=$2 version=$3 tarball=${4:-}
  local dir="$harness/frameworks/keyed/$name"
  rm -rf "${harness:?}/frameworks/keyed/${name:?}"
  mkdir -p "$dir"
  cp -R "$here/apps/$app/." "$dir/"
  if [ -n "$tarball" ]; then cp "$tarball" "$dir/effect-ui-react.tgz"; fi
  node -e '
    const fs = require("node:fs")
    const [file, name, version, effect] = process.argv.slice(1)
    const pkg = JSON.parse(fs.readFileSync(file, "utf8"))
    pkg.name = "js-framework-benchmark-" + name
    pkg["js-framework-benchmark"].frameworkVersion = version
    pkg.dependencies.effect = effect
    fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + "\n")
  ' "$dir/package.json" "$name" "$version" "$effect_version"
  (cd "$dir" && npm install --no-audit --no-fund && npm run build-prod) > "$logs/build-$name.log" 2>&1 ||
    die "building $name failed: see $logs/build-$name.log"
}

# pack <source> <destination dir>: writes <destination dir>/effect-ui-react.tgz
pack() {
  local source=$1 dest=$2 dir
  mkdir -p "$dest"
  case "$source" in
    ref:*)
      dir="$work/src-${source#ref:}"
      mkdir -p "$dir"
      git -C "$repo" archive "${source#ref:}" | tar -x -C "$dir"
      [ -d "$dir/packages/effect-ui-react" ] || die "${source#ref:} has no packages/effect-ui-react"
      # Borrow this checkout's dependencies to build the exported commit.
      ln -s "$repo/node_modules" "$dir/node_modules"
      ln -s "$lib/node_modules" "$dir/packages/effect-ui-react/node_modules"
      ;;
    tree:*) dir=${source#tree:} ;;
  esac
  (cd "$dir/packages/effect-ui-react" && pnpm pack --pack-destination "$dest") > "$dest/pack.log" 2>&1 ||
    die "packing $source failed: see $dest/pack.log"
  mv "$dest"/effect-ui-react-*.tgz "$dest/effect-ui-react.tgz"
}

manifest="$out/manifest.txt"
{
  echo "date: $(date -u +%FT%TZ)"
  echo "machine: $(uname -sm), $( (sysctl -n machdep.cpu.brand_string 2> /dev/null || grep -m1 'model name' /proc/cpuinfo 2> /dev/null | cut -d: -f2) | xargs), $(getconf _NPROCESSORS_ONLN) CPUs"
  echo "chromium: $("$chromium" --version 2> /dev/null || echo "$chromium")"
  echo "harness: krausest/js-framework-benchmark $HARNESS_REV"
  echo "effect: $effect_version"
  echo "passes: $passes"
  echo "bench args: ${bench_args[*]-}"
  echo "builds:"
} > "$manifest"

i=0
for name in "${names[@]}"; do
  source=${sources[$i]}
  i=$((i + 1))
  case "$name" in
    effect-ui-react-*)
      echo "== packing and building $name from ${source#*:}"
      pack "$source" "$work/pack-$name"
      install_app "$name" effect-ui-react "$lib_version" "$work/pack-$name/effect-ui-react.tgz"
      if [ "${source%%:*}" = tree ]; then
        detail="worktree ${source#tree:} at $(git -C "${source#tree:}" rev-parse --short=7 HEAD)"
        changes=$(git -C "${source#tree:}" status --porcelain | wc -l | xargs)
        if [ "$changes" != 0 ]; then detail="$detail + $changes uncommitted/untracked paths"; fi
      else
        detail="commit ${source#ref:}"
      fi
      echo "  $name: $detail" >> "$manifest"
      ;;
    effect-ui)
      echo "== building effect-ui (Effect UI HTML host, effect $effect_version)"
      install_app effect-ui effect-ui "$effect_version"
      echo "  effect-ui: Effect UI HTML host, apps/effect-ui, effect $effect_version" >> "$manifest"
      ;;
    *)
      echo "== building $name"
      (cd "$harness/frameworks/keyed/$name" && npm ci && npm run build-prod) > "$logs/build-$name.log" 2>&1 ||
        die "building $name failed: see $logs/build-$name.log"
      echo "  $name: harness entry at $HARNESS_REV" >> "$manifest"
      ;;
  esac
done

# --- run -----------------------------------------------------------------------------------------

if curl -sf "localhost:$PORT/ls" > /dev/null; then
  die "something is already serving on port $PORT: stop it (an earlier benchmark server?) and retry"
fi
# Job control puts the server in its own process group, so cleanup stops tsx and its children.
set -m
(cd "$harness/server" && exec ./node_modules/.bin/tsx index.ts) > "$logs/server.log" 2>&1 &
server=$!
set +m
for _ in $(seq 60); do
  if curl -sf "localhost:$PORT/ls" > /dev/null; then break; fi
  sleep 1
done
curl -sf "localhost:$PORT/ls" > /dev/null || die "the harness server did not start: see $logs/server.log"

cd "$harness/webdriver-ts"

echo "== checking every build is keyed"
keyed_args=()
for name in "${names[@]}"; do keyed_args+=("keyed/$name"); done
npm run isKeyed -- --headless --chromeBinary "$chromium" "${keyed_args[@]}" > "$logs/is-keyed.log" 2>&1 || true
keyed=$(grep -c "It'll appear as keyed" "$logs/is-keyed.log" || true)
if [ "$keyed" != "${#names[@]}" ]; then
  grep "is keyed\|non-keyed\|is not keyed" "$logs/is-keyed.log" >&2 || true
  die "only $keyed of ${#names[@]} builds passed the keyed check: see $logs/is-keyed.log"
fi

printf '%s\n' "${names[@]}" > "$out/frameworks.txt"
cpus=$(getconf _NPROCESSORS_ONLN)
failed=()
for pass in $(seq "$passes"); do
  order=()
  if [ $((pass % 2)) = 1 ]; then
    order=("${names[@]}")
  else
    for ((j = ${#names[@]} - 1; j >= 0; j--)); do order+=("${names[$j]}"); done
  fi
  rm -rf results
  mkdir results
  for name in "${order[@]}"; do
    load=$(load_average)
    echo "== pass $pass/$passes: $name (load $load)"
    echo "pass $pass $name $(date -u +%FT%TZ) $load" >> "$out/load.txt"
    if awk -v l="${load%% *}" -v c="$cpus" 'BEGIN { exit !(l > c / 2) }'; then
      echo "   warning: load average ${load%% *} on $cpus CPUs: other work may skew these numbers" >&2
    fi
    log="$logs/pass$pass-$name.log"
    if ! npm run bench -- --headless --chromeBinary "$chromium" ${bench_args[@]+"${bench_args[@]}"} --framework "keyed/$name" > "$log" 2>&1; then
      echo "   failed, retrying once: $(grep -m1 failed "$log" || true)" >&2
      npm run bench -- --headless --chromeBinary "$chromium" ${bench_args[@]+"${bench_args[@]}"} --framework "keyed/$name" > "$log" 2>&1 ||
        failed+=("pass $pass $name")
    fi
  done
  rm -rf "$out/pass$pass"
  cp -R results "$out/pass$pass"
done

# --- summary -------------------------------------------------------------------------------------

compare=()
ours=()
for name in "${names[@]}"; do
  case "$name" in effect-ui-react-*) ours+=("$name") ;; esac
done
if [ ${#ours[@]} = 2 ]; then compare=(--compare "${ours[0]},${ours[1]}"); fi
node "$here/summarize.mjs" "$out" ${compare[@]+"${compare[@]}"} --chart "$out/chart.html" | tee "$out/summary.md"

echo
echo "results: $out (summary.md, chart.html, manifest.txt, load.txt, logs/)"
echo "startup without server compression: node $here/startup.mjs --harness $harness ${names[*]}"
if [ ${#failed[@]} -gt 0 ]; then
  printf 'failed after a retry: %s\n' "${failed[@]}" >&2
  exit 1
fi
