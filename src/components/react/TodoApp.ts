import { component } from "../../package"
import { initialTodoModel, TodoMessage, TodoModel } from "../../todo"
import { TodoCheckbox } from "./TodoCheckbox"
import { TodoField } from "./TodoField"
import { TuiButton } from "./TuiButton"

export const ReactTodoApp = component({
  name: "ReactTodoApp",
  model: TodoModel,
  message: TodoMessage
}).make({
  init: initialTodoModel,
  update: {
    DraftChanged: ($, { value }) => $.evolve({ draft: () => value, error: () => undefined }),
    Added: ($) => {
      const text = $.model.draft.trim()
      if (text.length === 0) return $.evolve({ error: () => "Enter a todo" })
      const id = $.model.nextId
      return $.evolve({
        draft: () => "",
        error: () => undefined,
        nextId: (n) => n + 1,
        items: (items) => [...items, { id, text, completed: false }]
      })
    },
    Toggled: ($, { id, checked }) =>
      $.evolve({
        items: (items) =>
          items.map((item) => (item.id === id ? { ...item, completed: checked } : item))
      }),
    ClearedCompleted: ($) =>
      $.evolve({
        items: (items) => items.filter((item) => !item.completed)
      })
  },
  view: (h, model) => {
    const hasCompleted = model.items.some((item) => item.completed)
    return h.div.class("space-y-4").children(
      h.form.on("submit", TodoMessage.Added(), { preventDefault: "always" }).children(
        TodoField(h, {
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
      ),
      h.ul.class("m-0 list-none space-y-1 p-0").children(
        model.items.map((item) =>
          h.li.key(String(item.id)).children(
            TodoCheckbox(h, {
              key: String(item.id),
              props: {
                checked: item.completed,
                label: item.text
              },
              onEmit: {
                Toggled: ({ checked }) => TodoMessage.Toggled({ id: item.id, checked })
              }
            })
          )
        )
      ),
      h.div.children(
        TuiButton(h, {
          props: {
            label: "[Clear Completed]",
            disabled: !hasCompleted
          },
          onEmit: {
            Pressed: () => TodoMessage.ClearedCompleted()
          }
        })
      )
    )
  }
})
