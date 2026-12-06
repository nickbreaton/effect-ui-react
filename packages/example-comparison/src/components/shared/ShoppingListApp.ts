import { Component } from "effect/ui"
import { initialShoppingListModel, ShoppingListMessage, ShoppingListModel } from "../../shopping-list"
import { AddItem, ClearCompletedItems, ToggleItem, WatchShoppingList } from "../../shopping-list-store"

export const ShoppingListAppLogic = Component.define({
  name: "ShoppingListApp",
  model: ShoppingListModel,
  message: ShoppingListMessage,
  queries: {
    items: { query: WatchShoppingList, args: () => ({}) }
  }
}).logic({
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
  }
})
