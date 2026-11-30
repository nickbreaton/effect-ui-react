import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Field, Input } from "@effect/ui-kit"
import { Schema } from "effect"

const Message = UiSchema.TaggedEnum({
  Changed: { value: Schema.String }
})

const Events = UiSchema.TaggedEnum({
  Changed: { value: Schema.String }
})

export const TodoField = Html.component({
  name: "DomTodoField",
  props: Schema.Struct({
    label: Schema.String,
    value: Schema.String,
    placeholder: Schema.String,
    error: Schema.optional(Schema.String)
  }),
  model: Schema.Struct({}),
  message: Message,
  events: Events
}).make({
  init: () => ({}),
  update: {
    Changed: ($, { value }) => $.emit(Events.Changed({ value }))
  },
  view: (h) =>
    Field(h, {
      props: {
        filled: h.props.value.length > 0,
        invalid: h.props.error !== undefined ? true : undefined
      },
      view: (field) =>
        field.root(h.div.class("space-y-1")).children(
          h.div.class("flex items-baseline gap-[1ch]").children(
            field.label(h.label.class("shrink-0")).children(h.props.label),
            Input(h, {
              element: field.control(h.input),
              props: { value: h.props.value },
              onUpdate: ({ value }) => Message.Changed({ value })
            })
              .attrs({ type: "text", placeholder: h.props.placeholder, autocomplete: "off" })
              .class("min-w-0 flex-1 border-0 bg-transparent p-0 font-mono text-sm leading-6 text-inherit placeholder:text-neutral-500 outline-none")
          ),
          field.error(
            h.p.class("m-0 text-xs text-neutral-500").children(`! ${h.props.error ?? ""}`)
          )
        )
    })
})
