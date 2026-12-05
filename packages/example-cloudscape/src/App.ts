import { Schema, Stream } from "effect"
import { Subscription, UiSchema } from "effect/ui"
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
import Link from "@cloudscape-design/components/link"
import SideNavigation from "@cloudscape-design/components/side-navigation"
import SpaceBetween from "@cloudscape-design/components/space-between"
import { Charts } from "./Charts"
import { formatPrice, initialOrders, LOCATIONS, Order, PIZZAS, priceOf, SIZES } from "./data"
import { NewOrderModal } from "./NewOrderModal"
import { OrdersTable } from "./OrdersTable"

const Flash = Schema.Struct({
  id: Schema.String,
  type: Schema.Literals(["success", "info"]),
  content: Schema.String
})

const OrderDetails = Schema.Struct({
  customer: Schema.String,
  pizza: Schema.String,
  size: Schema.String,
  location: Schema.String
})

const receivedOrder = (id: string, details: typeof OrderDetails.Type): Order => ({
  ...details, id, status: "received", progress: 0, total: priceOf(details.pizza, details.size)
})

const AppMessage = UiSchema.TaggedEnum({
  FollowedLink: { href: Schema.String },
  RequestedBake: { ids: Schema.Array(Schema.String) },
  RequestedDeliver: { ids: Schema.Array(Schema.String) },
  OpenedNewOrder: {},
  ClosedNewOrder: {},
  RecordedOrder: OrderDetails.fields,
  ReceivedOrder: OrderDetails.fields,
  DismissedFlash: { id: Schema.String }
})

interface Detail<A> {
  readonly detail: A
}

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`

// A stateless view function: the summary numbers above the charts.
const Totals = <Msg>(h: React.H<Msg>, orders: ReadonlyArray<Order>) => {
  const baking = orders.filter((order) => order.status === "baking")
  const revenue = orders.reduce((sum, order) => sum + order.total, 0)
  const stat = (label: string, value: string) =>
    h.el(Box).children(
      h.el(Box).props({ variant: "awsui-key-label" }).children(label),
      h.el(Box).props({ fontSize: "display-l", fontWeight: "bold" }).children(value)
    )
  return h.el(Container).children(
    h.el(ColumnLayout).props({ columns: 4, variant: "text-grid" }).children(
      stat("Orders", String(orders.length)),
      stat("In the oven", String(baking.length)),
      stat("Revenue", formatPrice(revenue)),
      stat("Average order", formatPrice(revenue / Math.max(1, orders.length)))
    )
  )
}

export const App = React.component({
  name: "KitchenConsole",
  model: Schema.Struct({
    href: Schema.String,
    orders: Schema.Array(Order),
    ordering: Schema.Boolean,
    flashes: Schema.Array(Flash),
    nextId: Schema.Number
  }),
  message: AppMessage
}).make({
  init: () => ({ href: "#/dashboard", orders: initialOrders, ordering: false, flashes: [], nextId: 1 }),
  subscriptions: () => [
    Subscription.make("incoming-orders", Stream.tick("5 seconds").pipe(
      Stream.drop(1),
      Stream.zipWithIndex,
      Stream.map(([, index]) => AppMessage.ReceivedOrder({
        customer: `Online customer ${index + 1}`,
        pizza: PIZZAS[index % PIZZAS.length]!,
        size: SIZES[index % SIZES.length]!,
        location: LOCATIONS[index % LOCATIONS.length]!
      }))
    ))
  ],
  update: {
    ReceivedOrder: ($, details) => ({
      ...$.model,
      orders: [receivedOrder(`#${1001 + $.model.orders.length}`, details), ...$.model.orders]
    }),
    FollowedLink: ($, { href }) => ({ ...$.model, href }),
    RequestedBake: ($, { ids }) => {
      const baking = $.model.orders.filter((order) => ids.includes(order.id) && order.status === "received")
      return {
        ...$.model,
        orders: $.model.orders.map((order) =>
          baking.includes(order) ? { ...order, status: "baking" as const, progress: 10 } : order
        ),
        flashes: [
          { id: String($.model.nextId), type: "info" as const, content: `Baking ${plural(baking.length, "order")}.` },
          ...$.model.flashes
        ],
        nextId: $.model.nextId + 1
      }
    },
    RequestedDeliver: ($, { ids }) => {
      const delivering = $.model.orders.filter((order) => ids.includes(order.id) && order.status === "baking")
      return {
        ...$.model,
        orders: $.model.orders.map((order) =>
          delivering.includes(order) ? { ...order, status: "delivered" as const, progress: 100 } : order
        ),
        flashes: [
          { id: String($.model.nextId), type: "success" as const, content: `Delivered ${plural(delivering.length, "order")}.` },
          ...$.model.flashes
        ],
        nextId: $.model.nextId + 1
      }
    },
    OpenedNewOrder: ($) => ({ ...$.model, ordering: true }),
    ClosedNewOrder: ($) => ({ ...$.model, ordering: false }),
    RecordedOrder: ($, { customer, pizza, size, location }) => {
      const id = `#${1001 + $.model.orders.length}`
      return {
        ...$.model,
        ordering: false,
        orders: [
          receivedOrder(id, { customer, pizza, size, location }),
          ...$.model.orders
        ],
        flashes: [
          { id: String($.model.nextId), type: "success" as const, content: `Order ${id} for ${customer} sent to ${location}.` },
          ...$.model.flashes
        ],
        nextId: $.model.nextId + 1
      }
    },
    DismissedFlash: ($, { id }) => ({ ...$.model, flashes: $.model.flashes.filter((flash) => flash.id !== id) })
  },
  view: (h, model) =>
    h.el(AppLayout).props({
      toolsHide: true,
      navigation: h.render(
        h.el(SideNavigation).props({
          header: { href: "#/dashboard", text: "Kitchen console" },
          activeHref: model.href,
          items: [
            { type: "link", text: "Dashboard", href: "#/dashboard" },
            { type: "link", text: "Orders", href: "#/orders" },
            { type: "link", text: "Menu", href: "#/menu" },
            { type: "divider" },
            { type: "link", text: "Settings", href: "#/settings" }
          ],
          onFollow: h.event((event: Detail<{ readonly href: string }>) => AppMessage.FollowedLink({ href: event.detail.href }))
        })
      ),
      breadcrumbs: h.render(
        h.el(BreadcrumbGroup).props({
          items: [
            { text: "Kitchen console", href: "#/dashboard" },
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
                .props({
                  variant: "h1",
                  description: h.render(h.span.children("Built with ", h.el(Link).props({ href: "https://cloudscape.design" }).children("Cloudscape"), " (", h.code.children("@cloudscape-design/components"), ")."))
                })
                .children("Dashboard")
            )
          })
          .children(
            h.el(SpaceBetween).props({ size: "l" }).children(
              Totals(h, model.orders),
              Charts(h, { key: "charts", props: { orders: model.orders } }),
              OrdersTable(h, {
                key: "table",
                props: { orders: model.orders },
                onEmit: {
                  BakeRequested: ({ ids }) => AppMessage.RequestedBake({ ids }),
                  DeliverRequested: ({ ids }) => AppMessage.RequestedDeliver({ ids }),
                  NewOrderRequested: () => AppMessage.OpenedNewOrder()
                }
              }),
              NewOrderModal(h, {
                key: "new-order",
                props: { visible: model.ordering },
                onEmit: {
                  Recorded: (event) => AppMessage.RecordedOrder(event),
                  Closed: () => AppMessage.ClosedNewOrder()
                }
              })
            )
          )
      )
    })
})
