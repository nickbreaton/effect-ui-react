import { Renderer } from "@effect/ui"
import { Effect, Exit, Scope } from "effect"
import "@mantine/core/styles.css"
import { App } from "./app"
import { createReactHost } from "./package"
import "./style.css"

const renderer = createReactHost()
const scope = Effect.runSync(Scope.make())
await Effect.runPromise(
  Renderer.mount(App, {}, renderer.container).pipe(
    Effect.provideService(Renderer.Renderer, { host: renderer.host }),
    Scope.provide(scope)
  )
)

const unmount = renderer.renderInto(document.getElementById("root")!)

if (import.meta.hot) {
  import.meta.hot.dispose(async () => {
    await Effect.runPromise(Scope.close(scope, Exit.void))
    unmount()
  })
}
