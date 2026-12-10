import { registerRootComponent } from "expo"
import { ReactHost } from "effect-ui-react"
import { Counter } from "./Counter"
import { Tap } from "./haptics"

// Expo renders a root React component; `toReactComponent` turns `Counter` into
// that component with its `Tap` service layer.
registerRootComponent(ReactHost.toReactComponent(Counter, () => "counter", Tap.layer))
