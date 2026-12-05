// @vitest-environment happy-dom
import { Input } from "@base-ui/react/input"
import { Renderer, UiSchema } from "effect/ui"
import { Effect, Exit, Layer, Schema, Scope } from "effect"
import { act, createElement, Suspense } from "react"
import { createRoot } from "react-dom/client"
import { expect, test } from "vitest"
import { React } from "../index"
import { ReactDomHost } from "./index"

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const flush = () => new Promise((resolve) => setTimeout(resolve, 10))

async function setInputValue(input: HTMLInputElement, value: string, isReact: boolean) {
  const run = async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set
    setter?.call(input, value)
    input.dispatchEvent(new Event("input", { bubbles: true }))
    await flush()
  }
  if (isReact) await act(run)
  else await run()
}

async function submitForm(form: HTMLFormElement, isReact: boolean) {
  const run = async () => {
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
    await flush()
  }
  if (isReact) await act(run)
  else await run()
}

test("preserves caret position when editing in the middle of a controlled React input", async () => {
  const Msg = UiSchema.TaggedEnum({ Changed: { value: Schema.String }, Cleared: {} })
  const ControlledApp = React.component({
    name: "ControlledApp",
    model: Schema.Struct({ draft: Schema.String }),
    message: Msg
  }).make({
    init: () => ({ draft: "" }),
    update: {
      Changed: ($, { value }) => $.evolve({ draft: () => value }),
      Cleared: ($) => $.evolve({ draft: () => "" })
    },
    view: (h, model) =>
      h.form
        .props({ onSubmit: h.event(Msg.Cleared(), { preventDefault: true }) })
        .children(
          h.el(Input).props({
            type: "text",
            value: model.draft,
            onValueChange: h.event((value) => Msg.Changed({ value }))
          })
        )
  })

  const renderer = ReactDomHost.makeHost()
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = Layer.effectDiscard(
    Effect.gen(function*() {
      yield* Renderer.mount(ControlledApp, {}, renderer.container).pipe(
        Effect.provide(renderer.layer)
      )
      const unmount = renderer.renderInto(element)
      yield* Effect.addFinalizer(() => Effect.sync(unmount))
    })
  )

  try {
    await act(async () => {
      await Effect.runPromise(Layer.buildWithScope(layer, scope))
      await flush()
    })

    const input = element.querySelector<HTMLInputElement>('input[type="text"]')!
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set
    await act(async () => {
      input.focus()
    })

    // Seed initial text.
    await setInputValue(input, "hello world", true)
    expect(input.value).toBe("hello world")

    // Insert "!" at index 5 ("hello| world" -> "hello!| world").
    await act(async () => {
      setter?.call(input, "hello! world")
      input.setSelectionRange(6, 6)
      input.dispatchEvent(new Event("input", { bubbles: true }))
      // React synchronously snaps value back before Effect UI's microtask flush.
      expect(input.value).toBe("hello world")
      await flush()
    })
    expect(input.value).toBe("hello! world")
    expect(input.selectionStart).toBe(6)
    expect(input.selectionEnd).toBe(6)

    // Delete "o" before "!" ("hello! world" -> "hell!| world").
    await act(async () => {
      setter?.call(input, "hell! world")
      input.setSelectionRange(4, 4)
      input.dispatchEvent(new Event("input", { bubbles: true }))
      expect(input.value).toBe("hello! world")
      await flush()
    })
    expect(input.value).toBe("hell! world")
    expect(input.selectionStart).toBe(4)
    expect(input.selectionEnd).toBe(4)

    // Submitting clears the input cleanly without stale selection restoration.
    await submitForm(element.querySelector("form")!, true)
    expect(input.value).toBe("")
    expect(input.selectionStart).toBe(0)
    expect(input.selectionEnd).toBe(0)
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("preserves caret position when controlled input transforms text (e.g. uppercase)", async () => {
  const Msg = UiSchema.TaggedEnum({ Changed: { value: Schema.String } })
  const UppercaseApp = React.component({
    name: "UppercaseApp",
    model: Schema.Struct({ text: Schema.String }),
    message: Msg
  }).make({
    init: () => ({ text: "HELLO WORLD" }),
    update: {
      Changed: ($, { value }) => $.evolve({ text: () => value })
    },
    view: (h, model) =>
      h.el(Input).props({
        type: "text",
        value: model.text.toUpperCase(),
        onValueChange: h.event((value) => Msg.Changed({ value }))
      })
  })

  const renderer = ReactDomHost.makeHost()
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = Layer.effectDiscard(
    Effect.gen(function*() {
      yield* Renderer.mount(UppercaseApp, {}, renderer.container).pipe(
        Effect.provide(renderer.layer)
      )
      const unmount = renderer.renderInto(element)
      yield* Effect.addFinalizer(() => Effect.sync(unmount))
    })
  )

  try {
    await act(async () => {
      await Effect.runPromise(Layer.buildWithScope(layer, scope))
      await flush()
    })

    const input = element.querySelector<HTMLInputElement>('input[type="text"]')!
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set
    await act(async () => {
      input.focus()
    })

    // Type lowercase "a" in the middle: "HE|LLO WORLD" -> "HEaLLO WORLD" -> "HEA|LLO WORLD".
    await act(async () => {
      setter?.call(input, "HEaLLO WORLD")
      input.setSelectionRange(3, 3)
      input.dispatchEvent(new Event("input", { bubbles: true }))
      await flush()
    })
    expect(input.value).toBe("HEALLO WORLD")
    expect(input.selectionStart).toBe(3)
    expect(input.selectionEnd).toBe(3)

    // Type "ß" (expands to "SS" when uppercased) in the middle: "HEA|LLO WORLD" -> "HEASS|LLO WORLD".
    await act(async () => {
      setter?.call(input, "HEAßLLO WORLD")
      input.setSelectionRange(4, 4)
      input.dispatchEvent(new Event("input", { bubbles: true }))
      await flush()
    })
    expect(input.value).toBe("HEASSLLO WORLD")
    expect(input.selectionStart).toBe(5)
    expect(input.selectionEnd).toBe(5)

    // Typing at the end keeps caret at the end even when length expands.
    await act(async () => {
      setter?.call(input, "HEASSLLO WORLDß")
      input.setSelectionRange(15, 15)
      input.dispatchEvent(new Event("input", { bubbles: true }))
      await flush()
    })
    expect(input.value).toBe("HEASSLLO WORLDSS")
    expect(input.selectionStart).toBe(16)
    expect(input.selectionEnd).toBe(16)
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("make renders a tree inside a plain React app, keeps its Layer alive until dispose, and shares one tree", async () => {
  const lifecycle: Array<string> = []
  const Services = Layer.effectDiscard(
    Effect.acquireRelease(
      Effect.sync(() => lifecycle.push("acquired")),
      () => Effect.sync(() => lifecycle.push("released"))
    )
  )
  const Msg = UiSchema.TaggedEnum({ Clicked: {} })
  const Counter = React.component({
    name: "EmbeddedCounter",
    props: Schema.Struct({ label: Schema.String }),
    model: Schema.Number,
    message: Msg
  }).make({
    init: () => 0,
    update: { Clicked: ($) => $.model + 1 },
    view: (h, count) =>
      h.button.props({ type: "button", onClick: h.event(Msg.Clicked()) }).children(`${h.props.label} ${count}`)
  })

  const embedded = ReactDomHost.make(Counter, { label: "Clicks" }, Services)
  const app = createElement(
    "main",
    null,
    createElement("h1", null, "Existing app"),
    createElement(
      Suspense,
      { fallback: createElement("p", null, "Loading") },
      createElement(embedded.Component),
      createElement(embedded.Component)
    )
  )

  const element = document.createElement("div")
  document.body.append(element)
  const reactRoot = createRoot(element)
  const buttons = () => Array.from(element.querySelectorAll("button"), (button) => button.textContent)
  try {
    await act(async () => {
      reactRoot.render(app)
      await embedded.root
      await flush()
    })
    expect(element.querySelector("h1")?.textContent).toBe("Existing app")
    expect(buttons()).toEqual(["Clicks 0", "Clicks 0"])
    // Building the Layer for the mount did not release it.
    expect(lifecycle).toEqual(["acquired"])

    await act(async () => {
      element.querySelector("button")!.click()
      await flush()
    })
    expect(buttons()).toEqual(["Clicks 1", "Clicks 1"])

    const root = await embedded.root
    await act(async () => {
      root.send(Msg.Clicked())
      root.setProps({ label: "Taps" })
      await flush()
    })
    expect(buttons()).toEqual(["Taps 2", "Taps 2"])

    await act(() => embedded.dispose())
    expect(lifecycle).toEqual(["acquired", "released"])
  } finally {
    await act(async () => reactRoot.unmount())
    element.remove()
  }
})

test("make sends a failed Layer to the root promise", async () => {
  const Failing = Layer.effectDiscard(Effect.fail("no services"))
  const Empty = React.component({ name: "EmbeddedEmpty", model: Schema.Void, message: Schema.Never }).make({
    init: () => undefined,
    update: {},
    view: (h) => h.div
  })
  const embedded = ReactDomHost.make(Empty, {}, Failing)
  await expect(embedded.root).rejects.toBeDefined()
  await embedded.dispose()
})

