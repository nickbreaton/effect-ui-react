import { Schema } from "effect"
import { React } from "effect-ui-react"

export const AboutPage = React.component({
  name: "AboutPage",
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: {},
  view: (h) =>
    h.element("section", {
      "data-page": "about",
      className: "space-y-2",
      children: [
        h.element("h1", { className: "text-base font-semibold", children: "About" }),
        h.element("p", {
          className: "text-neutral-400",
          children: "Built with effect-ui-react and React Router v7."
        })
      ]
    })
})
