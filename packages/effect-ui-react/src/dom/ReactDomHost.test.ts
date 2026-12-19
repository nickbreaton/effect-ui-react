// @vitest-environment happy-dom
import { Input } from "@base-ui/react/input"
import { Subscription, UiSchema } from "effect/ui"
import { Context, Effect, Exit, Layer, Schema, Scope, Stream } from "effect"
import { act, Component as ReactComponent, createElement, Suspense, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import { expect, test, vi } from "vitest"
import { React, ReactHost } from "../index"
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

  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = ReactDomHost.mount(ControlledApp, {}, element)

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

  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = ReactDomHost.mount(UppercaseApp, {}, element)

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

test("toReactComponent gives each rendered instance its own tree, suspending while its Layer builds and releasing it on unmount", async () => {
  const lifecycle: Array<string> = []
  let release!: () => void
  const ready = new Promise<void>((resolve) => { release = resolve })
  const Services = Layer.effectDiscard(
    Effect.acquireRelease(
      Effect.promise(() => ready).pipe(Effect.andThen(Effect.sync(() => lifecycle.push("acquired")))),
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

  const EmbeddedCounter = ReactDomHost.toReactComponent(Counter, Services, { key: ({ label }) => label })
  const app = (labels: ReadonlyArray<string>) => createElement(
    "main",
    null,
    createElement("h1", null, "Existing app"),
    createElement(
      Suspense,
      { fallback: createElement("p", null, "Loading") },
      ...labels.map((label, index) => createElement(EmbeddedCounter, { key: index, label }))
    )
  )

  const element = document.createElement("div")
  document.body.append(element)
  const reactRoot = createRoot(element)
  const buttons = () => Array.from(element.querySelectorAll("button"), (button) => button.textContent)
  try {
    await act(async () => {
      reactRoot.render(app(["Clicks", "Taps"]))
      await flush()
    })
    expect(element.textContent).toBe("Existing appLoading")
    // Re-rendering while the trees mount finds them again by key.
    await act(async () => {
      reactRoot.render(app(["Clicks", "Taps"]))
      await flush()
    })

    await act(async () => {
      release()
      await flush()
    })
    expect(buttons()).toEqual(["Clicks 0", "Taps 0"])
    expect(lifecycle).toEqual(["acquired", "acquired"])

    await act(async () => {
      element.querySelector("button")!.click()
      await flush()
    })
    expect(buttons()).toEqual(["Clicks 1", "Taps 0"])

    await act(async () => {
      reactRoot.render(app(["Presses", "Taps"]))
      await flush()
    })
    expect(buttons()).toEqual(["Presses 1", "Taps 0"])

    await act(async () => {
      reactRoot.render(app(["Presses"]))
      await flush()
    })
    expect(buttons()).toEqual(["Presses 1"])
    expect(lifecycle).toEqual(["acquired", "acquired", "released"])
  } finally {
    await act(async () => {
      reactRoot.unmount()
      await flush()
    })
    element.remove()
  }
  expect(lifecycle).toEqual(["acquired", "acquired", "released", "released"])
})

test("toReactComponent throws a failed Layer to the nearest error boundary", async () => {
  class Boundary extends ReactComponent<{ readonly children: ReactNode }, { readonly error: boolean }> {
    override state = { error: false }
    static getDerivedStateFromError() {
      return { error: true }
    }
    override render() {
      return this.state.error ? "Failed" : this.props.children
    }
  }
  const Failing = Layer.effectDiscard(Effect.fail("no services"))
  const Empty = React.component({ name: "EmbeddedEmpty", model: Schema.Void, message: Schema.Never }).make({
    init: () => undefined,
    update: {},
    view: (h) => h.div
  })
  const EmbeddedEmpty = ReactDomHost.toReactComponent(Empty, Failing)
  const element = document.createElement("div")
  document.body.append(element)
  const reactRoot = createRoot(element)
  const errors = vi.spyOn(console, "error").mockImplementation(() => {})
  try {
    await act(async () => {
      reactRoot.render(createElement(Boundary, null,
        createElement(Suspense, { fallback: "Loading" }, createElement(EmbeddedEmpty))))
      await flush()
    })
    expect(element.textContent).toBe("Failed")
  } finally {
    errors.mockRestore()
    await act(async () => reactRoot.unmount())
    element.remove()
  }
})

test("ReactDomHost.mount wraps rendered trees in React StrictMode", async () => {
  let renders = 0
  function Probe() {
    renders++
    return createElement("span", null, "probe")
  }
  const App = React.component({
    name: "StrictProbeApp",
    model: Schema.Void,
    message: Schema.Never
  }).make({
    init: () => undefined,
    update: {},
    view: (h) => h.el(Probe)
  })
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)
  try {
    await act(async () => {
      await Effect.runPromise(ReactDomHost.mountEffect(App, {}, element).pipe(Scope.provide(scope)))
    })
    expect(element.textContent).toBe("probe")
    // In development builds, React StrictMode double-invokes component render bodies.
    expect(renders).toBe(2)
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("ReactDomHost.mount shares MemoMap layers with a nested ReactDomHost.toReactComponent", async () => {
  class DomSharedService extends Context.Service<DomSharedService, { readonly id: number }>()("test/DomSharedService") {}
  let acquires = 0
  let releases = 0
  const SharedLayer = Layer.effect(
    DomSharedService,
    Effect.acquireRelease(
      Effect.sync(() => {
        acquires++
        return { id: acquires }
      }),
      () => Effect.sync(() => { releases++ })
    )
  )

  const Msg = UiSchema.TaggedEnum({ Loaded: { id: Schema.Number } })

  const Child = React.component({ name: "DomNestedChild", model: Schema.Number, message: Msg }).make({
    init: () => 0,
    subscriptions: () => [
      Subscription.make(
        "read-dom-child",
        Stream.unwrap(Effect.map(DomSharedService, (s) => Stream.succeed(Msg.Loaded({ id: s.id }))))
      )
    ],
    update: { Loaded: (_, { id }) => id },
    view: (h, id) => h.span.props({ "data-child": "true" }).children(`child=${id}`)
  })
  const EmbeddedChild = ReactDomHost.toReactComponent(Child, SharedLayer)

  function PlainWrapper() {
    return createElement("section", null, createElement(EmbeddedChild))
  }

  const Parent = React.component({ name: "DomMountedParent", model: Schema.Number, message: Msg }).make({
    init: () => 0,
    subscriptions: () => [
      Subscription.make(
        "read-dom-parent",
        Stream.unwrap(Effect.map(DomSharedService, (s) => Stream.succeed(Msg.Loaded({ id: s.id }))))
      )
    ],
    update: { Loaded: (_, { id }) => id },
    view: (h, id) =>
      h.div.children(
        h.span.props({ "data-parent": "true" }).children(`parent=${id}`),
        h.el(PlainWrapper)
      )
  })

  const element = document.createElement("div")
  document.body.append(element)
  const scope = Effect.runSync(Scope.make())
  const appLayer = ReactDomHost.mount(Parent, {}, element).pipe(Layer.provide(SharedLayer))
  try {
    await act(async () => {
      await Effect.runPromise(Layer.buildWithScope(appLayer, scope))
      await flush()
    })
    expect(acquires).toBe(1)
    expect(releases).toBe(0)
    expect(element.querySelector("[data-parent]")?.textContent).toBe("parent=1")
    expect(element.querySelector("[data-child]")?.textContent).toBe("child=1")
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
      await flush()
    })
    element.remove()
  }
  expect(releases).toBe(1)
})

test("ReactHost.Provider lets disparate sibling ReactDomHost.toReactComponents share MemoMap layers", async () => {
  class DomSiblingStore extends Context.Service<DomSiblingStore, { readonly id: number }>()("test/DomSiblingStore") {}
  let acquires = 0
  let releases = 0
  const SharedLayer = Layer.effect(
    DomSiblingStore,
    Effect.acquireRelease(
      Effect.sync(() => {
        acquires++
        return { id: acquires }
      }),
      () => Effect.sync(() => { releases++ })
    )
  )

  const Msg = UiSchema.TaggedEnum({ Loaded: { id: Schema.Number } })

  const Island = React.component({
    name: "DomProviderIsland",
    props: Schema.Struct({ slot: Schema.String }),
    model: Schema.Number,
    message: Msg
  }).make({
    init: () => 0,
    subscriptions: () => [
      Subscription.make(
        "read-dom-sibling",
        Stream.unwrap(Effect.map(DomSiblingStore, (s) => Stream.succeed(Msg.Loaded({ id: s.id }))))
      )
    ],
    update: { Loaded: (_, { id }) => id },
    view: (h, id) => h.span.props({ "data-slot": h.props.slot }).children(`${h.props.slot}=${id}`)
  })
  const EmbeddedIsland = ReactDomHost.toReactComponent(Island, SharedLayer, { key: ({ slot }) => slot })

  const element = document.createElement("div")
  document.body.append(element)
  const root = createRoot(element)
  try {
    await act(async () => {
      root.render(
        createElement(
          ReactHost.Provider,
          null,
          createElement("header", null, createElement(EmbeddedIsland, { slot: "header" })),
          createElement("footer", null, createElement(EmbeddedIsland, { slot: "footer" }))
        )
      )
      await flush()
    })
    expect(acquires).toBe(1)
    expect(releases).toBe(0)
    expect(element.querySelector('[data-slot="header"]')?.textContent).toBe("header=1")
    expect(element.querySelector('[data-slot="footer"]')?.textContent).toBe("footer=1")
  } finally {
    await act(async () => {
      root.unmount()
      await flush()
    })
    element.remove()
  }
  expect(releases).toBe(1)
})

test("ReactHost.Provider shares MemoMap layers between a nested ReactDomHost.toReactComponent and an outer sibling", async () => {
  class DomUncleNephewStore extends Context.Service<DomUncleNephewStore, { readonly id: number }>()("test/DomUncleNephewStore") {}
  let acquires = 0
  let releases = 0
  const SharedLayer = Layer.effect(
    DomUncleNephewStore,
    Effect.acquireRelease(
      Effect.sync(() => {
        acquires++
        return { id: acquires }
      }),
      () => Effect.sync(() => { releases++ })
    )
  )

  const Msg = UiSchema.TaggedEnum({ Loaded: { id: Schema.Number } })
  const Leaf = React.component({
    name: "DomUncleNephewLeaf",
    props: Schema.Struct({ slot: Schema.String }),
    model: Schema.Number,
    message: Msg
  }).make({
    init: () => 0,
    subscriptions: () => [
      Subscription.make(
        "read-dom-uncle-nephew",
        Stream.unwrap(Effect.map(DomUncleNephewStore, (s) => Stream.succeed(Msg.Loaded({ id: s.id }))))
      )
    ],
    update: { Loaded: (_, { id }) => id },
    view: (h, id) => h.span.props({ "data-slot": h.props.slot }).children(`${h.props.slot}=${id}`)
  })
  const EmbeddedLeaf = ReactDomHost.toReactComponent(Leaf, SharedLayer, { key: ({ slot }) => slot })

  function PlainBridge() {
    return createElement("div", null, createElement(EmbeddedLeaf, { slot: "nested" }))
  }

  const Outer = React.component({
    name: "DomUncleNephewOuter",
    model: Schema.Null,
    message: Schema.Never
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => h.section.children(h.el(PlainBridge))
  })
  const EmbeddedOuter = ReactDomHost.toReactComponent(Outer, Layer.empty)

  const element = document.createElement("div")
  document.body.append(element)
  const root = createRoot(element)
  try {
    await act(async () => {
      root.render(
        createElement(
          ReactHost.Provider,
          null,
          createElement(EmbeddedOuter),
          createElement(EmbeddedLeaf, { slot: "sibling" })
        )
      )
      await flush()
    })
    expect(acquires).toBe(1)
    expect(releases).toBe(0)
    expect(element.querySelector('[data-slot="nested"]')?.textContent).toBe("nested=1")
    expect(element.querySelector('[data-slot="sibling"]')?.textContent).toBe("sibling=1")
  } finally {
    await act(async () => {
      root.unmount()
      await flush()
    })
    element.remove()
  }
  expect(releases).toBe(1)
})

test("exports", () => {
  expect(Object.keys(ReactDomHost).sort()).toMatchInlineSnapshot(`
    [
      "hydrate",
      "hydrateEffect",
      "mount",
      "mountEffect",
      "toReactComponent",
    ]
  `)
})
