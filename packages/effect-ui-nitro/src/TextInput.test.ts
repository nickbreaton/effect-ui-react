// @vitest-environment happy-dom
import { Command, Renderer, UiSchema } from "effect/ui"
import { Effect, Exit, Option, Schema, Scope } from "effect"
import { act, createElement } from "react"
import { createRoot } from "react-dom/client"
import { beforeEach, expect, test, vi } from "vitest"
import { React, ReactHost, ReactRefs } from "effect-ui-react"
import type { TextInputChange, TextInputEdit, TextInputRef } from "nitro-ui-renderer"
import { handles, resetNitroRendererMock, textInputRenders } from "./testing/NitroRendererMock"

vi.mock("nitro-ui-renderer", async () => (await import("./testing/NitroRendererMock")).makeNitroRendererMock())

vi.mock("nitro-ui-navigation", () => ({
  NavigationContainer: () => null,
  createStackNavigator: () => ({ Navigator: () => null, Screen: () => null })
}))

const {
  Gesture,
  Text,
  TextInput,
  View
} = await import("./index")

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const flush = () => new Promise((resolve) => setTimeout(resolve, 10))

beforeEach(() => {
  resetNitroRendererMock()
})

test("TextInput preserves defaultValue/onBeforeTextChange and bridges events, ref, and Gesture recognizers", async () => {
  const inputRef = Renderer.ref<TextInputRef>("search-input")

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
