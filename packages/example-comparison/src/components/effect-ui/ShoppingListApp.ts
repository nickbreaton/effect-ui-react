import { Html } from "effect/ui/html"
import { AsyncResult } from "effect/reactivity"
import { initialShoppingListModel, ShoppingListMessage, ShoppingListModel } from "../../shopping-list"
import { AddItem, ClearCompletedItems, ToggleItem, WatchShoppingList } from "../../shopping-list-store"
import { ItemCheckbox } from "./ItemCheckbox"
import { ItemField } from "./ItemField"
import { TuiButton } from "./TuiButton"

export const DomShoppingListApp = Html.component({
  name: "DomShoppingListApp",
  model: ShoppingListModel,
  message: ShoppingListMessage,
  queries: {
    items: { query: WatchShoppingList, args: () => ({}) }
  }
}).make({
  init: initialShoppingListModel,
  update: {
    DraftChanged: ($, { value }) => $.evolve({ draft: () => value, error: () => undefined }),
    Added: ($) => {
      const text = $.model.draft.trim()
      if (text.length === 0) return $.evolve({ error: () => "Enter an item" })
      return $.evolve({
        draft: () => "",
        error: () => undefined
      }).run(AddItem.make({ text }))
    },
    Toggled: ($, { id, checked }) => $.run(ToggleItem.make({ id, checked })),
    ClearedCompleted: ($) => $.run(ClearCompletedItems.make({}))
  },
  view: (h, model) => {
    const items = AsyncResult.getOrElse(h.queries.items, () => [])
    const hasCompleted = items.some((item) => item.completed)
    return h.div.class("space-y-4").children(
      h.form.on("submit", ShoppingListMessage.Added(), { preventDefault: "always" }).children(
        ItemField(h, {
          props: {
            label: "Add item:",
            value: model.draft,
            placeholder: "...",
            error: model.error
          },
          onEmit: {
            Changed: ({ value }) => ShoppingListMessage.DraftChanged({ value })
          }
        })
      ),
      h.ul.class("m-0 list-none space-y-1 p-0").children(
        items.map((item) =>
          h.li.key(String(item.id)).children(
            ItemCheckbox(h, {
              key: String(item.id),
              props: {
                checked: item.completed,
                label: item.text
              },
              onEmit: {
                Toggled: ({ checked }) => ShoppingListMessage.Toggled({ id: item.id, checked })
              }
            })
          )
        )
      ),
      h.div.class("pt-4").children(
        TuiButton(h, {
          props: {
            label: "[Clear Completed]",
            disabled: !hasCompleted
          },
          onEmit: {
            Pressed: () => ShoppingListMessage.ClearedCompleted()
          }
        })
      )
    )
  }
})
