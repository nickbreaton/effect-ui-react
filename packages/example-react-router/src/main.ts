import { Effect, Exit, Layer, Scope } from "effect"
import { ReactDomHost } from "effect-ui-react/dom"
import { BrowserRouterApp } from "./App"
import { NotesHandlersLayer } from "./notes-store"
import "./style.css"

const Main = ReactDomHost.mount(
  BrowserRouterApp,
  {},
  document.getElementById("root")!
).pipe(Layer.provide(NotesHandlersLayer))

const scope = Effect.runSync(Scope.make())
await Effect.runPromise(Layer.buildWithScope(Main, scope))

if (import.meta.hot) {
  import.meta.hot.dispose(async () => {
    await Effect.runPromise(Scope.close(scope, Exit.void))
  })
}
