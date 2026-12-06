import { Effect, Layer } from "effect"
import { ReactDomHost } from "effect-ui-react/dom"
import { BrowserRouterApp } from "./App"
import { NotesHandlersLayer } from "./notes-store"
import "./style.css"

const DevToolsLayer = import.meta.env.DEV
  ? (await import("@effect/ui-devtools")).DevTools.layer({ position: "BottomRight" })
  : Layer.empty

const Main = ReactDomHost.mount(
  BrowserRouterApp,
  {},
  document.getElementById("root")!
).pipe(Layer.provide(Layer.mergeAll(NotesHandlersLayer, DevToolsLayer)))

Main.pipe(Layer.launch, Effect.runFork)
