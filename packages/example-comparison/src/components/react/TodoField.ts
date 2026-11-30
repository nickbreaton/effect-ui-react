import { Field } from "@base-ui/react/field"
import { Input } from "@base-ui/react/input"
import { UiSchema } from "@effect/ui"
import { Schema } from "effect"
import { React } from "effect-ui-react"

const Message = UiSchema.TaggedEnum({
  Changed: { value: Schema.String }
})

const Events = UiSchema.TaggedEnum({
  Changed: { value: Schema.String }
})

export const TodoField = React.component({
  name: "ReactTodoField",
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
    h.element(Field.Root, {
      invalid: h.props.error !== undefined,
      className: "space-y-1",
      children: [
        h.element("div", {
          className: "flex items-baseline gap-[1ch]",
          children: [
            h.element(Field.Label, {
              className: "shrink-0",
              children: h.props.label
            }),
            h.element(Input, {
              type: "text",
              value: h.props.value,
              placeholder: h.props.placeholder,
              autoComplete: "off",
              className: "min-w-0 flex-1 border-0 bg-transparent p-0 font-mono text-sm leading-6 text-inherit placeholder:text-neutral-500 outline-none",
              onValueChange: h.event((value) => Message.Changed({ value }))
            })
          ]
        }),
        h.element(Field.Validity, {
          children: (state) =>
            state.validity.valid === false && h.props.error !== undefined
              ? h.element("p", {
                  role: "alert",
                  className: "m-0 text-xs text-neutral-500",
                  children: `! ${h.props.error}`
                })
              : null
        })
      ]
    })
})
