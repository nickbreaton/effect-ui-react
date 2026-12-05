import { Effect, Layer } from "effect"
import { ReactHost } from "effect-ui-react"
import { ShoppingList } from "./ShoppingList"

// Raycast renders the command's default export with its own React reconciler,
// so the host's `Root` is the whole command; the Effect tree mounts into it.
const host = ReactHost.makeHost()

ReactHost.mount(ShoppingList, {}, host).pipe(Layer.launch, Effect.runFork)

export default host.Root
