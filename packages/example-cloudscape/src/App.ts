import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { React } from "effect-ui-react"
import "effect-ui-react/dom"
import AppLayout from "@cloudscape-design/components/app-layout"
import Box from "@cloudscape-design/components/box"
import BreadcrumbGroup from "@cloudscape-design/components/breadcrumb-group"
import ColumnLayout from "@cloudscape-design/components/column-layout"
import Container from "@cloudscape-design/components/container"
import ContentLayout from "@cloudscape-design/components/content-layout"
import Flashbar from "@cloudscape-design/components/flashbar"
import Header from "@cloudscape-design/components/header"
import SideNavigation from "@cloudscape-design/components/side-navigation"
import SpaceBetween from "@cloudscape-design/components/space-between"
import { Charts } from "./Charts"
import { initialInstances, Instance } from "./data"
import { InstancesTable } from "./InstancesTable"
import { LaunchModal } from "./LaunchModal"

const Flash = Schema.Struct({
  id: Schema.String,
  type: Schema.Literals(["success", "info"]),
  content: Schema.String
})

const AppMessage = UiSchema.TaggedEnum({
  FollowedLink: { href: Schema.String },
  RequestedStart: { ids: Schema.Array(Schema.String) },
  RequestedStop: { ids: Schema.Array(Schema.String) },
  OpenedLaunch: {},
  ClosedLaunch: {},
  Launched: { name: Schema.String, type: Schema.String, region: Schema.String },
  DismissedFlash: { id: Schema.String }
})

interface Detail<A> {
  readonly detail: A
}

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`

// A stateless view function: the summary numbers above the charts.
const Totals = <Msg>(h: React.H<Msg>, instances: ReadonlyArray<Instance>) => {
  const running = instances.filter((instance) => instance.state === "running")
  const avgCpu = running.reduce((sum, instance) => sum + instance.cpu, 0) / Math.max(1, running.length)
  const stat = (label: string, value: string) =>
    h.el(Box).children(
      h.el(Box).props({ variant: "awsui-key-label" }).children(label),
      h.el(Box).props({ fontSize: "display-l", fontWeight: "bold" }).children(value)
    )
  return h.el(Container).children(
    h.el(ColumnLayout).props({ columns: 4, variant: "text-grid" }).children(
      stat("Instances", String(instances.length)),
      stat("Running", String(running.length)),
      stat("Average CPU", `${avgCpu.toFixed(1)}%`),
      stat("Regions", String(new Set(instances.map((instance) => instance.region)).size))
    )
  )
}

export const App = React.component({
  name: "FleetConsole",
  model: Schema.Struct({
    href: Schema.String,
    instances: Schema.Array(Instance),
    launching: Schema.Boolean,
    flashes: Schema.Array(Flash),
    nextId: Schema.Number
  }),
  message: AppMessage
}).make({
  init: () => ({ href: "#/dashboard", instances: initialInstances, launching: false, flashes: [], nextId: 1 }),
  update: {
    FollowedLink: ($, { href }) => ({ ...$.model, href }),
    RequestedStart: ($, { ids }) => {
      const starting = $.model.instances.filter((instance) => ids.includes(instance.id) && instance.state !== "running")
      return {
        ...$.model,
        instances: $.model.instances.map((instance) =>
          starting.includes(instance) ? { ...instance, state: "running" as const, cpu: 12 } : instance
        ),
        flashes: [
          { id: String($.model.nextId), type: "success" as const, content: `Started ${plural(starting.length, "instance")}.` },
          ...$.model.flashes
        ],
        nextId: $.model.nextId + 1
      }
    },
    RequestedStop: ($, { ids }) => {
      const stopping = $.model.instances.filter((instance) => ids.includes(instance.id) && instance.state === "running")
      return {
        ...$.model,
        instances: $.model.instances.map((instance) =>
          stopping.includes(instance) ? { ...instance, state: "stopped" as const, cpu: 0 } : instance
        ),
        flashes: [
          { id: String($.model.nextId), type: "info" as const, content: `Stopped ${plural(stopping.length, "instance")}.` },
          ...$.model.flashes
        ],
        nextId: $.model.nextId + 1
      }
    },
    OpenedLaunch: ($) => ({ ...$.model, launching: true }),
    ClosedLaunch: ($) => ({ ...$.model, launching: false }),
    Launched: ($, { name, type, region }) => ({
      ...$.model,
      launching: false,
      instances: [
        { id: `i-new${$.model.nextId}`, name, type, region, state: "pending" as const, cpu: 0 },
        ...$.model.instances
      ],
      flashes: [
        { id: String($.model.nextId), type: "success" as const, content: `Launching ${name} in ${region}.` },
        ...$.model.flashes
      ],
      nextId: $.model.nextId + 1
    }),
    DismissedFlash: ($, { id }) => ({ ...$.model, flashes: $.model.flashes.filter((flash) => flash.id !== id) })
  },
  view: (h, model) =>
    h.el(AppLayout).props({
      toolsHide: true,
      navigation: h.render(
        h.el(SideNavigation).props({
          header: { href: "#/dashboard", text: "Fleet console" },
          activeHref: model.href,
          items: [
            { type: "link", text: "Dashboard", href: "#/dashboard" },
            { type: "link", text: "Instances", href: "#/instances" },
            { type: "divider" },
            { type: "link", text: "Settings", href: "#/settings" }
          ],
          onFollow: h.event((event: Detail<{ readonly href: string }>) => AppMessage.FollowedLink({ href: event.detail.href }))
        })
      ),
      breadcrumbs: h.render(
        h.el(BreadcrumbGroup).props({
          items: [
            { text: "Fleet console", href: "#/dashboard" },
            { text: "Dashboard", href: "#/dashboard" }
          ],
          ariaLabel: "Breadcrumbs"
        })
      ),
      notifications: h.render(
        h.el(Flashbar).props({
          items: model.flashes.map((flash) => ({
            id: flash.id,
            type: flash.type,
            content: flash.content,
            dismissible: true,
            dismissLabel: "Dismiss",
            onDismiss: h.event(() => AppMessage.DismissedFlash({ id: flash.id }))
          }))
        })
      ),
      content: h.render(
        h.el(ContentLayout)
          .props({
            header: h.render(
              h.el(Header)
                .props({ variant: "h1", description: "A Cloudscape page rendered by Effect UI components." })
                .children("Dashboard")
            )
          })
          .children(
            h.el(SpaceBetween).props({ size: "l" }).children(
              Totals(h, model.instances),
              Charts(h, { key: "charts", props: { instances: model.instances } }),
              InstancesTable(h, {
                key: "table",
                props: { instances: model.instances },
                onEmit: {
                  StartRequested: ({ ids }) => AppMessage.RequestedStart({ ids }),
                  StopRequested: ({ ids }) => AppMessage.RequestedStop({ ids }),
                  LaunchRequested: () => AppMessage.OpenedLaunch()
                }
              }),
              LaunchModal(h, {
                key: "launch",
                props: { visible: model.launching },
                onEmit: {
                  Launched: (event) => AppMessage.Launched(event),
                  Closed: () => AppMessage.ClosedLaunch()
                }
              })
            )
          )
      )
    })
})
