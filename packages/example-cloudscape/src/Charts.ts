import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { React } from "effect-ui-react"
import BarChart from "@cloudscape-design/components/bar-chart"
import Box from "@cloudscape-design/components/box"
import ColumnLayout from "@cloudscape-design/components/column-layout"
import Container from "@cloudscape-design/components/container"
import Header from "@cloudscape-design/components/header"
import LineChart from "@cloudscape-design/components/line-chart"
import PieChart from "@cloudscape-design/components/pie-chart"
import SegmentedControl from "@cloudscape-design/components/segmented-control"
import {
  Order,
  ordersByRange,
  pizzasByRange,
  TimeRange,
  type OrderStatus
} from "./data"

const ChartsMessage = UiSchema.TaggedEnum({
  SelectedRange: { range: TimeRange }
})

interface Detail<A> {
  readonly detail: A
}

interface StatusSegment {
  readonly title: OrderStatus
  readonly value: number
}

const STATUS_COLORS: Record<OrderStatus, string> = {
  received: "#0972d3",
  baking: "#e07941",
  delivered: "#037f0c"
}

// Cloudscape's charts are generic over their data; `h.el` needs them pinned
// to one data type, which instantiation expressions do without a wrapper.
const LocationLineChart = LineChart<Date>
const PizzaBarChart = BarChart<string>
const StatusPieChart = PieChart<StatusSegment & { readonly color: string }>

const formatTick = (range: TimeRange) => (date: Date) =>
  range === "24h"
    ? date.toLocaleTimeString("en-US", { hour: "numeric", timeZone: "UTC" })
    : date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })

const formatCount = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : `${n}`)

/**
 * Three charts over the pizzeria's orders. The time range lives in the Model; hover
 * highlighting and detail popovers are Cloudscape's own.
 */
export const Charts = React.component({
  name: "Charts",
  props: Schema.Struct({ orders: Schema.Array(Order) }),
  model: Schema.Struct({ range: TimeRange }),
  message: ChartsMessage
}).make({
  init: () => ({ range: "24h" as const }),
  update: {
    SelectedRange: (_, { range }) => ({ range })
  },
  view: (h, { range }) => {
    const orders = h.props.orders
    const series = ordersByRange[range]
    const segments: ReadonlyArray<StatusSegment> = (["received", "baking", "delivered"] as const).map((title) => ({
      title,
      value: orders.filter((order) => order.status === title).length
    }))
    const pieData = segments.map((segment) => ({ ...segment, color: STATUS_COLORS[segment.title] }))
    const first = series[0]!.data[0]!.x
    const last = series[0]!.data[series[0]!.data.length - 1]!.x

    return h.el(Container)
      .props({
        header: h.render(
          h.el(Header)
            .props({
              variant: "h2",
              description: "Orders, best sellers and kitchen status across all locations",
              actions: h.render(
                h.el(SegmentedControl).props({
                  label: "Time range",
                  selectedId: range,
                  options: [
                    { id: "24h", text: "24 hours" },
                    { id: "7d", text: "7 days" },
                    { id: "30d", text: "30 days" }
                  ],
                  onChange: h.event((event: Detail<{ readonly selectedId: string }>) =>
                    ChartsMessage.SelectedRange({ range: event.detail.selectedId as TimeRange })
                  )
                })
              )
            })
            .children("Sales")
        )
      })
      .children(
        h.el(ColumnLayout).props({ columns: 3, variant: "text-grid" }).children(
          h.div(
            h.el(Box).props({ variant: "awsui-key-label", padding: { bottom: "s" } }).children("Orders by location"),
            h.el(LocationLineChart).props({
              series,
              xScaleType: "time",
              xDomain: [first, last],
              xTickFormatter: formatTick(range),
              height: 240,
              hideFilter: true,
              ariaLabel: "Orders over time by location",
              empty: h.render(h.el(Box).props({ textAlign: "center" }).children("No data"))
            })
          ),
          h.div(
            h.el(Box).props({ variant: "awsui-key-label", padding: { bottom: "s" } }).children("Pizzas sold"),
            h.el(PizzaBarChart).props({
              series: pizzasByRange[range],
              xScaleType: "categorical",
              stackedBars: true,
              yTickFormatter: formatCount,
              height: 240,
              hideFilter: true,
              ariaLabel: "Pizzas sold by type and size",
              empty: h.render(h.el(Box).props({ textAlign: "center" }).children("No data"))
            })
          ),
          h.div(
            h.el(Box).props({ variant: "awsui-key-label", padding: { bottom: "s" } }).children("Order status"),
            h.el(StatusPieChart).props({
              data: pieData,
              variant: "donut",
              size: "medium",
              innerMetricValue: String(orders.length),
              innerMetricDescription: "orders",
              hideFilter: true,
              ariaLabel: "Order status",
              segmentDescription: (segment: StatusSegment, total: number) =>
                `${segment.value} orders, ${Math.round((segment.value / total) * 100)}%`,
              empty: h.render(h.el(Box).props({ textAlign: "center" }).children("No orders"))
            })
          )
        )
      )
  }
})
