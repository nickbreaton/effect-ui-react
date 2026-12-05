import { Schema } from "effect"

export const OrderStatus = Schema.Literals(["received", "baking", "delivered"])
export type OrderStatus = typeof OrderStatus.Type

export const Order = Schema.Struct({
  id: Schema.String,
  customer: Schema.String,
  pizza: Schema.String,
  size: Schema.String,
  location: Schema.String,
  status: OrderStatus,
  progress: Schema.Number,
  total: Schema.Number
})
export type Order = typeof Order.Type

export const PIZZAS = ["Margherita", "Pepperoni", "Quattro Formaggi", "Veggie Garden", "BBQ Chicken", "Hawaiian"] as const
export const SIZES = ["S", "M", "L"] as const
export const LOCATIONS = ["Downtown", "Harbor", "Uptown"] as const

const PRICES: Record<string, number> = {
  Margherita: 9.5,
  Pepperoni: 11,
  "Quattro Formaggi": 12.5,
  "Veggie Garden": 10.5,
  "BBQ Chicken": 12,
  Hawaiian: 11
}

const SIZE_FACTOR: Record<string, number> = { S: 0.8, M: 1, L: 1.25 }

export const priceOf = (pizza: string, size: string) =>
  Math.round((PRICES[pizza] ?? 10) * (SIZE_FACTOR[size] ?? 1) * 100) / 100

export const formatPrice = (amount: number) => `$${amount.toFixed(2)}`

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

const CUSTOMERS = ["Ada", "Grace", "Alan", "Edsger", "Barbara", "Ken", "Margaret", "Linus", "Radia", "Tim"]

export const initialOrders: ReadonlyArray<Order> = (() => {
  const next = random(7)
  return Array.from({ length: 42 }, (_, i): Order => {
    const roll = next()
    const pizza = PIZZAS[Math.floor(next() * PIZZAS.length)]!
    const size = SIZES[Math.floor(next() * SIZES.length)]!
    const status = roll < 0.6 ? "delivered" : roll < 0.85 ? "baking" : "received"
    return {
      id: `#${1001 + i}`,
      customer: CUSTOMERS[i % CUSTOMERS.length]!,
      pizza,
      size,
      location: LOCATIONS[Math.floor(next() * LOCATIONS.length)]!,
      status,
      progress: status === "delivered" ? 100 : status === "baking" ? Math.round(10 + next() * 80) : 0,
      total: priceOf(pizza, size)
    }
  })
})()

const POINTS: Record<TimeRange, { readonly count: number; readonly stepHours: number }> = {
  "24h": { count: 24, stepHours: 1 },
  "7d": { count: 28, stepHours: 6 },
  "30d": { count: 30, stepHours: 24 }
}

const END = Date.UTC(2026, 11, 3, 23)

export interface Point {
  readonly x: Date
  readonly y: number
}

export interface LocationSeries {
  readonly title: string
  readonly type: "line"
  readonly data: ReadonlyArray<Point>
  readonly valueFormatter: (y: number) => string
}

const orderCount = (y: number) => `${y} orders`

// Orders follow the day: quiet mornings, a lunch bump and a dinner rush.
const rush = (hour: number) =>
  0.15 + 0.5 * Math.exp(-((hour - 12.5) ** 2) / 3) + Math.exp(-((hour - 19) ** 2) / 4)

function orderSeries(range: TimeRange): ReadonlyArray<LocationSeries> {
  const { count, stepHours } = POINTS[range]
  return LOCATIONS.map((location, l) => {
    const next = random(100 + l * 31 + count)
    const busy = 1 - l * 0.2
    return {
      title: location,
      type: "line" as const,
      valueFormatter: orderCount,
      data: Array.from({ length: count }, (_, i) => {
        const x = new Date(END - (count - 1 - i) * stepHours * 3_600_000)
        const perHour = 30 * busy * rush(x.getUTCHours())
        const total = stepHours === 1 ? perHour : 30 * busy * 0.4 * stepHours
        return { x, y: Math.round(total * (0.85 + next() * 0.3)) }
      })
    }
  })
}

// Built once per range: Cloudscape matches `highlightedSeries` by identity,
// so the Model stores a title and the view looks the series up here.
export const ordersByRange: Record<TimeRange, ReadonlyArray<LocationSeries>> = {
  "24h": orderSeries("24h"),
  "7d": orderSeries("7d"),
  "30d": orderSeries("30d")
}

export interface SizeBar {
  readonly title: string
  readonly type: "bar"
  readonly data: ReadonlyArray<{ readonly x: string; readonly y: number }>
}

// How often each pizza sells relative to the others.
const POPULARITY: Record<string, number> = {
  Margherita: 1,
  Pepperoni: 1.1,
  "Quattro Formaggi": 0.5,
  "Veggie Garden": 0.6,
  "BBQ Chicken": 0.8,
  Hawaiian: 1.3
}

function pizzaBars(range: TimeRange): ReadonlyArray<SizeBar> {
  const scale = range === "24h" ? 1 : range === "7d" ? 7 : 30
  return SIZES.map((size, s) => {
    const next = random(300 + s * 17 + scale)
    const share = [0.25, 0.45, 0.3][s]!
    return {
      title: size,
      type: "bar" as const,
      data: PIZZAS.map((pizza) => {
        const variation = 0.9 + next() * 0.2
        const dailyTotal = pizza === "Hawaiian" ? 200 : 120 * POPULARITY[pizza]! * variation
        return { x: pizza, y: Math.round(dailyTotal * scale * share) }
      })
    }
  })
}

export const pizzasByRange: Record<TimeRange, ReadonlyArray<SizeBar>> = {
  "24h": pizzaBars("24h"),
  "7d": pizzaBars("7d"),
  "30d": pizzaBars("30d")
}
