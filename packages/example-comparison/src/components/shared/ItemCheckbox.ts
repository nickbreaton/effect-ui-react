import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"

export const Message = UiSchema.TaggedEnum({
  Toggled: { checked: Schema.Boolean }
})

export const Events = UiSchema.TaggedEnum({
  Toggled: { checked: Schema.Boolean }
})

export const ItemCheckboxLogic = Component.define({
  name: "ItemCheckbox",
  props: Schema.Struct({
    checked: Schema.Boolean,
    label: Schema.String
  }),
  model: Schema.Struct({}),
  message: Message,
  events: Events
}).logic({
  init: () => ({}),
  update: {
    Toggled: ($, { checked }) => $.emit(Events.Toggled({ checked }))
  }
})
