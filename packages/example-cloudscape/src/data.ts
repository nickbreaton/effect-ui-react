import { Schema } from "effect"

export const InstanceState = Schema.Literals(["running", "stopped", "pending"])
export type InstanceState = typeof InstanceState.Type

export const Instance = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  type: Schema.String,
  region: Schema.String,
  state: InstanceState,
  cpu: Schema.Number
})
export type Instance = typeof Instance.Type

export const REGIONS = ["us-east", "eu-west", "ap-south"] as const
export const TYPES = ["t3.micro", "t3.large", "m5.xlarge", "c6g.2xlarge"] as const

export const TimeRange = Schema.Literals(["24h", "7d", "30d"])
export type TimeRange = typeof TimeRange.Type

// A tiny deterministic PRNG, so the sample data is identical on every load.
function random(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

const NAMES = ["api", "web", "worker", "cache", "search", "billing", "auth", "queue", "etl", "edge"]

export const initialInstances: ReadonlyArray<Instance> = (() => {
  const next = random(7)
  return Array.from({ length: 42 }, (_, i): Instance => {
    const roll = next()
    return {
      id: `i-${(0x3fa2c1 + i * 7919).toString(16)}`,
      name: `${NAMES[i % NAMES.length]}-${String(Math.floor(i / NAMES.length) + 1).padStart(2, "0")}`,
      type: TYPES[Math.floor(next() * TYPES.length)]!,
      region: REGIONS[Math.floor(next() * REGIONS.length)]!,
      state: roll < 0.7 ? "running" : roll < 0.9 ? "stopped" : "pending",
      cpu: Math.round(next() * 9000) / 100
    }
  })
})()

const POINTS: Record<TimeRange, { readonly count: number; readonly stepHours: number }> = {
  "24h": { count: 24, stepHours: 1 },
  "7d": { count: 28, stepHours: 6 },
  "30d": { count: 30, stepHours: 24 }
}

const END = Date.UTC(2026, 11, 3, 12)

export interface Point {
  readonly x: Date
  readonly y: number
}

export interface RegionSeries {
  readonly title: string
  readonly type: "line"
  readonly data: ReadonlyArray<Point>
  readonly valueFormatter: (y: number) => string
}

const percent = (y: number) => `${y.toFixed(1)}%`

function cpuSeries(range: TimeRange): ReadonlyArray<RegionSeries> {
  const { count, stepHours } = POINTS[range]
  return REGIONS.map((region, r) => {
    const next = random(100 + r * 31 + count)
    let level = 30 + r * 12
    return {
      title: region,
      type: "line" as const,
      valueFormatter: percent,
      data: Array.from({ length: count }, (_, i) => {
        level = Math.min(95, Math.max(5, level + (next() - 0.5) * 14))
        return { x: new Date(END - (count - 1 - i) * stepHours * 3_600_000), y: Math.round(level * 10) / 10 }
      })
    }
  })
}

// Built once per range: Cloudscape matches `highlightedSeries` by identity,
// so the Model stores a title and the view looks the series up here.
export const cpuByRange: Record<TimeRange, ReadonlyArray<RegionSeries>> = {
  "24h": cpuSeries("24h"),
  "7d": cpuSeries("7d"),
  "30d": cpuSeries("30d")
}

export interface ServiceBar {
  readonly title: string
  readonly type: "bar"
  readonly data: ReadonlyArray<{ readonly x: string; readonly y: number }>
}

const SERVICES = ["api", "web", "worker", "search", "auth"] as const

function requestBars(range: TimeRange): ReadonlyArray<ServiceBar> {
  const scale = range === "24h" ? 1 : range === "7d" ? 7 : 30
  return (["2xx", "4xx", "5xx"] as const).map((status, s) => {
    const next = random(300 + s * 17 + scale)
    const share = [0.9, 0.08, 0.02][s]!
    return {
      title: status,
      type: "bar" as const,
      data: SERVICES.map((service) => ({
        x: service,
        y: Math.round((40 + next() * 60) * 1000 * scale * share)
      }))
    }
  })
}

export const requestsByRange: Record<TimeRange, ReadonlyArray<ServiceBar>> = {
  "24h": requestBars("24h"),
  "7d": requestBars("7d"),
  "30d": requestBars("30d")
}

export const SERVICE_NAMES = SERVICES
