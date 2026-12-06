import { Html } from "effect/ui/html"
import { AsyncResult } from "effect/reactivity"
import { ItemCheckbox } from "./ItemCheckbox"
import { ItemField } from "./ItemField"
import { TuiButton } from "./TuiButton"
import { ShoppingListAppLogic } from "../shared/ShoppingListApp"
import { ShoppingListMessage } from "../../shopping-list"

export const DomShoppingListApp = Html.component(ShoppingListAppLogic).make({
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
