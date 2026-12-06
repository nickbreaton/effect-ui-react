import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"

export const Message = UiSchema.TaggedEnum({
  Changed: { value: Schema.String }
})

export const Events = UiSchema.TaggedEnum({
  Changed: { value: Schema.String }
})

export const ItemFieldLogic = Component.define({
  name: "ItemField",
  props: Schema.Struct({
    label: Schema.String,
    value: Schema.String,
    placeholder: Schema.String,
    error: Schema.optional(Schema.String)
  }),
  model: Schema.Struct({}),
  message: Message,
  events: Events
}).logic({
  init: () => ({}),
  update: {
    Changed: ($, { value }) => $.emit(Events.Changed({ value }))
  }
})
