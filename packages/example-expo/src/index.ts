import { Effect, Layer } from "effect"
import { registerRootComponent } from "expo"
import { ReactHost } from "effect-ui-react"
import { Counter } from "./Counter"
import { Tap } from "./haptics"

// Expo registers a root React component; `ReactHost.mount` owns the Effect
// lifecycle and hands the mounted root element to `registerRootComponent`.
ReactHost.mount(Counter, {}, (element) => {
  registerRootComponent(() => element)
}).pipe(Layer.provide(Tap.layer), Layer.launch, Effect.runFork)
