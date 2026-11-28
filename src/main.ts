import { Renderer } from "@effect/ui"
import { BrowserHost } from "@effect/ui/html"
import { Effect, Exit, Scope } from "effect"
import { DomTodoApp } from "./components/effect-ui/TodoApp"
import { createReactHost } from "./package"
import { ReactTodoApp } from "./components/react/TodoApp"
import "./style.css"

// Left panel: custom React renderer + Base UI primitives.
const reactRenderer = createReactHost()
const reactScope = Effect.runSync(Scope.make())
await Effect.runPromise(
  Renderer.mount(ReactTodoApp, {}, reactRenderer.container).pipe(
    Effect.provideService(Renderer.Renderer, { host: reactRenderer.host }),
    Scope.provide(reactScope)
  )
)
const unmountReact = reactRenderer.renderInto(document.getElementById("react-root")!)

// Right panel: Effect UI core DOM renderer + @effect/ui-kit primitives.
const domScope = Effect.runSync(Scope.make())
await Effect.runPromise(
  BrowserHost.mountEffect(DomTodoApp, {}, document.getElementById("dom-root")!, {
    head: false
  }).pipe(Scope.provide(domScope))
)

if (import.meta.hot) {
  import.meta.hot.dispose(async () => {
    await Effect.runPromise(Scope.close(reactScope, Exit.void))
    unmountReact()
    await Effect.runPromise(Scope.close(domScope, Exit.void))
  })
}
