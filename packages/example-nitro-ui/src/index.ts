import { Renderer } from "@effect/ui"
import { Context, Effect, Layer, Scope } from "effect"
import { ReactHost } from "effect-ui-react"
import { registerApp } from "nitro-ui-renderer"
import { AppLayer } from "./api"
import { App } from "./App"

const renderer = ReactHost.make()
const scope = Effect.runSync(Scope.make())

Effect.runFork(
  Effect.gen(function* () {
    const hostContext = yield* Layer.build(renderer.layer)
    const appContext = yield* Layer.build(AppLayer)
    const fullContext = Context.merge(appContext, hostContext)
    renderer.setContext(fullContext)
    yield* Renderer.mount(App, {}, renderer.container).pipe(Effect.provide(fullContext))
  }).pipe(Scope.provide(scope))
)

registerApp(renderer.Root)
