import { UiSchema } from "@effect/ui"
import { Schema } from "effect"

export const TodoItem = Schema.Struct({
  id: Schema.Number,
  text: Schema.String,
  completed: Schema.Boolean
})
export type TodoItem = typeof TodoItem.Type

export const TodoModel = Schema.Struct({
  draft: Schema.String,
  error: Schema.optional(Schema.String),
  nextId: Schema.Number,
  items: Schema.Array(TodoItem)
})
export type TodoModel = typeof TodoModel.Type

export const TodoMessage = UiSchema.TaggedEnum({
  DraftChanged: { value: Schema.String },
  Added: {},
  Toggled: { id: Schema.Number, checked: Schema.Boolean },
  ClearedCompleted: {}
})

export const initialTodoModel = (): TodoModel => ({
  draft: "",
  error: undefined,
  nextId: 3,
  items: [
    { id: 1, text: "Existing todo", completed: false },
    { id: 2, text: "Another todo", completed: true }
  ]
})
