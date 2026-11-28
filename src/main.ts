import { scan } from "react-scan"
import { BrowserKeyValueStore } from "@effect/platform-browser"
import { Renderer } from "@effect/ui"
import { BrowserHost } from "@effect/ui/html"
import { Effect, Exit, Layer, Scope } from "effect"
import { DomTodoApp } from "./components/effect-ui/TodoApp"
import { ReactTodoApp } from "./components/react/TodoApp"
import { createReactHost } from "./package"
import { TodoHandlersLayer } from "./todo-store"
import "./style.css"

scan({ enabled: import.meta.env.DEV })

// Left panel: custom React renderer + Base UI primitives.
const ReactPanel = Layer.effectDiscard(
  Effect.gen(function*() {
    const renderer = createReactHost()
    yield* Renderer.mount(ReactTodoApp, {}, renderer.container).pipe(
      Effect.provideService(Renderer.Renderer, { host: renderer.host })
    )
    const unmount = renderer.renderInto(document.getElementById("react-root")!)
    yield* Effect.addFinalizer(() => Effect.sync(unmount))
  })
)

// Right panel: Effect UI core DOM renderer + @effect/ui-kit primitives.
const DomPanel = BrowserHost.mount(
  DomTodoApp,
  {},
  document.getElementById("dom-root")!,
  { head: false }
)

// Both roots share one TodoStore backed by BrowserKeyValueStore (localStorage).
const Main = Layer.mergeAll(ReactPanel, DomPanel).pipe(
  Layer.provide(TodoHandlersLayer),
  Layer.provide(BrowserKeyValueStore.layerLocalStorage)
)

const scope = Effect.runSync(Scope.make())
await Effect.runPromise(Layer.buildWithScope(Main, scope))

if (import.meta.hot) {
  import.meta.hot.dispose(async () => {
    await Effect.runPromise(Scope.close(scope, Exit.void))
  })
}
