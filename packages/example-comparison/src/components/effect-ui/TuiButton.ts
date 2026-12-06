import { Html } from "effect/ui/html"
import { Button } from "effect/ui/kit"
import { TuiButtonLogic, Message } from "../shared/TuiButton"

export const TuiButton = Html.component(TuiButtonLogic).make({
  view: (h) =>
    Button(h, {
      props: { disabled: h.props.disabled ?? false },
      onPress: Message.Pressed()
    })
      .class("cursor-pointer border-0 bg-transparent p-0 font-mono text-sm leading-6 text-inherit outline-none disabled:cursor-default disabled:opacity-40")
      .children(h.props.label)
})
