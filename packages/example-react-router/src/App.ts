import { Schema } from "effect"
import { React } from "effect-ui-react"
import { BrowserRouter, Route, Routes } from "react-router"
import { AboutPage } from "./pages/AboutPage"
import { HomePage } from "./pages/HomePage"
import { Layout } from "./pages/Layout"
import { NotesPage } from "./pages/NotesPage"

export const AppRoutes = React.component({
  name: "AppRoutes",
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: {},
  view: (h) =>
    h.element(Routes, {
      children: h.element(Route, {
        path: "/",
        Component: h.component(Layout),
        children: [
          h.element(Route, { index: true, Component: h.component(HomePage) }),
          h.element(Route, { path: "notes", Component: h.component(NotesPage) }),
          h.element(Route, { path: "about", Component: h.component(AboutPage) })
        ]
      })
    })
})

export const BrowserRouterApp = React.component({
  name: "BrowserRouterApp",
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: {},
  view: (h) =>
    h.element(BrowserRouter, {
      children: AppRoutes(h, { props: {} })
    })
})
