// @vitest-environment happy-dom
import { Command, Renderer, Subscription, UiSchema } from "effect/ui"
import { Context, Effect, Exit, Layer, Option, Schema, Scope, Stream } from "effect"
import {
  act,
  createElement,
  useImperativeHandle,
  useSyncExternalStore,
  type ComponentType,
  type ReactNode,
  type Ref
} from "react"
import { createRoot } from "react-dom/client"
import { beforeEach, expect, test, vi } from "vitest"
import { React, ReactHost, ReactRefs } from "../index"
import type { TextInputChange, TextInputEdit, TextInputRef } from "nitro-ui-renderer"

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
  readonly kind: string
  isUserInteractionEnabled: boolean
  recognizers: Array<FakeTapGestureRecognizer>
  setGestureRecognizers: (list?: Array<FakeTapGestureRecognizer>) => void
  setText?: (text: string) => void
  lastSetText?: string | undefined
}

interface CapturedTextInputProps {
  readonly defaultValue?: string | undefined
  readonly placeholder?: string | undefined
  readonly multiline?: boolean | undefined
  readonly onBeforeTextChange?: ((edit: TextInputEdit) => string) | undefined
  readonly onTextChanged?: ((change: TextInputChange) => void) | undefined
  readonly onSelectionChanged?: ((change: TextInputChange) => void) | undefined
  readonly hasRawGestures: boolean
}

const taps: Array<FakeTapGestureRecognizer> = []
const handles: Array<FakeViewHandle> = []
const textInputRenders: Array<CapturedTextInputProps> = []
let mockSystemColorScheme: "light" | "dark" = "light"
const mockColorSchemeListeners = new Set<() => void>()
function setMockSystemColorScheme(next: "light" | "dark") {
  if (mockSystemColorScheme === next) return
  mockSystemColorScheme = next
  for (const listener of mockColorSchemeListeners) listener()
}
function subscribeMockColorScheme(listener: () => void) {
  mockColorSchemeListeners.add(listener)
  return () => {
    mockColorSchemeListeners.delete(listener)
  }
}

vi.mock("nitro-ui-renderer", () => {
  const makeMockView = (kind: string, attr: string) =>
    ({
      children,
      ref,
      layout,
      color,
      fontSize,
      resizeMode,
      recyclingKey,
      ...rest
    }: {
      readonly children?: ReactNode
      readonly ref?: Ref<FakeViewHandle>
      readonly layout?: Record<string, unknown>
      readonly color?: unknown
      readonly fontSize?: number
      readonly resizeMode?: string
      readonly recyclingKey?: string
      readonly [key: string]: unknown
    }) => {
      useImperativeHandle(
        ref,
        () => {
          const handle: FakeViewHandle = {
            kind,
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
          "data-resize-mode": resizeMode,
          "data-recycling-key": recyclingKey,
          "data-has-raw-gestures": "gestureRecognizers" in rest ? "true" : "false"
        },
        children
      )
    }

  const MockMaskedView = ({
    maskElement,
    children,
    ref,
    layout,
    ...rest
  }: {
    readonly maskElement: ReactNode
    readonly children?: ReactNode
    readonly ref?: Ref<FakeViewHandle>
    readonly layout?: Record<string, unknown>
    readonly [key: string]: unknown
  }) => {
    useImperativeHandle(
      ref,
      () => {
        const handle: FakeViewHandle = {
          kind: "MaskedView",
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
        "data-nitro-masked-view": "true",
        "data-layout": layout ? JSON.stringify(layout) : undefined,
        "data-has-raw-gestures": "gestureRecognizers" in rest ? "true" : "false"
      },
      createElement("div", { "data-nitro-mask-slot": "true" }, maskElement),
      createElement("div", { "data-nitro-masked-content": "true" }, children)
    )
  }

  const MockTextInput = ({
    ref,
    defaultValue,
    placeholder,
    multiline,
    onBeforeTextChange,
    onTextChanged,
    onSelectionChanged,
    ...rest
  }: {
    readonly ref?: Ref<FakeViewHandle>
    readonly defaultValue?: string
    readonly placeholder?: string
    readonly multiline?: boolean
    readonly onBeforeTextChange?: (edit: TextInputEdit) => string
    readonly onTextChanged?: (change: TextInputChange) => void
    readonly onSelectionChanged?: (change: TextInputChange) => void
    readonly [key: string]: unknown
  }) => {
    textInputRenders.push({
      defaultValue,
      placeholder,
      multiline,
      onBeforeTextChange,
      onTextChanged,
      onSelectionChanged,
      hasRawGestures: "gestureRecognizers" in rest
    })
    useImperativeHandle(
      ref,
      () => {
        const handle: FakeViewHandle = {
          kind: "TextInput",
          isUserInteractionEnabled: false,
          recognizers: [],
          setGestureRecognizers(list = []) {
            this.recognizers = list
          },
          setText(text: string) {
            this.lastSetText = text
          }
        }
        handles.push(handle)
        return handle
      },
      []
    )
    return createElement("input", {
      "data-nitro-text-input": "true",
      defaultValue,
      placeholder,
      "data-multiline": multiline ? "true" : "false",
      "data-has-raw-gestures": "gestureRecognizers" in rest ? "true" : "false"
    })
  }

  return {
    View: makeMockView("View", "data-nitro-view"),
    Text: makeMockView("Text", "data-nitro-text"),
    ScrollView: makeMockView("ScrollView", "data-nitro-scroll-view"),
    ScrollViewContent: makeMockView("ScrollViewContent", "data-nitro-scroll-content"),
    Image: makeMockView("Image", "data-nitro-image"),
    MaskedView: MockMaskedView,
    TextInput: MockTextInput,
    useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }),
    useColorScheme: () =>
      useSyncExternalStore(
        subscribeMockColorScheme,
        () => mockSystemColorScheme,
        () => mockSystemColorScheme
      ),
    Appearance: {
      getColorScheme: () => mockSystemColorScheme
    },
    GestureRecognizerState: MockGestureState,
    TapGestureRecognizer: FakeTapGestureRecognizer
  }
})

vi.mock("nitro-ui-navigation", () => ({
  NavigationContainer: () => null,
  createStackNavigator: () => ({ Navigator: () => null, Screen: () => null })
}))

const {
  ColorScheme,
  ColorSchemeProvider,
  Gesture,
  Image,
  MaskedView,
  NitroHost,
  SafeAreaInset,
  ScrollView,
  ScrollViewContent,
  Text,
  TextInput,
  View
} = await import("./index")

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const flush = () => new Promise((resolve) => setTimeout(resolve, 10))

beforeEach(() => {
  taps.length = 0
  handles.length = 0
  textInputRenders.length = 0
  mockSystemColorScheme = "light"
  mockColorSchemeListeners.clear()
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

test("Image and MaskedView render props, maskElement, children, and Gesture recognizers", async () => {
  const Msg = UiSchema.TaggedEnum({
    TappedImage: {},
    TappedMask: {}
  })

  const Screen = React.component({
    name: "ImageAndMaskScreen",
    model: Schema.Struct({
      imageTaps: Schema.Number,
      maskTaps: Schema.Number
    }),
    message: Msg
  }).make({
    init: () => ({ imageTaps: 0, maskTaps: 0 }),
    update: {
      TappedImage: ($) => $.evolve({ imageTaps: (n) => n + 1 }),
      TappedMask: ($) => $.evolve({ maskTaps: (n) => n + 1 })
    },
    view: (h, model) =>
      MaskedView(h, {
        props: {
          layout: { width: 120, height: 120 },
          maskElement: View(h, {
            props: { style: { cornerRadius: 60, background: 0xffffffff } }
          }).children(Text(h).children("mask")),
          gestureRecognizers: [Gesture.tap(Msg.TappedMask())]
        }
      }).children(
        Image(h, {
          props: {
            resizeMode: "cover",
            recyclingKey: "avatar-1",
            gestureRecognizers: [Gesture.tap(Msg.TappedImage())]
          }
        }),
        Text(h).children(`img:${model.imageTaps},mask:${model.maskTaps}`)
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

    const maskedEl = container.querySelector("[data-nitro-masked-view='true']")
    expect(maskedEl?.getAttribute("data-has-raw-gestures")).toBe("false")
    expect(maskedEl?.querySelector("[data-nitro-mask-slot='true']")?.textContent).toBe("mask")

    const contentEl = maskedEl?.querySelector("[data-nitro-masked-content='true']")
    const imgEl = contentEl?.querySelector("[data-nitro-image='true']")
    expect(imgEl?.getAttribute("data-resize-mode")).toBe("cover")
    expect(imgEl?.getAttribute("data-recycling-key")).toBe("avatar-1")
    expect(imgEl?.getAttribute("data-has-raw-gestures")).toBe("false")

    const statusEl = contentEl?.querySelector("[data-nitro-text='true']")
    expect(statusEl?.textContent).toBe("img:0,mask:0")

    const imageHandle = handles.find((handle) => handle.kind === "Image")
    const maskedHandle = handles.find((handle) => handle.kind === "MaskedView")
    expect(imageHandle?.recognizers.length).toBe(1)
    expect(maskedHandle?.recognizers.length).toBe(1)

    await act(async () => {
      imageHandle!.recognizers[0]!.fire(imageHandle!)
      maskedHandle!.recognizers[0]!.fire(maskedHandle!)
      await flush()
    })
    expect(statusEl?.textContent).toBe("img:1,mask:1")
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
      root.unmount()
    })
    container.remove()
  }
})

test("TextInput preserves defaultValue/onBeforeTextChange and bridges events, ref, and Gesture recognizers", async () => {
  const inputRef = React.ref<TextInputRef>("search-input")

  const ClearInput = Command.make("ClearInput", {}, () =>
    Effect.gen(function* () {
      const target = yield* ReactRefs.lookup(inputRef)
      if (Option.isSome(target)) {
        target.value.setText("")
      }
    })
  )

  const Msg = UiSchema.TaggedEnum({
    TextChanged: { text: Schema.String },
    SelectionChanged: { start: Schema.Number },
    TappedInput: {}
  })

  const beforeTextChange = (edit: TextInputEdit) => edit.proposedText.trimStart()

  const Screen = React.component({
    name: "TextInputScreen",
    model: Schema.Struct({
      text: Schema.String,
      cursor: Schema.Number,
      taps: Schema.Number,
      trackSelection: Schema.Boolean
    }),
    message: Msg
  }).make({
    init: () => ({
      text: "hello",
      cursor: 0,
      taps: 0,
      trackSelection: false
    }),
    update: {
      TextChanged: ($, { text }) =>
        $.evolve({
          text: () => text,
          trackSelection: () => true
        }),
      SelectionChanged: ($, { start }) =>
        $.evolve({ cursor: () => start }),
      TappedInput: ($) =>
        $.evolve({ taps: (n) => n + 1 }).run(ClearInput.make().pipe(Command.asNoop))
    },
    view: (h, model) =>
      View(h).children(
        TextInput(h, {
          props: {
            defaultValue: "hello",
            placeholder: "Search…",
            multiline: true,
            onBeforeTextChange: beforeTextChange,
            onTextChanged: (change) => Msg.TextChanged({ text: change.text }),
            ...(model.trackSelection
              ? {
                  onSelectionChanged: (change: TextInputChange) =>
                    Msg.SelectionChanged({ start: change.selectedTextRange?.start ?? 0 })
                }
              : {}),
            gestureRecognizers: [Gesture.tap(Msg.TappedInput())]
          }
        }).ref(inputRef),
        Text(h).children(`text:${model.text}|cursor:${model.cursor}|taps:${model.taps}`)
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

    const inputEl = container.querySelector("[data-nitro-text-input='true']") as HTMLInputElement | null
    const statusEl = container.querySelector("[data-nitro-text='true']")
    expect(inputEl?.defaultValue).toBe("hello")
    expect(inputEl?.placeholder).toBe("Search…")
    expect(inputEl?.getAttribute("data-multiline")).toBe("true")
    expect(inputEl?.getAttribute("data-has-raw-gestures")).toBe("false")
    expect(statusEl?.textContent).toBe("text:hello|cursor:0|taps:0")

    const firstRender = textInputRenders[textInputRenders.length - 1]!
    expect(firstRender.hasRawGestures).toBe(false)
    expect(firstRender.onBeforeTextChange).toBe(beforeTextChange)
    expect(typeof firstRender.onTextChanged).toBe("function")
    expect(firstRender.onSelectionChanged).toBeUndefined()

    await act(async () => {
      firstRender.onTextChanged!({
        text: "effect",
        selectedTextRange: { start: 6, end: 6 }
      })
      await flush()
    })
    expect(statusEl?.textContent).toBe("text:effect|cursor:0|taps:0")

    const secondRender = textInputRenders[textInputRenders.length - 1]!
    // Stable event handler identity across renders.
    expect(secondRender.onTextChanged).toBe(firstRender.onTextChanged)
    expect(typeof secondRender.onSelectionChanged).toBe("function")

    await act(async () => {
      secondRender.onSelectionChanged!({
        text: "effect",
        selectedTextRange: { start: 3, end: 3 }
      })
      await flush()
    })
    expect(statusEl?.textContent).toBe("text:effect|cursor:3|taps:0")

    const inputHandle = handles.find((handle) => handle.kind === "TextInput")
    expect(inputHandle?.recognizers.length).toBe(1)

    await act(async () => {
      inputHandle!.recognizers[0]!.fire(inputHandle!)
      await flush()
    })
    expect(statusEl?.textContent).toBe("text:effect|cursor:3|taps:1")
    expect(inputHandle?.lastSetText).toBe("")
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
      root.unmount()
    })
    container.remove()
  }
})

test.each(["explicit", "host"] as const)("%s provider supplies live reads across bridges and subtree overrides", async (mode) => {
  mockSystemColorScheme = "dark"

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
  const host = ReactHost.make()
  const scope = Effect.runSync(Scope.make())

  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)

  const readTexts = () =>
    Array.from(container.querySelectorAll("[data-nitro-text='true']")).map((el) => el.textContent)

  try {
    await act(async () => {
      root.render(createElement(host.Root))
      const Main = mode === "host"
        ? NitroHost.mount(RootApp, {}, host)
        : ReactHost.mount(App, {}, host)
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

test("ColorSchemeProvider discharges ColorScheme for manual Renderer.mount trees", async () => {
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
        Renderer.mount(Wrapper, {}, host.container).pipe(
          Effect.provide(host.layer),
          Effect.provideService(Scope.Scope, scope)
        )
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
  const host = NitroHost.make()
  const scope = Effect.runSync(Scope.make())
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  const events: Array<string> = []
  const Main = NitroHost.mount(
    App,
    Effect.map(Greeting, (service) => ({ label: service.text })),
    host,
    { onEmit: (event) => { events.push(event) } }
  ).pipe(Layer.provide(GreetingLayer))
  try {
    await act(async () => {
      root.render(createElement(host.Root))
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
