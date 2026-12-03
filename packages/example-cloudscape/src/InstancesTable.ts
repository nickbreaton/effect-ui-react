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
import { Instance, type InstanceState } from "./data"

const PAGE_SIZE = 10

const SortField = Schema.Literals(["name", "type", "region", "state", "cpu"])
type SortField = typeof SortField.Type

const InstancesTableMessage = UiSchema.TaggedEnum({
  ChangedFilter: { text: Schema.String },
  ChangedPage: { page: Schema.Number },
  ChangedSorting: { field: SortField, descending: Schema.Boolean },
  ChangedSelection: { ids: Schema.Array(Schema.String) },
  ClickedStart: {},
  ClickedStop: {},
  ClickedLaunch: {}
})

export const InstancesTableEvents = UiSchema.TaggedEnum({
  StartRequested: { ids: Schema.Array(Schema.String) },
  StopRequested: { ids: Schema.Array(Schema.String) },
  LaunchRequested: {}
})

interface Detail<A> {
  readonly detail: A
}

const STATUS: Record<InstanceState, "success" | "stopped" | "pending"> = {
  running: "success",
  stopped: "stopped",
  pending: "pending"
}

// `Table` is generic over its rows; pin it to instances for `h.el`.
const InstanceTable = Table<Instance>

/**
 * Cloudscape's `Table` with filtering, sorting, paging and selection kept in
 * this component's Model. Starting and stopping are reported to the parent,
 * which owns the instances.
 */
export const InstancesTable = React.component({
  name: "InstancesTable",
  props: Schema.Struct({ instances: Schema.Array(Instance) }),
  model: Schema.Struct({
    filter: Schema.String,
    page: Schema.Number,
    sortField: SortField,
    descending: Schema.Boolean,
    selectedIds: Schema.Array(Schema.String)
  }),
  message: InstancesTableMessage,
  events: InstancesTableEvents
}).make({
  init: () => ({ filter: "", page: 1, sortField: "name" as const, descending: false, selectedIds: [] }),
  update: {
    ChangedFilter: ($, { text }) => ({ ...$.model, filter: text, page: 1 }),
    ChangedPage: ($, { page }) => ({ ...$.model, page }),
    ChangedSorting: ($, { field, descending }) => ({ ...$.model, sortField: field, descending }),
    ChangedSelection: ($, { ids }) => ({ ...$.model, selectedIds: ids }),
    ClickedStart: ($) =>
      $.set({ ...$.model, selectedIds: [] }).emit(InstancesTableEvents.StartRequested({ ids: $.model.selectedIds })),
    ClickedStop: ($) =>
      $.set({ ...$.model, selectedIds: [] }).emit(InstancesTableEvents.StopRequested({ ids: $.model.selectedIds })),
    ClickedLaunch: ($) => $.emit(InstancesTableEvents.LaunchRequested())
  },
  view: (h, model) => {
    const needle = model.filter.trim().toLowerCase()
    const matching = h.props.instances.filter((instance) =>
      needle === "" ||
      [instance.id, instance.name, instance.type, instance.region, instance.state].some((value) =>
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
    const selected = h.props.instances.filter((instance) => model.selectedIds.includes(instance.id))

    return h.el(InstanceTable).props({
      variant: "container",
      items,
      trackBy: "id",
      selectionType: "multi",
      selectedItems: selected,
      onSelectionChange: h.event((event: Detail<{ readonly selectedItems: ReadonlyArray<Instance> }>) =>
        InstancesTableMessage.ChangedSelection({ ids: event.detail.selectedItems.map((instance) => instance.id) })
      ),
      ariaLabels: {
        selectionGroupLabel: "Instance selection",
        allItemsSelectionLabel: () => "Select all instances",
        itemSelectionLabel: (_: unknown, item: Instance) => `Select ${item.name}`
      },
      sortingColumn: { sortingField: model.sortField },
      sortingDescending: model.descending,
      onSortingChange: h.event((event: Detail<{
        readonly sortingColumn: { readonly sortingField?: string }
        readonly isDescending?: boolean
      }>) =>
        InstancesTableMessage.ChangedSorting({
          field: (event.detail.sortingColumn.sortingField ?? "name") as SortField,
          descending: event.detail.isDescending ?? false
        })
      ),
      columnDefinitions: [
        { id: "name", header: "Name", sortingField: "name", cell: (item: Instance) => item.name, isRowHeader: true },
        { id: "id", header: "Instance ID", cell: (item: Instance) => item.id },
        { id: "type", header: "Type", sortingField: "type", cell: (item: Instance) => item.type },
        { id: "region", header: "Region", sortingField: "region", cell: (item: Instance) => item.region },
        { id: "state", header: "State", sortingField: "state", cell: h.render((item: Instance) =>
          h.el(StatusIndicator).props({ type: STATUS[item.state] }).children(item.state)
        ) },
        { id: "cpu", header: "CPU", sortingField: "cpu", minWidth: 160, cell: h.render((item: Instance) =>
          h.el(ProgressBar).props({
            value: item.state === "running" ? item.cpu : 0,
            additionalInfo: item.state === "running" ? undefined : "Not running"
          })
        ) }
      ],
      header: h.render(
        h.el(Header)
          .props({
            counter: selected.length > 0
              ? `(${selected.length}/${h.props.instances.length})`
              : `(${h.props.instances.length})`,
            actions: h.render(
              h.el(SpaceBetween).props({ direction: "horizontal", size: "xs" }).children(
                h.el(Button)
                  .props({
                    disabled: !selected.some((instance) => instance.state !== "running"),
                    onClick: h.event(() => InstancesTableMessage.ClickedStart())
                  })
                  .children("Start"),
                h.el(Button)
                  .props({
                    disabled: !selected.some((instance) => instance.state === "running"),
                    onClick: h.event(() => InstancesTableMessage.ClickedStop())
                  })
                  .children("Stop"),
                h.el(Button)
                  .props({ variant: "primary", onClick: h.event(() => InstancesTableMessage.ClickedLaunch()) })
                  .children("Launch instance")
              )
            )
          })
          .children("Instances")
      ),
      filter: h.render(
        h.el(TextFilter).props({
          filteringText: model.filter,
          filteringPlaceholder: "Find instances",
          countText: `${matching.length} matches`,
          onChange: h.event((event: Detail<{ readonly filteringText: string }>) =>
            InstancesTableMessage.ChangedFilter({ text: event.detail.filteringText })
          )
        })
      ),
      pagination: h.render(
        h.el(Pagination).props({
          currentPageIndex: page,
          pagesCount,
          onChange: h.event((event: Detail<{ readonly currentPageIndex: number }>) =>
            InstancesTableMessage.ChangedPage({ page: event.detail.currentPageIndex })
          )
        })
      ),
      empty: h.render(
        h.el(Box).props({ textAlign: "center", color: "inherit" }).children(
          h.b("No instances"),
          h.el(Box).props({ variant: "p", color: "inherit" }).children("Nothing matches this filter.")
        )
      )
    })
  }
})
