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
    h.element("div", {
      className: "mx-auto max-w-2xl space-y-6 p-8",
      children: [
        h.element("header", {
          className: "flex items-center justify-between border-b border-neutral-800 pb-4",
          children: [
            h.element("span", {
              className: "text-xs uppercase tracking-wider text-neutral-500",
              children: "effect-ui-react + react-router"
            }),
            h.element("nav", {
              className: "flex gap-4",
              children: [
                h.element(Link, {
                  to: "/",
                  className: "text-neutral-200 underline-offset-4 hover:underline",
                  children: "Home"
                }),
                h.element(Link, {
                  to: "/notes",
                  className: "text-neutral-200 underline-offset-4 hover:underline",
                  children: "Notes"
                }),
                h.element(Link, {
                  to: "/about",
                  className: "text-neutral-200 underline-offset-4 hover:underline",
                  children: "About"
                })
              ]
            })
          ]
        }),
        h.element("main", {
          children: h.element(Outlet)
        })
      ]
    })
})
