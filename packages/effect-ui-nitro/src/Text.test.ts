// @vitest-environment happy-dom
import { Renderer, UiSchema } from "effect/ui"
import { Effect, Exit, Schema, Scope } from "effect"
import { act, createElement } from "react"
import { createRoot } from "react-dom/client"
import { beforeEach, expect, test, vi } from "vitest"
import { React, ReactHost } from "effect-ui-react"
import { handles, resetNitroRendererMock, taps } from "./testing/NitroRendererMock"

vi.mock("nitro-ui-renderer", async () => (await import("./testing/NitroRendererMock")).makeNitroRendererMock())

vi.mock("nitro-ui-navigation", () => ({
  NavigationContainer: () => null,
  createStackNavigator: () => ({ Navigator: () => null, Screen: () => null })
}))

const {
  Gesture,
  SafeAreaInset,
  ScrollView,
  ScrollViewContent,
  Text
} = await import("./index")

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const flush = () => new Promise((resolve) => setTimeout(resolve, 10))

beforeEach(() => {
  resetNitroRendererMock()
})

test("Text, ScrollView, ScrollViewContent, and SafeAreaInset render props, children, and Gesture recognizers", async () => {
  const Msg = UiSchema.TaggedEnum({
    TappedText: {},
    TappedScrollView: {},
    TappedScrollContent: {}
  })

  const Screen = React.component({
    name: "NitroComponentsScreen",
    model: Schema.Struct({
      textClicks: Schema.Number,
      scrollClicks: Schema.Number,
      contentClicks: Schema.Number
    }),
    message: Msg
  }).make({
    init: () => ({ textClicks: 0, scrollClicks: 0, contentClicks: 0 }),
    update: {
      TappedText: ($) => $.evolve({ textClicks: (n) => n + 1 }),
      TappedScrollView: ($) => $.evolve({ scrollClicks: (n) => n + 1 }),
      TappedScrollContent: ($) => $.evolve({ contentClicks: (n) => n + 1 })
    },
    view: (h, model) =>
      SafeAreaInset(h, (insets) =>
        ScrollView(h, {
          props: {
            layout: { flex: 1 },
            showsVerticalScrollIndicator: false,
            gestureRecognizers: [Gesture.tap(Msg.TappedScrollView())]
          }
        }).children(
          ScrollViewContent(h, {
            props: {
              layout: { paddingTop: insets.top, paddingBottom: insets.bottom },
              gestureRecognizers: [Gesture.tap(Msg.TappedScrollContent())]
            }
          }).children(
            Text(h, {
              props: {
                fontSize: 20,
                color: 0xffffffff,
                gestureRecognizers: [Gesture.tap(Msg.TappedText())]
              }
            }).children(`t:${model.textClicks},s:${model.scrollClicks},c:${model.contentClicks}`)
          )
        )
      )
  })

  const host = ReactHost.makeHost()
  const scope = Effect.runSync(Scope.make())
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)

  try {
    await act(async () => {
      root.render(createElement(host.Root))
    })

    await act(async () => {
      await Effect.runPromise(
        Renderer.mount(Screen, {}, host.container).pipe(
          Effect.provide(host.layer),
          Effect.provideService(Scope.Scope, scope)
        )
      )
      await flush()
    })

    expect(container.querySelector("[data-nitro-scroll-view='true']")).not.toBeNull()
    expect(
      container.querySelector("[data-nitro-scroll-content='true']")?.getAttribute("data-layout")
    ).toBe(JSON.stringify({ paddingTop: 47, paddingBottom: 34 }))

    const textEl = container.querySelector("[data-nitro-text='true']")
    expect(textEl?.getAttribute("data-font-size")).toBe("20")
    expect(textEl?.getAttribute("data-has-raw-gestures")).toBe("false")
    expect(textEl?.textContent).toBe("t:0,s:0,c:0")
    expect(taps.length).toBe(3)
    expect(handles.length).toBe(3)

    for (const handle of handles) {
      expect(handle.isUserInteractionEnabled).toBe(true)
      expect(handle.recognizers.length).toBe(1)
    }

    await act(async () => {
      for (const handle of handles) {
        handle.recognizers[0]!.fire(handle)
      }
      await flush()
    })
    expect(textEl?.textContent).toBe("t:1,s:1,c:1")
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
      root.unmount()
    })
    container.remove()
  }
})
