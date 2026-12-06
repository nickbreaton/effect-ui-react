// Summarizes js-framework-benchmark results as Markdown, and optionally as an HTML chart.
//
//   node summarize.mjs <run dir | pass dir>... [--baseline <name>] [--compare <a>,<b>] [--chart <file.html>]
//
// A run dir is what run.sh writes (it holds pass1/, pass2/, ...); a pass dir is one harness
// `webdriver-ts/results` directory. Every pass's values are pooled: a cell is the median of all
// of them. CPU times come from the Chrome trace, in ms: `total` runs from the click to the end of
// the next paint, `script` is the JavaScript inside it. Memory is the JS heap in MB, sizes kB.
//
// --baseline   Framework the geometric means are relative to (default: vanillajs if present,
//              else react-hooks, else the first framework).
// --compare    Two frameworks to compare metric by metric. A change is reported as real only when
//              every pass of one sits on the same side of every pass of the other (by per-pass
//              median) and the pooled medians differ by at least 2%; anything else is noise.
// --chart      Also write a self-contained HTML chart of the pooled medians.
//
// Adapted from Effect-TS/ui's packages/ui/benchmark/js-framework-benchmark/summarize.mjs.
import * as fs from "node:fs"
import * as path from "node:path"

const args = process.argv.slice(2)
const dirs = []
let baselineArg
let compareArg
let chartFile
for (let i = 0; i < args.length; i++) {
  const arg = args[i]
  if (arg === "--baseline") baselineArg = args[++i]
  else if (arg === "--compare") compareArg = args[++i]
  else if (arg === "--chart") chartFile = args[++i]
  else if (arg.startsWith("--")) fail(`unknown option ${arg}`)
  else dirs.push(arg)
}
if (dirs.length === 0) {
  fail("usage: summarize.mjs <run dir | pass dir>... [--baseline <name>] [--compare <a>,<b>] [--chart <file.html>]")
}

function fail(message) {
  console.error(message)
  process.exit(1)
}

// A run dir expands to its pass dirs, in pass order.
const passDirs = dirs.flatMap((dir) => {
  const passes = fs.readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^pass\d+$/.test(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => Number(a.slice(4)) - Number(b.slice(4)))
  return passes.length > 0 ? passes.map((pass) => path.join(dir, pass)) : [dir]
})

const cpu = {
  "01_run1k": "create 1,000 rows",
  "02_replace1k": "replace 1,000 rows",
  "03_update10th1k_x16": "update every 10th row",
  "04_select1k": "select row",
  "05_swap1k": "swap rows",
  "06_remove-one-1k": "remove row",
  "07_create10k": "create 10,000 rows",
  "08_create1k-after1k_x2": "append 1,000 rows",
  "09_clear1k_x8": "clear 1,000 rows"
}
const other = {
  "21_ready-memory": "ready memory (MB)",
  "22_run-memory": "memory with 1,000 rows (MB)",
  "25_run-clear-memory": "memory after create/clear ×5 (MB)",
  "41_size-uncompressed": "uncompressed size (kB)",
  "42_size-compressed": "compressed size (kB)",
  "43_first-paint": "first paint (ms) †"
}
const firstPaintNote = "† The harness measures first paint in the same page load as size, with its server " +
  "Brotli-compressing each script synchronously on request, so larger bundles also pay for compression " +
  "(roughly 1.2–1.4 ms per uncompressed kB on an M1 Pro). Use startup.mjs to see paint without it."

// "<dir>-v<version>-keyed" -> "<dir>". The last "-v<digit>" starts the version.
const frameworkName = (id) => {
  const name = id.replace(/-keyed$/, "")
  const match = /^(.*)-v\d/.exec(name)
  return match ? match[1] : name
}

// values: metric key ("total" | "script" | "DEFAULT") -> benchmark -> framework -> pass index -> numbers
const values = new Map()
const versions = new Map()
const order = []
passDirs.forEach((dir, pass) => {
  for (const file of fs.readdirSync(dir).filter((file) => file.endsWith(".json")).sort()) {
    const result = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"))
    if (typeof result.framework !== "string" || result.values === undefined) continue
    const framework = frameworkName(result.framework)
    if (!versions.has(framework)) order.push(framework)
    versions.set(framework, result.framework)
    for (const [key, { values: numbers }] of Object.entries(result.values)) {
      const byBenchmark = values.get(key) ?? new Map()
      values.set(key, byBenchmark)
      const byFramework = byBenchmark.get(result.benchmark) ?? new Map()
      byBenchmark.set(result.benchmark, byFramework)
      const byPass = byFramework.get(framework) ?? []
      byFramework.set(framework, byPass)
      byPass[pass] = [...(byPass[pass] ?? []), ...numbers]
    }
  }
})
if (order.length === 0) fail(`no results found in ${passDirs.join(", ")}`)

// run.sh records its framework order in frameworks.txt; without it, results are in file order.
const listed = dirs.flatMap((dir) => {
  const file = path.join(dir, "frameworks.txt")
  return fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").filter(Boolean) : []
})
const frameworks = [
  ...listed.filter((f, i) => order.includes(f) && listed.indexOf(f) === i),
  ...order.filter((f) => !listed.includes(f))
]
const baseline = baselineArg ??
  ["vanillajs", "react-hooks"].find((f) => frameworks.includes(f)) ?? frameworks[0]
if (!frameworks.includes(baseline)) fail(`--baseline ${baseline} has no results`)

const median = (xs) => {
  if (xs.length === 0) return undefined
  const sorted = [...xs].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}
const passesOf = (key, benchmark, framework) =>
  (values.get(key)?.get(benchmark)?.get(framework) ?? []).filter((xs) => xs !== undefined)
const pooled = (key, benchmark, framework) => median(passesOf(key, benchmark, framework).flat())
const perPass = (key, benchmark, framework) => passesOf(key, benchmark, framework).map(median)
const metricKey = (benchmark) => (benchmark in cpu ? "script" : "DEFAULT")

const format = (x) => x === undefined || Number.isNaN(x) ? "" : x >= 100 ? x.toFixed(0) : x.toFixed(1)
const geomean = (ratios) =>
  ratios.length === 0 || ratios.some((r) => !Number.isFinite(r))
    ? undefined
    : Math.exp(ratios.reduce((sum, r) => sum + Math.log(r), 0) / ratios.length)
const relative = (key, framework, pick = (b, f) => pooled(key, b, f)) =>
  geomean(Object.keys(cpu).map((b) => pick(b, framework) / pick(b, baseline)))

const row = (cells) => "| " + cells.join(" | ") + " |"
const table = (title, rows) =>
  [row([title, ...frameworks]), row(["---", ...frameworks.map(() => "---:")]), ...rows.map(row)].join("\n")

const lines = []
lines.push(`${passDirs.length} pass${passDirs.length === 1 ? "" : "es"} pooled: ${passDirs.join(", ")}`, "")
for (const key of ["script", "total"]) {
  lines.push(
    table(`CPU, ${key} (ms)`, [
      ...Object.entries(cpu).map(([b, label]) => [label, ...frameworks.map((f) => format(pooled(key, b, f)))]),
      [`**× ${baseline}** (geomean)`, ...frameworks.map((f) => {
        const x = relative(key, f)
        return x === undefined ? "" : `**${x.toFixed(2)}**`
      })]
    ]),
    ""
  )
}
lines.push(
  table("Memory and size", Object.entries(other).map(([b, label]) =>
    [label, ...frameworks.map((f) => format(pooled("DEFAULT", b, f)))]
  )),
  "",
  firstPaintNote,
  ""
)
if (passDirs.length > 1) {
  lines.push(
    table(`Script × ${baseline} per pass (consistency check)`, passDirs.map((dir, i) => [
      path.basename(dir),
      ...frameworks.map((f) => {
        const x = relative("script", f, (b, fw) => median(passesOf("script", b, fw)[i] ?? []))
        return x === undefined ? "" : x.toFixed(2)
      })
    ])),
    ""
  )
}

let comparison
if (compareArg !== undefined) {
  const [a, b] = compareArg.split(",")
  for (const f of [a, b]) if (!frameworks.includes(f)) fail(`--compare: ${f} has no results`)
  comparison = { a, b, changes: new Map() }
  const compareRow = (benchmark, label) => {
    const key = metricKey(benchmark)
    const passesA = perPass(key, benchmark, a)
    const passesB = perPass(key, benchmark, b)
    const pooledA = pooled(key, benchmark, a)
    const pooledB = pooled(key, benchmark, b)
    if (pooledA === undefined || pooledB === undefined) return undefined
    const change = (pooledB / pooledA - 1) * 100
    const separated = Math.max(...passesB) < Math.min(...passesA) ||
      Math.min(...passesB) > Math.max(...passesA)
    const real = passDirs.length > 1 && separated && Math.abs(change) >= 2
    comparison.changes.set(benchmark, { change, real })
    const verdict = passDirs.length === 1
      ? "one pass: rerun to judge"
      : real
      ? change < 0 ? "**better**" : "**worse**"
      : "≈ noise"
    return [
      label,
      passesA.map(format).join(" / "),
      passesB.map(format).join(" / "),
      format(pooledA),
      format(pooledB),
      `${change >= 0 ? "+" : ""}${change.toFixed(1)}%`,
      verdict
    ]
  }
  const rows = [...Object.entries(cpu), ...Object.entries(other)]
    .map(([benchmark, label]) => compareRow(benchmark, benchmark in cpu ? `${label} (script ms)` : label))
    .filter((r) => r !== undefined)
  lines.push(
    `### ${a} → ${b}`,
    "",
    row(["Metric", `${a} per pass`, `${b} per pass`, a, b, "change", "verdict"]),
    row(["---", "---:", "---:", "---:", "---:", "---:", "---"]),
    ...rows.map(row),
    "",
    "Lower is better everywhere. A change counts only when every pass agrees in direction with no overlap " +
      "between per-pass medians and the pooled change is at least 2%.",
    ""
  )
}
lines.push("Versions: " + frameworks.map((f) => versions.get(f)).join(", "))
console.log(lines.join("\n"))

if (chartFile !== undefined) {
  fs.writeFileSync(chartFile, chart())
  console.error(`chart: ${chartFile}`)
}

function chart() {
  // The reference categorical palette from the dataviz skill, light and dark steps, in fixed
  // order: a framework keeps its color for as long as it keeps its position in the run.
  const light = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"]
  const dark = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"]
  if (frameworks.length > light.length) fail(`--chart supports up to ${light.length} frameworks`)
  const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" })[c])
  const vars = (steps) => steps.slice(0, frameworks.length).map((c, i) => `--s${i}: ${c};`).join(" ")
  const legend = frameworks.map((f, i) => `<span><i style="background:var(--s${i})"></i>${escape(f)}</span>`).join("")
  const group = (benchmark, label, unit) => {
    const key = metricKey(benchmark)
    const vals = frameworks.map((f) => pooled(key, benchmark, f))
    if (vals.every((v) => v === undefined)) return ""
    const max = Math.max(...vals.filter((v) => v !== undefined))
    const change = comparison?.changes.get(benchmark)
    const badge = change?.real
      ? `<b class="${change.change < 0 ? "good" : "bad"}" title="${escape(comparison.a)} → ${escape(comparison.b)}">${change.change > 0 ? "+" : ""}${change.change.toFixed(0)}%</b>`
      : ""
    return `<div class="op"><div class="name"><span>${escape(label)}</span>${badge}</div>` +
      vals.map((v, i) =>
        v === undefined ? "" :
          `<div class="row" title="${escape(frameworks[i])}: ${format(v)} ${unit}"><div><div class="bar" style="width:${(v / max) * 100}%;background:var(--s${i})"></div></div><span>${format(v)}</span></div>`
      ).join("") + "</div>"
  }
  const ratios = frameworks.map((f, i) => ({ f, i, x: relative("script", f) }))
    .filter(({ x }) => x !== undefined).sort((p, q) => p.x - q.x)
  const top = Math.max(...ratios.map(({ x }) => x), 1) * 1.08
  const ranking = ratios.map(({ f, i, x }) =>
    `<div>${escape(f)}</div><div class="track" title="${escape(f)}: ${x.toFixed(2)}× ${escape(baseline)}"><div class="ref" style="left:${100 / top}%"></div><div class="bar" style="width:${(x / top) * 100}%;background:var(--s${i})"></div></div><span>${x.toFixed(2)}×</span>`
  ).join("")
  const unitOf = (label) => /\(MB\)/.test(label) ? "MB" : /\(kB\)/.test(label) ? "kB" : "ms"
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Benchmark Results</title>
<style>
  :root { color-scheme: light; --bg: #ffffff; --fg: #191919; --muted: #666666; --good: #008a17; --bad: #d03b3c; ${vars(light)} }
  @media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { color-scheme: dark; --bg: #191919; --fg: #efefef; --muted: #9c9c9c; --good: #0aac23; --bad: #eb6263; ${vars(dark)} } }
  :root[data-theme="dark"] { color-scheme: dark; --bg: #191919; --fg: #efefef; --muted: #9c9c9c; --good: #0aac23; --bad: #eb6263; ${vars(dark)} }
  body { margin: 0; padding: 24px 16px; background: var(--bg); color: var(--fg); font: 14px/1.4 system-ui, sans-serif; }
  main { max-width: 960px; margin: 0 auto; display: grid; gap: 28px; }
  h1 { font-size: 18px; margin: 0; } h2 { font-size: 15px; margin: 0 0 2px; }
  p { margin: 0 0 12px; font-size: 12px; color: var(--muted); }
  .legend { display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: 12px; color: var(--muted); }
  .legend span { display: inline-flex; align-items: center; gap: 6px; } .legend i { width: 10px; height: 10px; border-radius: 2px; }
  .rank { display: grid; grid-template-columns: max-content 1fr 52px; gap: 6px 10px; align-items: center; font-size: 13px; }
  .track { position: relative; height: 14px; } .track .bar { height: 14px; }
  .ref { position: absolute; top: -3px; bottom: -3px; border-left: 1px dashed var(--muted); }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 14px 22px; }
  .op { font-size: 12px; } .name { font-weight: 600; margin-bottom: 5px; display: flex; justify-content: space-between; gap: 8px; }
  .name b { font: 11px ui-monospace, monospace; } .good { color: var(--good); } .bad { color: var(--bad); }
  .row { display: grid; grid-template-columns: 1fr 48px; gap: 8px; align-items: center; height: 14px; margin-bottom: 2px; }
  .bar { height: 10px; border-radius: 0 4px 4px 0; min-width: 2px; }
  .row span, .rank span { font: 11px ui-monospace, monospace; color: var(--muted); text-align: right; }
  .row:hover span { color: var(--fg); }
</style></head><body><main>
<h1>js-framework-benchmark</h1>
<div class="legend">${legend}</div>
<section><h2>JavaScript time relative to ${escape(baseline)}</h2><p>Geometric mean over nine operations · lower is faster · dashed line = ${escape(baseline)}</p><div class="rank">${ranking}</div></section>
<section><h2>Median time running JavaScript per operation</h2><p>Milliseconds · lower is faster · each operation on its own scale${comparison ? ` · badges: ${escape(comparison.a)} → ${escape(comparison.b)} where every pass agrees` : ""}</p>
<div class="grid">${Object.entries(cpu).map(([b, label]) => group(b, label, "ms")).join("")}</div></section>
<section><h2>Memory, size and page load</h2><p>Lower is better · each metric on its own scale</p>
<div class="grid">${Object.entries(other).map(([b, label]) => group(b, label.replace(/ \((MB|kB|ms)\)/, "").replace(" †", ""), unitOf(label))).join("")}</div>
<p style="margin-top:10px">First paint: ${escape(firstPaintNote.slice(2))}</p></section>
<p>${passDirs.length} pass${passDirs.length === 1 ? "" : "es"} pooled · ${escape(frameworks.map((f) => versions.get(f)).join(", "))}</p>
</main></body></html>
`
}
