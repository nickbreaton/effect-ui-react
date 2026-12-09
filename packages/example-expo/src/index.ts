import { Effect, Layer } from "effect"
import { registerRootComponent } from "expo"
import { ReactHost } from "effect-ui-react"
import { Counter } from "./Counter"
import { Tap } from "./haptics"

// Expo renders a root React component; `Root` is that component and the Effect
// tree mounts into it.
const Root = ReactHost.makeRoot()

ReactHost.mount(Counter, {}, Root).pipe(Layer.provide(Tap.layer), Layer.launch, Effect.runFork)

registerRootComponent(Root)
