import { Renderer } from "@effect/ui"
import { Effect, Exit, Scope } from "effect"
import { createRoot } from "react-dom/client"
import { MantineProvider } from "@mantine/core"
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

const root = createRoot(document.getElementById("root")!)
root.render(<MantineProvider defaultColorScheme="light"><renderer.Root /></MantineProvider>)

if (import.meta.hot) {
  import.meta.hot.dispose(async () => {
    await Effect.runPromise(Scope.close(scope, Exit.void))
    root.unmount()
  })
}
