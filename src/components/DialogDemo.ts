import { UiSchema } from "@effect/ui"
import * as Dialog from "@radix-ui/react-dialog"
import { Schema } from "effect"
import { component } from "../package"

const Message = UiSchema.TaggedEnum({
  OpenChanged: { open: Schema.Boolean },
  Increment: {}
})
const Events = UiSchema.TaggedEnum({ IncrementRequested: {} })

export const DialogDemo = component({
  name: "DialogDemo",
  props: Schema.Struct({ count: Schema.Number }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: Message,
  events: Events
}).make({
  init: () => ({ open: false }),
  update: {
    OpenChanged: ($, { open }) => $.evolve({ open: () => open }),
    Increment: ($) => $.emit(Events.IncrementRequested())
  },
  view: (h, { open }) => h.section.attr("aria-label", "Dialog demo").children(
    h.h2.children("Radix UI dialog"),
    h.p.children("Context, a portal, and asChild composition through the generic bridge."),
    h.react(Dialog.Root, { open })
      .on("onOpenChange", ([open]) => Message.OpenChanged({ open }))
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
            h.p.children(`Effect UI count: ${h.props.count}`),
            h.button.on("click", Message.Increment()).children("Increment inside dialog"),
            h.react(Dialog.Close, { asChild: true }).children(
              h.button.children("Close dialog")
            )
          )
        )
      )
  )
})
