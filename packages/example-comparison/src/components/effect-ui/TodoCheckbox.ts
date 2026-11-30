import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Checkbox } from "@effect/ui-kit"
import { Schema } from "effect"

const Message = UiSchema.TaggedEnum({
  Toggled: { checked: Schema.Boolean }
})

const Events = UiSchema.TaggedEnum({
  Toggled: { checked: Schema.Boolean }
})

export const TodoCheckbox = Html.component({
  name: "DomTodoCheckbox",
  props: Schema.Struct({
    checked: Schema.Boolean,
    label: Schema.String
  }),
  model: Schema.Struct({}),
  message: Message,
  events: Events
}).make({
  init: () => ({}),
  update: {
    Toggled: ($, { checked }) => $.emit(Events.Toggled({ checked }))
  },
  view: (h) =>
    Checkbox(h, {
      props: { checked: h.props.checked },
      onEmit: { Toggled: ({ checked }) => Message.Toggled({ checked }) },
      view: (checkbox) =>
        h.label.class("inline-flex cursor-pointer items-baseline whitespace-pre select-none").children(
          "- ",
          checkbox.root(
            h.button.class("inline-flex cursor-pointer items-baseline bg-transparent p-0 font-mono text-inherit outline-none")
          ).children(
            "[",
            checkbox.indicator(
              h.span.class("inline-block w-[1ch] text-center")
            ).children(checkbox.checked ? "x" : " "),
            "]"
          ),
          ` ${h.props.label}`
        )
    })
})
