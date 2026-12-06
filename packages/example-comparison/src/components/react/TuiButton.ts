import { Button } from "@base-ui/react/button"
import { React } from "effect-ui-react"
import { TuiButtonLogic, Message } from "../shared/TuiButton"

export const TuiButton = React.component(TuiButtonLogic).make({
  view: (h) =>
    h.el(Button)
      .props({
        type: "button",
        disabled: h.props.disabled ?? false,
        className: "cursor-pointer border-0 bg-transparent p-0 font-mono text-sm leading-6 text-inherit outline-none disabled:cursor-default disabled:opacity-40",
        onClick: h.event(Message.Pressed())
      })
      .children(h.props.label)
})
