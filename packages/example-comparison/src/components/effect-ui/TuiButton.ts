import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Button } from "@effect/ui-kit"
import { Schema } from "effect"

const Message = UiSchema.TaggedEnum({
  Pressed: {}
})

const Events = UiSchema.TaggedEnum({
  Pressed: {}
})

export const TuiButton = Html.component({
  name: "DomTuiButton",
  props: Schema.Struct({
    label: Schema.String,
    disabled: Schema.optional(Schema.Boolean)
  }),
  model: Schema.Struct({}),
  message: Message,
  events: Events
}).make({
  init: () => ({}),
  update: {
    Pressed: ($) => $.emit(Events.Pressed())
  },
  view: (h) =>
    Button(h, {
      props: { disabled: h.props.disabled ?? false },
      onPress: Message.Pressed()
    })
      .class("cursor-pointer border-0 bg-transparent p-0 font-mono text-sm leading-6 text-inherit outline-none disabled:cursor-default disabled:opacity-40")
      .children(h.props.label)
})
