import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"

export const Message = UiSchema.TaggedEnum({
  Pressed: {}
})

export const Events = UiSchema.TaggedEnum({
  Pressed: {}
})

export const TuiButtonLogic = Component.define({
  name: "TuiButton",
  props: Schema.Struct({
    label: Schema.String,
    disabled: Schema.optional(Schema.Boolean)
  }),
  model: Schema.Struct({}),
  message: Message,
  events: Events
}).logic({
  init: () => ({}),
  update: {
    Pressed: ($) => $.emit(Events.Pressed())
  }
})
