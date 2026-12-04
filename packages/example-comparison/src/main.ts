import { scan } from "react-scan"
import { BrowserKeyValueStore } from "@effect/platform-browser"
import { BrowserHost } from "effect/ui/html"
import { Effect, Exit, Layer, Scope } from "effect"
import { ReactDomHost } from "effect-ui-react/dom"
import { DomShoppingListApp } from "./components/effect-ui/ShoppingListApp"
import { ReactShoppingListApp } from "./components/react/ShoppingListApp"
import { ShoppingListHandlersLayer } from "./shopping-list-store"

scan({ enabled: import.meta.env.DEV })

// Right panel: React host + Base UI primitives.
const ReactPanel = ReactDomHost.mount(
  ReactShoppingListApp,
  {},
  document.getElementById("react-root")!
)

// Left panel: Effect UI core DOM renderer + effect/ui/kit primitives, with
// the Effect UI devtools overlay in development.
const DevToolsLayer = import.meta.env.DEV
  ? (await import("@effect/ui-devtools")).DevTools.layer({ position: "BottomLeft" })
  : Layer.empty

const DomPanel = BrowserHost.mount(
  DomShoppingListApp,
  {},
  document.getElementById("dom-root")!,
  { head: false }
).pipe(Layer.provide(DevToolsLayer))

// Both roots share one ShoppingListStore backed by BrowserKeyValueStore (localStorage).
const Main = Layer.mergeAll(ReactPanel, DomPanel).pipe(
  Layer.provide(ShoppingListHandlersLayer),
  Layer.provide(BrowserKeyValueStore.layerLocalStorage)
)

const scope = Effect.runSync(Scope.make())
await Effect.runPromise(Layer.buildWithScope(Main, scope))

if (import.meta.hot) {
  import.meta.hot.dispose(async () => {
    await Effect.runPromise(Scope.close(scope, Exit.void))
  })
}
