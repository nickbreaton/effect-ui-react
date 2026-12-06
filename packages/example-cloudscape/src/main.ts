import "@cloudscape-design/global-styles/index.css"
import { Effect, Layer } from "effect"
import { ReactDomHost } from "effect-ui-react/dom"
import { App } from "./App"

const DevToolsLayer = import.meta.env.DEV
  ? (await import("@effect/ui-devtools")).DevTools.layer({ position: "BottomRight" })
  : Layer.empty

const Main = ReactDomHost.mount(App, {}, document.getElementById("root")!).pipe(Layer.provide(DevToolsLayer))

Main.pipe(Layer.launch, Effect.runFork)
