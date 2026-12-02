import { Checkbox } from "@base-ui/react/checkbox"
import { UiSchema } from "@effect/ui"
import { Schema } from "effect"
import { React } from "effect-ui-react"

const Message = UiSchema.TaggedEnum({
  Toggled: { checked: Schema.Boolean }
})

const Events = UiSchema.TaggedEnum({
  Toggled: { checked: Schema.Boolean }
})

export const TodoCheckbox = React.component({
  name: "ReactTodoCheckbox",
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
    h.label
      .props({
        className: "inline-flex cursor-pointer items-baseline whitespace-pre select-none"
      })
      .children(
        "- ",
        h.el(Checkbox.Root)
          .props({
            checked: h.props.checked,
            className: "inline-flex cursor-pointer items-baseline bg-transparent p-0 font-mono text-inherit outline-none",
            onCheckedChange: h.event((checked) => Message.Toggled({ checked }))
          })
          .children(
            "[",
            h.el(Checkbox.Indicator)
              .props({
                keepMounted: true,
                className: "inline-block w-[1ch] text-center"
              })
              .children(h.props.checked ? "x" : " "),
            "]"
          ),
        ` ${h.props.label}`
      )
})
