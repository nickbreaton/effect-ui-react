// @vitest-environment happy-dom
import { Subscription } from "effect/ui"
import { Context, Effect, Exit, Layer, Schema, Scope, Stream } from "effect"
import { act, createElement } from "react"
import { createRoot } from "react-dom/client"
import { beforeEach, expect, test, vi } from "vitest"
import { React } from "effect-ui-react"
import { mockColorSchemeListeners, resetNitroRendererMock, setMockRegisterApp } from "./testing/NitroRendererMock"

vi.mock("nitro-ui-renderer", async () => (await import("./testing/NitroRendererMock")).makeNitroRendererMock())

vi.mock("nitro-ui-navigation", () => ({
  NavigationContainer: () => null,
  createStackNavigator: () => ({ Navigator: () => null, Screen: () => null })
}))

const {
  ColorScheme,
  NitroHost,
  Text
} = await import("./index")

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const flush = () => new Promise((resolve) => setTimeout(resolve, 10))

beforeEach(() => {
  resetNitroRendererMock()
})

test("NitroHost preserves effectful props, application services, root events and scoped cleanup", async () => {
  class Greeting extends Context.Service<Greeting, { readonly text: string }>()("nitro-test/Greeting") {}
  let acquired = 0
  let released = 0
  const GreetingLayer = Layer.effect(Greeting, Effect.acquireRelease(
    Effect.sync(() => {
      acquired++
      return { text: "hello" }
    }),
    () => Effect.sync(() => { released++ })
  ))
  const App = React.component({
    name: "PlatformServicesApp",
    props: Schema.Struct({ label: Schema.String }),
    model: Schema.String,
    message: Schema.String,
    events: Schema.String,
    reads: { scheme: ColorScheme }
  }).make({
    init: () => "",
    subscriptions: () => [Subscription.make("greeting", Stream.fromEffect(
      Effect.map(Greeting, (service) => service.text)
    ))],
    update: ($, greeting) => $.set(greeting).emit(greeting),
    view: (h, greeting) => Text(h).children(`${h.props.label}/${greeting}/${h.reads.scheme}`)
  })
  const scope = Effect.runSync(Scope.make())
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  setMockRegisterApp((RootApp) => root.render(createElement(RootApp)))
  const events: Array<string> = []
  const Main = NitroHost.mount(
    App,
    Effect.map(Greeting, (service) => ({ label: service.text })),
    { onEmit: (event) => { events.push(event) } }
  ).pipe(Layer.provide(GreetingLayer))
  try {
    await act(async () => {
      await Effect.runPromise(Layer.buildWithScope(Main, scope))
      await flush()
    })
    expect(container.textContent).toBe("hello/hello/light")
    expect(events).toEqual(["hello"])
    expect(acquired).toBe(1)
    expect(released).toBe(0)
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
      await flush()
    })
    expect(container.textContent).toBe("")
    expect(released).toBe(1)
    expect(mockColorSchemeListeners.size).toBe(0)
  } finally {
    await act(async () => {
      root.unmount()
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    container.remove()
  }
})
