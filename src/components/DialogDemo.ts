import * as Dialog from "@radix-ui/react-dialog"
import type { View } from "@effect/ui"
import type { Elements } from "../package"

export function DialogDemo<Msg>(
  h: View.WithTags<Msg, unknown, Elements>,
  { open, count, onOpenChange, onIncrement }: {
    open: boolean
    count: number
    onOpenChange: (open: boolean) => Msg
    onIncrement: Msg
  }
) {
  return h.section.attr("aria-label", "Dialog demo").children(
    h.h2.children("Radix UI dialog"),
    h.p.children("Context, a portal, and asChild composition through the generic bridge."),
    h.react(Dialog.Root, { open })
      .on("onOpenChange", ([open]) => onOpenChange(open))
      .children(
        h.react(Dialog.Trigger, { asChild: true }).children(
          h.button.children("Open dialog")
        ),
        h.react(Dialog.Portal).children(
          h.react(Dialog.Overlay, { className: "dialog-overlay" }),
          h.react(Dialog.Content, { className: "dialog-content" }).children(
            h.react(Dialog.Title).children("Hello from Radix UI"),
            h.react(Dialog.Description).children(
              "This dialog is portaled into the document body. Effect UI controls its open state."
            ),
            h.p.children(`Effect UI count: ${count}`),
            h.button.on("click", onIncrement).children("Increment inside dialog"),
            h.react(Dialog.Close, { asChild: true }).children(
              h.button.children("Close dialog")
            )
          )
        )
      )
  )
}
