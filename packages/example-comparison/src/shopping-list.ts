import { UiSchema } from "effect/ui"
import { Schema } from "effect"

export const ShoppingItem = Schema.Struct({
  id: Schema.Number,
  text: Schema.String,
  completed: Schema.Boolean
})
export type ShoppingItem = typeof ShoppingItem.Type

export const ShoppingListModel = Schema.Struct({
  draft: Schema.String,
  error: Schema.optional(Schema.String)
})
export type ShoppingListModel = typeof ShoppingListModel.Type

export const ShoppingListMessage = UiSchema.TaggedEnum({
  DraftChanged: { value: Schema.String },
  Added: {},
  Toggled: { id: Schema.Number, checked: Schema.Boolean },
  ClearedCompleted: {}
})

export const seedShoppingItems = (): ReadonlyArray<ShoppingItem> => [
  { id: 1, text: "Sauce", completed: false },
  { id: 2, text: "Cheese", completed: false },
  { id: 3, text: "Dough", completed: false },
  { id: 4, text: "Pineapple", completed: false }
]

export const initialShoppingListModel = (): ShoppingListModel => ({
  draft: "",
  error: undefined
})
