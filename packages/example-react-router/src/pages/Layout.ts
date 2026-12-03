import { Schema } from "effect"
import { React } from "effect-ui-react"
import { Link, Outlet } from "react-router"

export const Layout = React.component({
  name: "RouterLayout",
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: {},
  view: (h) =>
    h.div.props({ className: "mx-auto max-w-2xl space-y-6 p-8" }).children(
      h.header
        .props({
          className: "flex items-center justify-between border-b border-neutral-800 pb-4"
        })
        .children(
          h.span
            .props({
              className: "text-xs uppercase tracking-wider text-neutral-500"
            })
            .children("effect-ui-react + react-router"),
          h.nav.props({ className: "flex gap-4" }).children(
            h.el(Link)
              .props({
                to: "/",
                className: "text-neutral-200 underline-offset-4 hover:underline"
              })
              .children("Home"),
            h.el(Link)
              .props({
                to: "/notes",
                className: "text-neutral-200 underline-offset-4 hover:underline"
              })
              .children("Notes"),
            h.el(Link)
              .props({
                to: "/form",
                className: "text-neutral-200 underline-offset-4 hover:underline"
              })
              .children("Form"),
            h.el(Link)
              .props({
                to: "/about",
                className: "text-neutral-200 underline-offset-4 hover:underline"
              })
              .children("About")
          )
        ),
      h.main(h.el(Outlet))
    )
})
