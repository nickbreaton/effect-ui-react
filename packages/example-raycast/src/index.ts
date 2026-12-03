import { Effect, Layer } from "effect"
import { ReactHost } from "effect-ui-react"
import { Todos } from "./Todos"

// Raycast renders the command's default export with its own React reconciler,
// so the host's `Root` is the whole command; the Effect tree mounts into it.
const host = ReactHost.make()

ReactHost.mount(Todos, {}, host).pipe(Layer.launch, Effect.runFork)

export default host.Root
