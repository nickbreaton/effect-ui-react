import { Effect } from "effect"
import { ReactDomServer } from "effect-ui-react/dom/server"
import { App, type AppProps } from "./App"

// Stands in for a database read that happens per request.
const loadProps = Effect.sync(
  (): AppProps => ({
    renderedAt: new Date().toLocaleTimeString("en-US"),
    posts: [
      { id: "1", title: "Rendering Effect UI on the server", likes: 12 },
      { id: "2", title: "Hydrating without a mismatch", likes: 8 },
      { id: "3", title: "One component, two runtimes", likes: 5 }
    ]
  })
)

export const render = () =>
  Effect.gen(function* () {
    const props = yield* loadProps
    const html = yield* ReactDomServer.renderToString(App, props)
    return { html, props }
  }).pipe(Effect.runPromise)
