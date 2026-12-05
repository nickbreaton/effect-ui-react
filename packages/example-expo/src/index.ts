import { Effect, Layer } from "effect"
import { registerRootComponent } from "expo"
import { ReactHost } from "effect-ui-react"
import { Counter } from "./Counter"
import { Tap } from "./haptics"

// Expo renders a root React component; the host's `Root` is that component
// and the Effect tree mounts into it.
const host = ReactHost.makeHost()

ReactHost.mount(Counter, {}, host).pipe(Layer.provide(Tap.layer), Layer.launch, Effect.runFork)

registerRootComponent(host.Root)
