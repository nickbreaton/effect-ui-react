import { Field } from "@base-ui/react/field"
import { Input } from "@base-ui/react/input"
import { React } from "effect-ui-react"
import { ItemFieldLogic, Message } from "../shared/ItemField"

export const ItemField = React.component(ItemFieldLogic).make({
  view: (h) =>
    h.el(Field.Root)
      .props({
        invalid: h.props.error !== undefined,
        className: "space-y-1"
      })
      .children(
        h.div.props({ className: "flex items-baseline gap-[1ch]" }).children(
          h.el(Field.Label).props({ className: "shrink-0" }).children(h.props.label),
          h.el(Input).props({
            type: "text",
            value: h.props.value,
            placeholder: h.props.placeholder,
            autoComplete: "off",
            className: "min-w-0 flex-1 border-0 bg-transparent p-0 font-mono text-sm leading-6 text-inherit placeholder:text-neutral-500 outline-none",
            onValueChange: h.event((value) => Message.Changed({ value }))
          })
        ),
        h.el(Field.Validity).children((state) =>
          state.validity.valid === false && h.props.error !== undefined
            ? h.p
                .props({
                  role: "alert",
                  className: "m-0 text-xs text-neutral-500"
                })
                .children(`! ${h.props.error}`)
            : null
        )
      )
})
