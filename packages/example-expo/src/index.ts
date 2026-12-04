import { Effect, Layer } from "effect"
import { registerRootComponent } from "expo"
import { ReactHost } from "effect-ui-react"
import { Counter } from "./Counter"

// Expo renders a root React component; the host's `Root` is that component
// and the Effect tree mounts into it.
const host = ReactHost.make()

ReactHost.mount(Counter, {}, host).pipe(Layer.launch, Effect.runFork)

registerRootComponent(host.Root)
