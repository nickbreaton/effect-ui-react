import { Effect, Exit, Layer, Scope } from "effect"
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

const scope = Effect.runSync(Scope.make())
await Effect.runPromise(Layer.buildWithScope(Main, scope))

if (import.meta.hot) {
  import.meta.hot.dispose(async () => {
    await Effect.runPromise(Scope.close(scope, Exit.void))
  })
}
