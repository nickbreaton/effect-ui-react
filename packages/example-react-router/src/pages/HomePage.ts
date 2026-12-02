import { UiSchema } from "@effect/ui"
import { Schema } from "effect"
import { React } from "effect-ui-react"

const Message = UiSchema.TaggedEnum({
  Incremented: {}
})

export const HomePage = React.component({
  name: "HomePage",
  model: Schema.Struct({ count: Schema.Number }),
  message: Message
}).make({
  init: () => ({ count: 0 }),
  update: {
    Incremented: ($) => $.evolve({ count: (n) => n + 1 })
  },
  view: (h, model) =>
    h.section.props({ "data-page": "home", className: "space-y-4" }).children(
      h.h1.props({ className: "text-base font-semibold" }).children("Home"),
      h.p
        .props({ className: "text-neutral-400" })
        .children(
          "This page is a stateful Effect UI component mounted via React Router's Route Component prop."
        ),
      h.div.props({ className: "flex items-center gap-3" }).children(
        h.span.props({ "data-count": "true" }).children(`Count: ${model.count}`),
        h.button
          .props({
            type: "button",
            "data-action": "increment",
            className: "cursor-pointer border border-neutral-700 px-2 py-0.5 hover:border-neutral-400",
            onClick: h.event(Message.Incremented())
          })
          .children("[+1]")
      )
    )
})
