import { Checkbox } from "@base-ui/react/checkbox"
import { React } from "effect-ui-react"
import { ItemCheckboxLogic, Message } from "../shared/ItemCheckbox"

export const ItemCheckbox = React.component(ItemCheckboxLogic).make({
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
