// @vitest-environment happy-dom
import { Effect, Exit, Layer, Schema, Scope } from "effect"
import { act, createElement, type ComponentType } from "react"
import { createRoot } from "react-dom/client"
import { beforeEach, expect, test, vi } from "vitest"
import { React, ReactHost } from "effect-ui-react"
import { resetNitroRendererMock, setMockRegisterApp, setMockSystemColorScheme } from "./testing/NitroRendererMock"

vi.mock("nitro-ui-renderer", async () => (await import("./testing/NitroRendererMock")).makeNitroRendererMock())

vi.mock("nitro-ui-navigation", () => ({
  NavigationContainer: () => null,
  createStackNavigator: () => ({ Navigator: () => null, Screen: () => null })
}))

const {
  ColorScheme,
  ColorSchemeProvider,
  NitroHost,
  Text,
  View
} = await import("./index")

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const flush = () => new Promise((resolve) => setTimeout(resolve, 10))

beforeEach(() => {
  resetNitroRendererMock()
})

test.each(["explicit", "host"] as const)("%s provider supplies live reads across bridges and subtree overrides", async (mode) => {
  setMockSystemColorScheme("dark")

  const SchemeBadge = React.component({
    name: "SchemeBadge",
    props: Schema.Struct({ id: Schema.String }),
    model: Schema.Null,
    message: Schema.Never,
    reads: { scheme: ColorScheme }
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => Text(h).children(`${h.props.id}:${h.reads.scheme}`)
  })

  function SlotHost(props: { readonly screen: ComponentType<{}> }) {
    return createElement("div", { "data-slot-host": "true" }, createElement(props.screen))
  }

  const OverrideChildScreen = React.component({
    name: "OverrideChildScreen",
    model: Schema.Null,
    message: Schema.Never,
    reads: { scheme: ColorScheme }
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => Text(h).children(`override-bridged:${h.reads.scheme}`)
  })

  const BridgedScreen = React.component({
    name: "BridgedScreen",
    model: Schema.Null,
    message: Schema.Never,
    reads: { scheme: ColorScheme }
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      View(h).children(
        Text(h).children(`screen:${h.reads.scheme}`),
        ColorSchemeProvider(h, {
          props: { scheme: "light" },
          view: () =>
            View(h).children(
              SchemeBadge(h, { key: "direct", props: { id: "override-direct" } }),
              h.el(SlotHost).props({ screen: h.component(OverrideChildScreen) })
            )
        })
      )
  })

  const RootApp = React.component({
    name: "ColorSchemeRootApp",
    model: Schema.Null,
    message: Schema.Never,
    reads: { scheme: ColorScheme }
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      View(h).children(
        Text(h).children(`root:${h.reads.scheme}`),
        h.el(SlotHost).props({ screen: h.component(BridgedScreen) })
      )
  })

  const App = React.component({
    name: "ExplicitSchemeApp",
    model: Schema.Null,
    message: Schema.Never
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => ColorSchemeProvider(h, { view: () => RootApp(h, {}) })
  })
  const scope = Effect.runSync(Scope.make())

  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)

  const readTexts = () =>
    Array.from(container.querySelectorAll("[data-nitro-text='true']")).map((el) => el.textContent)

  try {
    await act(async () => {
      setMockRegisterApp((Registered) => root.render(createElement(Registered)))
      const Main = mode === "host"
        ? NitroHost.mount(RootApp, {})
        : ReactHost.mount(App, {}, (element) => {
            root.render(element)
          })
      await Effect.runPromise(Layer.buildWithScope(Main, scope))
      await flush()
    })

    // First render immediately sees dark mode (no flash of light mode), while
    // the nested ColorSchemeProvider overrides both direct and bridged descendants.
    expect(readTexts()).toEqual([
      "root:dark",
      "screen:dark",
      "override-direct:light",
      "override-bridged:light"
    ])

    await act(async () => {
      setMockSystemColorScheme("light")
      await flush()
    })

    expect(readTexts()).toEqual([
      "root:light",
      "screen:light",
      "override-direct:light",
      "override-bridged:light"
    ])
  } finally {
    await act(async () => {
      root.unmount()
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    container.remove()
  }
})

test("ColorSchemeProvider discharges ColorScheme for ReactHost.mountEffect trees", async () => {
  const Reader = React.component({
    name: "ManualSchemeReader",
    model: Schema.Null,
    message: Schema.Never,
    reads: { scheme: ColorScheme }
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => Text(h).children(`manual:${h.reads.scheme}`)
  })

  const Wrapper = React.component({
    name: "ManualWrapper",
    model: Schema.Null,
    message: Schema.Never
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      ColorSchemeProvider(h, {
        props: { scheme: "dark" },
        view: () => Reader(h, {})
      })
  })

  const scope = Effect.runSync(Scope.make())
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)

  try {
    await act(async () => {
      await Effect.runPromise(
        ReactHost.mountEffect(Wrapper, {}, (element) => {
          root.render(element)
        }).pipe(Scope.provide(scope))
      )
      await flush()
    })

    expect(container.querySelector("[data-nitro-text='true']")?.textContent).toBe("manual:dark")
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
      root.unmount()
    })
    container.remove()
  }
})
