import { Effect, Layer } from "effect"
import { ReactHost } from "effect-ui-react"
import { ShoppingList } from "./ShoppingList"

// Raycast renders the command's default export with its own React reconciler,
// so `Root` is the whole command; the Effect tree mounts into it.
const Root = ReactHost.makeRoot()

ReactHost.mount(ShoppingList, {}, Root).pipe(Layer.launch, Effect.runFork)

export default Root
