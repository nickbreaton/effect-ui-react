// Startup diagnostic, separate from the official harness numbers: first paint for each framework
// when its scripts are Brotli-compressed on every request (as the harness server does while it
// measures first paint) and when they are compressed once ahead of time (as a real deployment
// would serve them). The gap between the two is server compression time, not browser work.
//
//   node startup.mjs [--harness <dir>] [--runs <n>] <framework>...
//
// <framework> is a directory under <harness>/frameworks/keyed that run.sh has built, e.g.
// effect-ui-react-wt-1234567 effect-ui react-hooks. Each page loads <runs> times (default 15)
// per mode in a fresh tab; the table shows medians. Uses Playwright's Chromium, or $CHROMIUM.
import { chromium } from "@playwright/test"
import * as fs from "node:fs"
import { createServer } from "node:http"
import * as os from "node:os"
import * as path from "node:path"
import { brotliCompressSync } from "node:zlib"

const args = process.argv.slice(2)
let harness = path.join(process.env.XDG_CACHE_HOME ?? path.join(os.homedir(), ".cache"), "effect-ui-react", "js-framework-benchmark")
let runs = 15
const names = []
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--harness") harness = args[++i]
  else if (args[i] === "--runs") runs = Number(args[++i])
  else if (args[i].startsWith("--")) fail(`unknown option ${args[i]}`)
  else names.push(args[i])
}
if (names.length === 0 || !(runs > 0)) fail("usage: startup.mjs [--harness <dir>] [--runs <n>] <framework>...")
harness = path.resolve(harness)
for (const name of names) {
  if (!fs.existsSync(path.join(harness, "frameworks/keyed", name, "index.html"))) {
    fail(`${name} is not built in ${harness}/frameworks/keyed (run run.sh first)`)
  }
}

function fail(message) {
  console.error(message)
  process.exit(1)
}

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" }
// Serves the harness checkout from / like its own server does (frameworks/keyed/<name>/ and the
// shared /css), with scripts Brotli-compressed on every request or once, ahead of time.
const serve = (mode) => {
  const cache = new Map()
  const server = createServer((request, response) => {
    const url = new URL(request.url, "http://localhost")
    let file = path.join(harness, decodeURIComponent(url.pathname))
    if (!file.startsWith(harness + path.sep) || !fs.existsSync(file)) {
      response.writeHead(404).end()
      return
    }
    if (fs.statSync(file).isDirectory()) file = path.join(file, "index.html")
    const extension = path.extname(file)
    response.setHeader("Cache-Control", "no-store")
    response.setHeader("Content-Type", types[extension] ?? "application/octet-stream")
    if (extension !== ".js") {
      response.end(fs.readFileSync(file))
      return
    }
    response.setHeader("Content-Encoding", "br")
    if (mode === "dynamic") {
      response.end(brotliCompressSync(fs.readFileSync(file)))
      return
    }
    if (!cache.has(file)) cache.set(file, brotliCompressSync(fs.readFileSync(file)))
    response.end(cache.get(file))
  })
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)))
}
const servers = { dynamic: await serve("dynamic"), static: await serve("static") }
const origin = (mode) => `http://127.0.0.1:${servers[mode].address().port}`

const median = (xs) => {
  const sorted = [...xs].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM || undefined })
const rows = []
try {
  for (const name of names) {
    const row = { name }
    for (const mode of ["dynamic", "static"]) {
      // One untimed load first: it fills the precompressed cache, and warms the browser either way.
      const warm = await browser.newPage()
      await warm.goto(`${origin(mode)}/frameworks/keyed/${name}/`, { waitUntil: "load" })
      await warm.close()
      const paint = []
      const wait = []
      const script = []
      for (let i = 0; i < runs; i++) {
        const page = await browser.newPage()
        const cdp = await page.context().newCDPSession(page)
        await cdp.send("Performance.enable")
        await page.goto(`${origin(mode)}/frameworks/keyed/${name}/`, { waitUntil: "load" })
        await page.waitForFunction(() => performance.getEntriesByType("paint").length > 0)
        const timing = await page.evaluate(() => ({
          paint: performance.getEntriesByType("paint")[0].startTime,
          wait: performance.getEntriesByType("resource")
            .filter((entry) => entry.name.endsWith(".js"))
            .reduce((sum, entry) => sum + entry.responseStart - entry.requestStart, 0)
        }))
        const metrics = (await cdp.send("Performance.getMetrics")).metrics
        paint.push(timing.paint)
        wait.push(timing.wait)
        script.push(metrics.find((m) => m.name === "ScriptDuration").value * 1000)
        await page.close()
      }
      row[mode] = { paint: median(paint), wait: median(wait), script: median(script) }
    }
    rows.push(row)
    console.error(`measured ${name}`)
  }
} finally {
  await browser.close()
  servers.dynamic.close()
  servers.static.close()
}

const cell = (x) => (x >= 100 ? x.toFixed(0) : x.toFixed(1))
console.log(`Startup diagnostic, not harness data · ${runs} loads per cell · medians · ${harness}\n`)
console.log("| Framework | first paint, compressed per request (ms) | waiting on server (ms) | first paint, precompressed (ms) | script on load (ms) |")
console.log("| --- | ---: | ---: | ---: | ---: |")
for (const r of rows) {
  console.log(`| ${r.name} | ${cell(r.dynamic.paint)} | ${cell(r.dynamic.wait)} | ${cell(r.static.paint)} | ${cell(r.static.script)} |`)
}
