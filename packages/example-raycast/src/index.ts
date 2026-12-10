import { Layer } from "effect"
import { ReactHost } from "effect-ui-react"
import { ShoppingList } from "./ShoppingList"

// Raycast renders the command's default export with its own React reconciler.
export default ReactHost.toReactComponent(ShoppingList, () => "shopping-list", Layer.empty)
