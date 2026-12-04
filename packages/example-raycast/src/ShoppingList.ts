import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Action, ActionPanel, Icon, List } from "@raycast/api"
import { React } from "effect-ui-react"

const Item = Schema.Struct({ id: Schema.Number, title: Schema.String, done: Schema.Boolean })

const Msg = UiSchema.TaggedEnum({
  Toggle: { id: Schema.Number },
  Add: {},
  Search: { text: Schema.String }
})

export const ShoppingList = React.component({
  name: "ShoppingList",
  model: Schema.Struct({ search: Schema.String, items: Schema.Array(Item) }),
  message: Msg
}).make({
  init: () => ({
    search: "",
    items: [
      { id: 0, title: "Sauce", done: false },
      { id: 1, title: "Cheese", done: false },
      { id: 2, title: "Dough", done: false },
      { id: 3, title: "Pineapple", done: false }
    ]
  }),
  update: {
    Toggle: ($, { id }) => ({
      ...$.model,
      items: $.model.items.map((item) => (item.id === id ? { ...item, done: !item.done } : item))
    }),
    Add: ($) => ({
      search: "",
      items: [...$.model.items, { id: $.model.items.length, title: $.model.search, done: false }]
    }),
    Search: ($, { text }) => ({ ...$.model, search: text })
  },
  view: (h, { search, items }) =>
    h.el(List)
      .props({
        searchText: search,
        onSearchTextChange: h.event((text: string) => Msg.Search({ text })),
        searchBarPlaceholder: "Filter or type a new item"
      })
      .children(
        ...items
          .filter((item) => item.title.toLowerCase().includes(search.toLowerCase()))
          .map((item) =>
            h.el(List.Item)
              .key(String(item.id))
              .props({
                title: item.title,
                icon: item.done ? Icon.CheckCircle : Icon.Circle,
                actions: h.render(
                  h.el(ActionPanel).children(
                    h.el(Action).props({
                      title: item.done ? "Uncheck" : "Check Off",
                      onAction: h.event(() => Msg.Toggle({ id: item.id }))
                    })
                  )
                )
              })
          ),
        ...(search.trim() === "" ? [] : [
          h.el(List.Item)
            .key("add")
            .props({
              title: `Add "${search}"`,
              icon: Icon.Plus,
              actions: h.render(
                h.el(ActionPanel).children(
                  h.el(Action).props({ title: "Add Item", onAction: h.event(() => Msg.Add()) })
                )
              )
            })
        ])
      )
})
