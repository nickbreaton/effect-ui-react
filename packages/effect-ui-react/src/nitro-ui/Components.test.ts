// @vitest-environment happy-dom
import { Renderer, UiSchema } from "effect/ui"
import { Effect, Exit, Schema, Scope } from "effect"
import { act, createElement, useImperativeHandle, type ReactNode, type Ref } from "react"
import { createRoot } from "react-dom/client"
import { beforeEach, expect, test, vi } from "vitest"
import { React, ReactHost } from "../index"

const MockGestureState = {
  Possible: 0,
  Began: 1,
  Changed: 2,
  Ended: 3,
  Cancelled: 4,
  Failed: 5
} as const

class FakeTapGestureRecognizer {
  isEnabled = true
  state = MockGestureState.Ended
  numberOfTouches = 1
  numberOfTapsRequired = 1
  numberOfTouchesRequired = 1
  disposed = false
  onTap?: ((recognizer: FakeTapGestureRecognizer, view: FakeViewHandle) => void) | undefined

  constructor() {
    taps.push(this)
  }

  dispose() {
    this.disposed = true
  }

  fire(view: FakeViewHandle) {
    this.onTap?.(this, view)
  }
}

interface FakeViewHandle {
  isUserInteractionEnabled: boolean
  recognizers: Array<FakeTapGestureRecognizer>
  setGestureRecognizers: (list?: Array<FakeTapGestureRecognizer>) => void
}

const taps: Array<FakeTapGestureRecognizer> = []
const handles: Array<FakeViewHandle> = []

vi.mock("nitro-ui-renderer", () => {
  const makeMockView = (attr: string) =>
    ({
      children,
      ref,
      layout,
      color,
      fontSize,
      ...rest
    }: {
      readonly children?: ReactNode
      readonly ref?: Ref<FakeViewHandle>
      readonly layout?: Record<string, unknown>
      readonly color?: unknown
      readonly fontSize?: number
      readonly [key: string]: unknown
    }) => {
      useImperativeHandle(
        ref,
        () => {
          const handle: FakeViewHandle = {
            isUserInteractionEnabled: false,
            recognizers: [],
            setGestureRecognizers(list = []) {
              this.recognizers = list
            }
          }
          handles.push(handle)
          return handle
        },
        []
      )
      return createElement(
        "div",
        {
          [attr]: "true",
          "data-layout": layout ? JSON.stringify(layout) : undefined,
          "data-color": color !== undefined ? String(color) : undefined,
          "data-font-size": fontSize !== undefined ? String(fontSize) : undefined,
          "data-has-raw-gestures": "gestureRecognizers" in rest ? "true" : "false"
        },
        children
      )
    }

  return {
    View: makeMockView("data-nitro-view"),
    Text: makeMockView("data-nitro-text"),
    ScrollView: makeMockView("data-nitro-scroll-view"),
    ScrollViewContent: makeMockView("data-nitro-scroll-content"),
    useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }),
    GestureRecognizerState: MockGestureState,
    TapGestureRecognizer: FakeTapGestureRecognizer
  }
})

vi.mock("nitro-ui-navigation", () => ({
  NavigationContainer: () => null,
  createStackNavigator: () => ({ Navigator: () => null, Screen: () => null })
}))

const { Gesture, SafeAreaInset, ScrollView, ScrollViewContent, Text } = await import("./index")

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const flush = () => new Promise((resolve) => setTimeout(resolve, 10))

beforeEach(() => {
  taps.length = 0
  handles.length = 0
})

test("Text, ScrollView, ScrollViewContent, and SafeAreaInset render props, children, and Gesture recognizers", async () => {
  const Msg = UiSchema.TaggedEnum({
    TappedText: {}
  })

  const Screen = React.component({
    name: "NitroComponentsScreen",
    model: Schema.Struct({ clicks: Schema.Number }),
    message: Msg
  }).make({
    init: () => ({ clicks: 0 }),
    update: {
      TappedText: ($) => $.evolve({ clicks: (n) => n + 1 })
    },
    view: (h, model) =>
      SafeAreaInset(h, (insets) =>
        ScrollView(h, {
          props: { layout: { flex: 1 }, showsVerticalScrollIndicator: false }
        }).children(
          ScrollViewContent(h, {
            props: { layout: { paddingTop: insets.top, paddingBottom: insets.bottom } }
          }).children(
            Text(h, {
              props: {
                fontSize: 20,
                color: 0xffffffff,
                gestureRecognizers: [Gesture.tap(Msg.TappedText())]
              }
            }).children(`clicks:${model.clicks}`)
          )
        )
      )
  })

  const host = ReactHost.make()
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
    expect(textEl?.textContent).toBe("clicks:0")
    expect(taps.length).toBe(1)
    expect(handles.length).toBe(1)
    expect(handles[0]!.isUserInteractionEnabled).toBe(true)

    await act(async () => {
      taps[0]!.fire(handles[0]!)
      await flush()
    })
    expect(textEl?.textContent).toBe("clicks:1")
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
      root.unmount()
    })
    container.remove()
  }
})
