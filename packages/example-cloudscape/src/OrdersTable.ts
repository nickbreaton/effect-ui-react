import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { React } from "effect-ui-react"
import Box from "@cloudscape-design/components/box"
import Button from "@cloudscape-design/components/button"
import Header from "@cloudscape-design/components/header"
import Pagination from "@cloudscape-design/components/pagination"
import ProgressBar from "@cloudscape-design/components/progress-bar"
import SpaceBetween from "@cloudscape-design/components/space-between"
import StatusIndicator from "@cloudscape-design/components/status-indicator"
import Table from "@cloudscape-design/components/table"
import TextFilter from "@cloudscape-design/components/text-filter"
import { formatPrice, Order, type OrderStatus } from "./data"

const PAGE_SIZE = 10

const SortField = Schema.Literals(["id", "customer", "pizza", "location", "status", "progress", "total"])
type SortField = typeof SortField.Type

const OrdersTableMessage = UiSchema.TaggedEnum({
  ChangedFilter: { text: Schema.String },
  ChangedPage: { page: Schema.Number },
  ChangedSorting: { field: SortField, descending: Schema.Boolean },
  ChangedSelection: { ids: Schema.Array(Schema.String) },
  ClickedBake: {},
  ClickedDeliver: {},
  ClickedNewOrder: {}
})

export const OrdersTableEvents = UiSchema.TaggedEnum({
  BakeRequested: { ids: Schema.Array(Schema.String) },
  DeliverRequested: { ids: Schema.Array(Schema.String) },
  NewOrderRequested: {}
})

interface Detail<A> {
  readonly detail: A
}

const STATUS: Record<OrderStatus, "pending" | "in-progress" | "success"> = {
  received: "pending",
  baking: "in-progress",
  delivered: "success"
}

// `Table` is generic over its rows; pin it to orders for `h.el`.
const OrderTable = Table<Order>

/**
 * Cloudscape's `Table` with filtering, sorting, paging and selection kept in
 * this component's Model. Baking and delivering are reported to the parent,
 * which owns the orders.
 */
export const OrdersTable = React.component({
  name: "OrdersTable",
  props: Schema.Struct({ orders: Schema.Array(Order) }),
  model: Schema.Struct({
    filter: Schema.String,
    page: Schema.Number,
    sortField: SortField,
    descending: Schema.Boolean,
    selectedIds: Schema.Array(Schema.String)
  }),
  message: OrdersTableMessage,
  events: OrdersTableEvents
}).make({
  init: () => ({ filter: "", page: 1, sortField: "id" as const, descending: false, selectedIds: [] }),
  update: {
    ChangedFilter: ($, { text }) => ({ ...$.model, filter: text, page: 1 }),
    ChangedPage: ($, { page }) => ({ ...$.model, page }),
    ChangedSorting: ($, { field, descending }) => ({ ...$.model, sortField: field, descending }),
    ChangedSelection: ($, { ids }) => ({ ...$.model, selectedIds: ids }),
    ClickedBake: ($) =>
      $.set({ ...$.model, selectedIds: [] }).emit(OrdersTableEvents.BakeRequested({ ids: $.model.selectedIds })),
    ClickedDeliver: ($) =>
      $.set({ ...$.model, selectedIds: [] }).emit(OrdersTableEvents.DeliverRequested({ ids: $.model.selectedIds })),
    ClickedNewOrder: ($) => $.emit(OrdersTableEvents.NewOrderRequested())
  },
  view: (h, model) => {
    const needle = model.filter.trim().toLowerCase()
    const matching = h.props.orders.filter((order) =>
      needle === "" ||
      [order.id, order.customer, order.pizza, order.location, order.status].some((value) =>
        value.toLowerCase().includes(needle)
      )
    )
    const sorted = [...matching].sort((a, b) => {
      const left = a[model.sortField]
      const right = b[model.sortField]
      const order = typeof left === "number" && typeof right === "number"
        ? left - right
        : String(left).localeCompare(String(right))
      return model.descending ? -order : order
    })
    const pagesCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE))
    const page = Math.min(model.page, pagesCount)
    const items = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
    const selected = h.props.orders.filter((order) => model.selectedIds.includes(order.id))

    return h.el(OrderTable).props({
      variant: "container",
      items,
      trackBy: "id",
      // Let cells wrap so the seven columns fit a laptop-width layout. Otherwise the
      // table is a scrollbar's width too wide, and Cloudscape's sticky horizontal
      // scrollbar shows up from inside a ResizeObserver callback, which makes the
      // browser report "ResizeObserver loop completed with undelivered notifications".
      wrapLines: true,
      selectionType: "multi",
      selectedItems: selected,
      onSelectionChange: h.event((event: Detail<{ readonly selectedItems: ReadonlyArray<Order> }>) =>
        OrdersTableMessage.ChangedSelection({ ids: event.detail.selectedItems.map((order) => order.id) })
      ),
      ariaLabels: {
        selectionGroupLabel: "Order selection",
        allItemsSelectionLabel: () => "Select all orders",
        itemSelectionLabel: (_: unknown, item: Order) => `Select order ${item.id}`
      },
      sortingColumn: { sortingField: model.sortField },
      sortingDescending: model.descending,
      onSortingChange: h.event((event: Detail<{
        readonly sortingColumn: { readonly sortingField?: string }
        readonly isDescending?: boolean
      }>) =>
        OrdersTableMessage.ChangedSorting({
          field: (event.detail.sortingColumn.sortingField ?? "id") as SortField,
          descending: event.detail.isDescending ?? false
        })
      ),
      columnDefinitions: [
        { id: "id", header: "Order", sortingField: "id", cell: (item: Order) => item.id, isRowHeader: true },
        { id: "customer", header: "Customer", sortingField: "customer", cell: (item: Order) => item.customer },
        { id: "pizza", header: "Pizza", sortingField: "pizza", cell: (item: Order) => `${item.pizza} (${item.size})` },
        { id: "location", header: "Location", sortingField: "location", cell: (item: Order) => item.location },
        { id: "status", header: "Status", sortingField: "status", cell: h.render((item: Order) =>
          h.el(StatusIndicator).props({ type: STATUS[item.status] }).children(item.status)
        ) },
        { id: "progress", header: "Progress", sortingField: "progress", minWidth: 160, cell: h.render((item: Order) =>
          h.el(ProgressBar).props({
            value: item.progress,
            additionalInfo: item.status === "received" ? "Waiting for the oven" : undefined
          })
        ) },
        { id: "total", header: "Total", sortingField: "total", cell: (item: Order) => formatPrice(item.total) }
      ],
      header: h.render(
        h.el(Header)
          .props({
            counter: selected.length > 0
              ? `(${selected.length}/${h.props.orders.length})`
              : `(${h.props.orders.length})`,
            actions: h.render(
              h.el(SpaceBetween).props({ direction: "horizontal", size: "xs" }).children(
                h.el(Button)
                  .props({
                    disabled: !selected.some((order) => order.status === "received"),
                    onClick: h.event(() => OrdersTableMessage.ClickedBake())
                  })
                  .children("Start baking"),
                h.el(Button)
                  .props({
                    disabled: !selected.some((order) => order.status === "baking"),
                    onClick: h.event(() => OrdersTableMessage.ClickedDeliver())
                  })
                  .children("Mark delivered"),
                h.el(Button)
                  .props({ variant: "primary", onClick: h.event(() => OrdersTableMessage.ClickedNewOrder()) })
                  .children("New order")
              )
            )
          })
          .children("Orders")
      ),
      filter: h.render(
        h.el(TextFilter).props({
          filteringText: model.filter,
          filteringPlaceholder: "Find orders",
          countText: `${matching.length} matches`,
          onChange: h.event((event: Detail<{ readonly filteringText: string }>) =>
            OrdersTableMessage.ChangedFilter({ text: event.detail.filteringText })
          )
        })
      ),
      pagination: h.render(
        h.el(Pagination).props({
          currentPageIndex: page,
          pagesCount,
          onChange: h.event((event: Detail<{ readonly currentPageIndex: number }>) =>
            OrdersTableMessage.ChangedPage({ page: event.detail.currentPageIndex })
          )
        })
      ),
      empty: h.render(
        h.el(Box).props({ textAlign: "center", color: "inherit" }).children(
          h.b("No orders"),
          h.el(Box).props({ variant: "p", color: "inherit" }).children("Nothing matches this filter.")
        )
      )
    })
  }
})
