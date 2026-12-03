import { Schema } from "effect"
import { React } from "effect-ui-react"
import { BrowserRouter, Route, Routes } from "react-router"
import { AboutPage } from "./pages/AboutPage"
import { HomePage } from "./pages/HomePage"
import { Layout } from "./pages/Layout"
import { NotesPage } from "./pages/NotesPage"
import { FormPage } from "./pages/FormPage"

export const AppRoutes = React.component({
  name: "AppRoutes",
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: {},
  view: (h) =>
    h.el(Routes).children(
      h.el(Route)
        .props({
          path: "/",
          Component: h.component(Layout)
        })
        .children(
          h.el(Route).props({ index: true, Component: h.component(HomePage) }),
          h.el(Route).props({ path: "notes", Component: h.component(NotesPage) }),
          h.el(Route).props({ path: "form/*", Component: h.component(FormPage) }),
          h.el(Route).props({ path: "about", Component: h.component(AboutPage) })
        )
    )
})

export const BrowserRouterApp = React.component({
  name: "BrowserRouterApp",
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: {},
  view: (h) => h.el(BrowserRouter).children(AppRoutes(h, { props: {} }))
})
