import { Html } from "effect/ui/html"
import { Checkbox } from "effect/ui/kit"
import { ItemCheckboxLogic, Message } from "../shared/ItemCheckbox"

export const ItemCheckbox = Html.component(ItemCheckboxLogic).make({
  view: (h) =>
    Checkbox(h, {
      props: { checked: h.props.checked },
      onEmit: { Toggled: ({ checked }) => Message.Toggled({ checked }) },
      view: (checkbox) =>
        h.label.class("inline-flex cursor-pointer items-baseline whitespace-pre select-none").children(
          "- ",
          checkbox.root(
            h.button.class("inline-flex cursor-pointer items-baseline bg-transparent p-0 font-mono text-inherit outline-none")
          ).children(
            "[",
            checkbox.indicator(
              h.span.class("inline-block w-[1ch] text-center")
            ).children(checkbox.checked ? "x" : " "),
            "]"
          ),
          ` ${h.props.label}`
        )
    })
})
