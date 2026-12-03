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
  cpuByRange,
  Instance,
  requestsByRange,
  TimeRange,
  type InstanceState
} from "./data"

const ChartsMessage = UiSchema.TaggedEnum({
  SelectedRange: { range: TimeRange }
})

interface Detail<A> {
  readonly detail: A
}

interface StateSegment {
  readonly title: InstanceState
  readonly value: number
}

const STATE_COLORS: Record<InstanceState, string> = {
  running: "#037f0c",
  pending: "#0972d3",
  stopped: "#8d99a8"
}

// Cloudscape's charts are generic over their data; `h.el` needs them pinned
// to one data type, which instantiation expressions do without a wrapper.
const RegionLineChart = LineChart<Date>
const ServiceBarChart = BarChart<string>
const StatePieChart = PieChart<StateSegment & { readonly color: string }>

const formatTick = (range: TimeRange) => (date: Date) =>
  range === "24h"
    ? date.toLocaleTimeString("en-US", { hour: "numeric", timeZone: "UTC" })
    : date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })

const formatCount = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : `${n}`)

/**
 * Three charts over the fleet. The time range lives in the Model; hover
 * highlighting and detail popovers are Cloudscape's own.
 */
export const Charts = React.component({
  name: "Charts",
  props: Schema.Struct({ instances: Schema.Array(Instance) }),
  model: Schema.Struct({ range: TimeRange }),
  message: ChartsMessage
}).make({
  init: () => ({ range: "24h" as const }),
  update: {
    SelectedRange: (_, { range }) => ({ range })
  },
  view: (h, { range }) => {
    const instances = h.props.instances
    const cpu = cpuByRange[range]
    const segments: ReadonlyArray<StateSegment> = (["running", "pending", "stopped"] as const).map((title) => ({
      title,
      value: instances.filter((instance) => instance.state === title).length
    }))
    const pieData = segments.map((segment) => ({ ...segment, color: STATE_COLORS[segment.title] }))
    const first = cpu[0]!.data[0]!.x
    const last = cpu[0]!.data[cpu[0]!.data.length - 1]!.x

    return h.el(Container)
      .props({
        header: h.render(
          h.el(Header)
            .props({
              variant: "h2",
              description: "CPU, traffic and instance states across the fleet",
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
            .children("Fleet metrics")
        )
      })
      .children(
        h.el(ColumnLayout).props({ columns: 3, variant: "text-grid" }).children(
          h.div(
            h.el(Box).props({ variant: "awsui-key-label", padding: { bottom: "s" } }).children("CPU utilization by region"),
            h.el(RegionLineChart).props({
              series: cpu,
              xScaleType: "time",
              xDomain: [first, last],
              yDomain: [0, 100],
              xTickFormatter: formatTick(range),
              yTickFormatter: (y: number) => `${y}%`,
              height: 240,
              hideFilter: true,
              ariaLabel: "CPU utilization by region",
              empty: h.render(h.el(Box).props({ textAlign: "center" }).children("No data"))
            })
          ),
          h.div(
            h.el(Box).props({ variant: "awsui-key-label", padding: { bottom: "s" } }).children("Requests by service"),
            h.el(ServiceBarChart).props({
              series: requestsByRange[range],
              xScaleType: "categorical",
              stackedBars: true,
              yTickFormatter: formatCount,
              height: 240,
              hideFilter: true,
              ariaLabel: "Requests by service and status",
              empty: h.render(h.el(Box).props({ textAlign: "center" }).children("No data"))
            })
          ),
          h.div(
            h.el(Box).props({ variant: "awsui-key-label", padding: { bottom: "s" } }).children("Instance states"),
            h.el(StatePieChart).props({
              data: pieData,
              variant: "donut",
              size: "medium",
              innerMetricValue: String(instances.length),
              innerMetricDescription: "instances",
              hideFilter: true,
              ariaLabel: "Instance states",
              segmentDescription: (segment: StateSegment, total: number) =>
                `${segment.value} instances, ${Math.round((segment.value / total) * 100)}%`,
              empty: h.render(h.el(Box).props({ textAlign: "center" }).children("No instances"))
            })
          )
        )
      )
  }
})
