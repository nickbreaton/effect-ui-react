import { Button } from "@base-ui/react/button"
import { UiSchema } from "@effect/ui"
import { Schema } from "effect"
import { React } from "effect-ui-react"

const Message = UiSchema.TaggedEnum({
  Pressed: {}
})

const Events = UiSchema.TaggedEnum({
  Pressed: {}
})

export const TuiButton = React.component({
  name: "ReactTuiButton",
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
    h.react(Button)
      .props({
        type: "button",
        disabled: h.props.disabled ?? false,
        className: "cursor-pointer border-0 bg-transparent p-0 font-mono text-sm leading-6 text-inherit outline-none disabled:cursor-default disabled:opacity-40"
      })
      .dispatch("onClick", Message.Pressed())
      .children(h.props.label)
})
