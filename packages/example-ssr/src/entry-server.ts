import { Effect } from "effect"
import { ReactDomServer } from "effect-ui-react/dom/server"
import { App, type AppProps } from "./App"

// Stands in for a database read that happens per request.
const loadProps = Effect.sync(
  (): AppProps => ({
    renderedAt: new Date().toLocaleTimeString("en-US"),
    posts: [
      { id: "1", title: "The case for pineapple on pizza", likes: 412 },
      { id: "2", title: "Get the oven as hot as it goes", likes: 8 },
      { id: "3", title: "Basil goes on after the bake", likes: 5 }
    ]
  })
)

export const render = () =>
  Effect.gen(function* () {
    const props = yield* loadProps
    const html = yield* ReactDomServer.renderToString(App, props)
    return { html, props }
  }).pipe(Effect.runPromise)
