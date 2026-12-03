import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Action, ActionPanel, Icon, List } from "@raycast/api"
import { React } from "effect-ui-react"

const Todo = Schema.Struct({ id: Schema.Number, title: Schema.String, done: Schema.Boolean })

const Msg = UiSchema.TaggedEnum({
  Toggle: { id: Schema.Number },
  Add: {},
  Search: { text: Schema.String }
})

export const Todos = React.component({
  name: "Todos",
  model: Schema.Struct({ search: Schema.String, todos: Schema.Array(Todo) }),
  message: Msg
}).make({
  init: () => ({
    search: "",
    todos: [
      { id: 0, title: "Render Raycast with Effect UI", done: true },
      { id: 1, title: "Toggle me with Enter", done: false }
    ]
  }),
  update: {
    Toggle: ($, { id }) => ({
      ...$.model,
      todos: $.model.todos.map((todo) => (todo.id === id ? { ...todo, done: !todo.done } : todo))
    }),
    Add: ($) => ({
      search: "",
      todos: [...$.model.todos, { id: $.model.todos.length, title: $.model.search, done: false }]
    }),
    Search: ($, { text }) => ({ ...$.model, search: text })
  },
  view: (h, { search, todos }) =>
    h.el(List)
      .props({
        searchText: search,
        onSearchTextChange: h.event((text: string) => Msg.Search({ text })),
        searchBarPlaceholder: "Filter or type a new todo"
      })
      .children(
        ...todos
          .filter((todo) => todo.title.toLowerCase().includes(search.toLowerCase()))
          .map((todo) =>
            h.el(List.Item)
              .key(String(todo.id))
              .props({
                title: todo.title,
                icon: todo.done ? Icon.CheckCircle : Icon.Circle,
                actions: h.render(
                  h.el(ActionPanel).children(
                    h.el(Action).props({
                      title: todo.done ? "Mark Undone" : "Mark Done",
                      onAction: h.event(() => Msg.Toggle({ id: todo.id }))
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
                  h.el(Action).props({ title: "Add Todo", onAction: h.event(() => Msg.Add()) })
                )
              )
            })
        ])
      )
})
