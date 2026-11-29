import { AsyncResult } from "effect/reactivity"
import { React } from "effect-ui-react"
import { initialTodoModel, TodoMessage, TodoModel } from "../../todo"
import { AddTodo, ClearCompletedTodos, ToggleTodo, WatchTodos } from "../../todo-store"
import { TodoCheckbox } from "./TodoCheckbox"
import { TodoField } from "./TodoField"
import { TuiButton } from "./TuiButton"

export const ReactTodoApp = React.component({
  name: "ReactTodoApp",
  model: TodoModel,
  message: TodoMessage,
  queries: {
    items: { query: WatchTodos, args: () => ({}) }
  }
}).make({
  init: initialTodoModel,
  update: {
    DraftChanged: ($, { value }) => $.evolve({ draft: () => value, error: () => undefined }),
    Added: ($) => {
      const text = $.model.draft.trim()
      if (text.length === 0) return $.evolve({ error: () => "Enter a todo" })
      return $.evolve({
        draft: () => "",
        error: () => undefined
      }).run(AddTodo.make({ text }))
    },
    Toggled: ($, { id, checked }) => $.run(ToggleTodo.make({ id, checked })),
    ClearedCompleted: ($) => $.run(ClearCompletedTodos.make({}))
  },
  view: (h, model) => {
    const items = AsyncResult.getOrElse(h.queries.items, () => [])
    const hasCompleted = items.some((item) => item.completed)
    return h.div({
      className: "space-y-4",
      children: [
        h.form({
          onSubmit: h.dispatch((event) => {
            event.preventDefault()
            return TodoMessage.Added()
          }),
          children: TodoField(h, {
            props: {
              label: "Add todo:",
              value: model.draft,
              placeholder: "...",
              error: model.error
            },
            onEmit: {
              Changed: ({ value }) => TodoMessage.DraftChanged({ value })
            }
          })
        }),
        h.ul({
          className: "m-0 list-none space-y-1 p-0",
          children: items.map((item) =>
            h.li({
              key: String(item.id),
              children: TodoCheckbox(h, {
                key: String(item.id),
                props: {
                  checked: item.completed,
                  label: item.text
                },
                onEmit: {
                  Toggled: ({ checked }) => TodoMessage.Toggled({ id: item.id, checked })
                }
              })
            })
          )
        }),
        h.div({
          className: "pt-4",
          children: TuiButton(h, {
            props: {
              label: "[Clear Completed]",
              disabled: !hasCompleted
            },
            onEmit: {
              Pressed: () => TodoMessage.ClearedCompleted()
            }
          })
        })
      ]
    })
  }
})
