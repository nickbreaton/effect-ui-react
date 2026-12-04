import { Effect, Layer, Schema } from "effect"
import { ReactDomHost } from "effect-ui-react/dom"
import { App, AppProps } from "./App"

// The server embeds the props it rendered with; hydrating with the same props
// makes the first client render match the server HTML.
const props = Schema.decodeUnknownSync(Schema.fromJsonString(AppProps))(
  document.getElementById("ssr-props")!.textContent!
)

ReactDomHost.hydrate(App, props, document.getElementById("root")!).pipe(Layer.launch, Effect.runFork)
