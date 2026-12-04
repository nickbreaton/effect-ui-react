import "@puckeditor/core/puck.css"
import "./styles.css"
import { Effect, Exit, Layer, Scope } from "effect"
import { ReactDomHost } from "effect-ui-react/dom"
import { App } from "./App"
import { SubscribersLayer } from "./subscribers"

const DevToolsLayer = import.meta.env.DEV
  ? (await import("@effect/ui-devtools")).DevTools.layer({ position: "BottomLeft" })
  : Layer.empty

const Main = ReactDomHost.mount(App, {}, document.getElementById("root")!).pipe(
  Layer.provide([SubscribersLayer, DevToolsLayer])
)

const scope = Effect.runSync(Scope.make())
await Effect.runPromise(Layer.buildWithScope(Main, scope))

if (import.meta.hot) {
  import.meta.hot.dispose(async () => {
    await Effect.runPromise(Scope.close(scope, Exit.void))
  })
}
