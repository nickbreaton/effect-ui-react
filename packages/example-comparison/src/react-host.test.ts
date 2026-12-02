// @vitest-environment happy-dom
import { Input } from "@base-ui/react/input"
import { Command, Renderer, Subscription, UiSchema } from "@effect/ui"
import { BrowserHost } from "@effect/ui/html"
import { Context, Effect, Exit, Layer, Option, Schema, Scope, Stream } from "effect"
import { KeyValueStore } from "effect/persistence"
import {
  StrictMode,
  act,
  createContext,
  createElement,
  isValidElement,
  useContext,
  useImperativeHandle,
  type ComponentType,
  type ReactElement,
  type ReactNode,
  type Ref
} from "react"
import { createRoot } from "react-dom/client"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, test, vi } from "vitest"
import { DomTodoApp } from "./components/effect-ui/TodoApp"
import { ReactTodoApp } from "./components/react/TodoApp"
import { React, ReactHost, ReactRefs } from "effect-ui-react"
import { ReactDomCommand, ReactDomHost } from "effect-ui-react/dom"
import { TodoHandlersLayer } from "./todo-store"

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const flush = () => new Promise((resolve) => setTimeout(resolve, 10))

const testTodoLayer = () => TodoHandlersLayer.pipe(Layer.provide(KeyValueStore.layerMemory))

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

async function clickElement(target: HTMLElement, isReact: boolean) {
  const run = async () => {
    target.click()
    await flush()
  }
  if (isReact) await act(run)
  else await run()
}

function rowTexts(root: HTMLElement) {
  return Array.from(root.querySelectorAll("li")).map((li) =>
    (li.textContent ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim()
  )
}

async function verifyTodoPanel(root: HTMLElement, isReact: boolean) {
  const label = root.querySelector("label")!
  const input = root.querySelector<HTMLInputElement>('input[type="text"]')!
  expect(label.textContent).toBe("Add todo:")
  expect(input).not.toBeNull()
  expect(input.id).not.toBe("")
  expect(label.htmlFor).toBe(input.id)
  expect(input.placeholder).toBe("...")

  expect(rowTexts(root)).toEqual([
    "- [ ] Existing todo",
    "- [x] Another todo"
  ])

  const checkboxes = () => Array.from(root.querySelectorAll<HTMLElement>('[role="checkbox"]'))
  expect(checkboxes().map((el) => el.getAttribute("aria-checked"))).toEqual(["false", "true"])

  // Submitting an empty todo shows validation alert (Field.Validity on React, field.error on Effect UI).
  expect(root.querySelector('[role="alert"]')).toBeNull()
  await submitForm(root.querySelector("form")!, isReact)
  expect(root.querySelector('[role="alert"]')?.textContent).toBe("! Enter a todo")
  expect(input.getAttribute("aria-invalid")).toBe("true")

  // Typing clears the validation alert and submits the new todo.
  await setInputValue(input, "Ship TUI demo", isReact)
  expect(root.querySelector('[role="alert"]')).toBeNull()
  expect(input.value).toBe("Ship TUI demo")
  await submitForm(root.querySelector("form")!, isReact)
  expect(input.value).toBe("")
  expect(rowTexts(root)).toEqual([
    "- [ ] Existing todo",
    "- [x] Another todo",
    "- [ ] Ship TUI demo"
  ])

  // Click the first todo row to toggle it checked.
  const firstRowLabel = root.querySelectorAll<HTMLElement>("li label")[0]!
  await clickElement(firstRowLabel, isReact)
  expect(rowTexts(root)).toEqual([
    "- [x] Existing todo",
    "- [x] Another todo",
    "- [ ] Ship TUI demo"
  ])
  expect(checkboxes().map((el) => el.getAttribute("aria-checked"))).toEqual(["true", "true", "false"])

  // Clear completed removes checked rows and disables the button.
  const clearButton = Array.from(root.querySelectorAll("button")).find(
    (b) => b.textContent === "[Clear Completed]"
  )!
  expect(clearButton).not.toBeNull()
  expect(clearButton.disabled).toBe(false)
  await clickElement(clearButton, isReact)
  expect(rowTexts(root)).toEqual(["- [ ] Ship TUI demo"])
  expect(clearButton.disabled).toBe(true)
}

test("React renderer panel (Base UI) supports full todo workflow", async () => {
  const renderer = ReactDomHost.make()
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = Layer.effectDiscard(
    Effect.gen(function*() {
      yield* Renderer.mount(ReactTodoApp, {}, renderer.container).pipe(
        Effect.provide(renderer.layer)
      )
      const unmount = renderer.renderInto(element)
      yield* Effect.addFinalizer(() => Effect.sync(unmount))
    })
  ).pipe(Layer.provide(testTodoLayer()))

  try {
    await act(async () => {
      await Effect.runPromise(Layer.buildWithScope(layer, scope))
      await flush()
    })

    await verifyTodoPanel(element, true)
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
  expect(renderer.container.children).toHaveLength(0)
})

test("DOM renderer panel (@effect/ui-kit) supports identical todo workflow", async () => {
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = BrowserHost.mount(DomTodoApp, {}, element, { head: false }).pipe(
    Layer.provide(testTodoLayer())
  )

  try {
    await Effect.runPromise(Layer.buildWithScope(layer, scope))
    await flush()
    await verifyTodoPanel(element, false)
  } finally {
    await Effect.runPromise(Scope.close(scope, Exit.void))
    element.remove()
  }
})

test("React and Effect UI panels stay live-synced through one shared TodoStore layer", async () => {
  const scope = Effect.runSync(Scope.make())
  const reactEl = document.createElement("div")
  const domEl = document.createElement("div")
  document.body.append(reactEl, domEl)

  const reactPanel = ReactDomHost.mount(ReactTodoApp, {}, reactEl)

  const domPanel = BrowserHost.mount(DomTodoApp, {}, domEl, { head: false })
  const main = Layer.mergeAll(reactPanel, domPanel).pipe(Layer.provide(testTodoLayer()))

  try {
    await act(async () => {
      await Effect.runPromise(Layer.buildWithScope(main, scope))
      await flush()
    })

    expect(rowTexts(reactEl)).toEqual(["- [ ] Existing todo", "- [x] Another todo"])
    expect(rowTexts(domEl)).toEqual(["- [ ] Existing todo", "- [x] Another todo"])

    // Add a todo in the React panel -> DOM panel updates too.
    const reactInput = reactEl.querySelector<HTMLInputElement>('input[type="text"]')!
    await setInputValue(reactInput, "Synced todo", true)
    await submitForm(reactEl.querySelector("form")!, true)
    expect(rowTexts(reactEl)).toEqual(["- [ ] Existing todo", "- [x] Another todo", "- [ ] Synced todo"])
    expect(rowTexts(domEl)).toEqual(["- [ ] Existing todo", "- [x] Another todo", "- [ ] Synced todo"])

    // Toggle a todo in the DOM panel -> React panel updates too.
    await act(async () => {
      domEl.querySelectorAll<HTMLElement>("li label")[0]!.click()
      await flush()
    })
    expect(rowTexts(domEl)).toEqual(["- [x] Existing todo", "- [x] Another todo", "- [ ] Synced todo"])
    expect(rowTexts(reactEl)).toEqual(["- [x] Existing todo", "- [x] Another todo", "- [ ] Synced todo"])

    // Clear completed in React panel -> DOM panel clears too.
    const reactClear = Array.from(reactEl.querySelectorAll("button")).find(
      (b) => b.textContent === "[Clear Completed]"
    )!
    await clickElement(reactClear, true)
    expect(rowTexts(reactEl)).toEqual(["- [ ] Synced todo"])
    expect(rowTexts(domEl)).toEqual(["- [ ] Synced todo"])
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    reactEl.remove()
    domEl.remove()
  }
})

test("untouched React subtrees bail out and keep stable handler references across commits", async () => {
  let staticRenders = 0
  let counterRenders = 0
  const seenHandlers: Array<(() => void) | undefined> = []

  function StaticPanel({ label, onPing }: { label: string; onPing?: () => void }) {
    staticRenders++
    seenHandlers.push(onPing)
    return createElement("button", { type: "button", onClick: onPing }, label)
  }

  function CounterView({ count, onInc }: { count: number; onInc?: () => void }) {
    counterRenders++
    return createElement("button", { type: "button", onClick: onInc }, `Count: ${count}`)
  }

  const Msg = UiSchema.TaggedEnum({ Inc: {}, Ping: {} })
  const App = React.component({
    name: "BailoutApp",
    model: Schema.Struct({ count: Schema.Number, pings: Schema.Number }),
    message: Msg
  }).make({
    init: () => ({ count: 0, pings: 0 }),
    update: {
      Inc: ($) => $.evolve({ count: (n) => n + 1 }),
      Ping: ($) => $.evolve({ pings: (n) => n + 1 })
    },
    view: (h, model) =>
      h.element("div", {
        children: [
          h.element(CounterView, {
            count: model.count,
            onInc: h.event(Msg.Inc())
          }),
          h.element(StaticPanel, {
            label: "Static",
            onPing: h.event(Msg.Ping())
          })
        ]
      })
  })

  const renderer = ReactDomHost.make()
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = Layer.effectDiscard(
    Effect.gen(function*() {
      yield* Renderer.mount(App, {}, renderer.container).pipe(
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

    expect(counterRenders).toBe(1)
    expect(staticRenders).toBe(1)

    // Capture cached ReactNode reference for StaticPanel before updating CounterView.
    const appBoundary = renderer.container.children[0]!
    expect(appBoundary.tag).toBe("$boundary")
    expect(appBoundary.props.$name).toBe("BailoutApp")
    const staticNode = appBoundary.children[0]!.children[1]!
    const cachedBefore = staticNode.cached

    // Click CounterView twice: only CounterView re-renders; StaticPanel bails out completely.
    const buttons = element.querySelectorAll("button")
    await clickElement(buttons[0]!, true)
    await clickElement(buttons[0]!, true)

    expect(buttons[0]!.textContent).toBe("Count: 2")
    expect(counterRenders).toBe(3)
    expect(staticRenders).toBe(1)
    expect(staticNode.cached).toBe(cachedBefore)

    // StaticPanel's stable handler still dispatches fresh messages when clicked.
    await clickElement(buttons[1]!, true)
    expect(staticRenders).toBe(1)
    expect(seenHandlers).toHaveLength(1)
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("host supports moving and removing existing nodes", () => {
  const { host, container } = ReactHost.make()
  const a = host.createElement("div", {})
  const b = host.createElement("span", {})
  host.insertBefore(container, a, undefined)
  host.insertBefore(container, b, undefined)
  host.insertBefore(container, b, a)
  expect(container.children).toEqual([b, a])
  expect(host.parentOf(b)).toBe(container)
  expect(host.nextOf(b)).toBe(a)
  host.remove(b)
  expect(container.children).toEqual([a])
  expect(host.parentOf(b)).toBeUndefined()
})

test("per-component React boundaries isolate updates, preserve names, and pass React context", async () => {
  const ThemeContext = createContext("dark")
  let parentProbeRenders = 0
  const childRenders = new Map<string, number>()

  function ParentProbe({ label }: { label: string }) {
    parentProbeRenders++
    return createElement("h2", null, label)
  }

  function ThemeProvider({ theme, children }: { theme: string; children?: ReactNode }) {
    return createElement(ThemeContext.Provider, { value: theme }, children)
  }

  function ChildButton({ id, count, onInc }: { id: string; count: number; onInc?: () => void }) {
    const theme = useContext(ThemeContext)
    childRenders.set(id, (childRenders.get(id) ?? 0) + 1)
    return createElement("button", { type: "button", "data-id": id, onClick: onInc }, `${id}:${count}:${theme}`)
  }

  const ChildMsg = UiSchema.TaggedEnum({ Inc: {} })
  const CounterChild = React.component({
    name: "CounterChild",
    props: Schema.Struct({ id: Schema.String }),
    model: Schema.Struct({ count: Schema.Number }),
    message: ChildMsg
  }).make({
    init: () => ({ count: 0 }),
    update: {
      Inc: ($) => $.evolve({ count: (n) => n + 1 })
    },
    view: (h, model) =>
      h.element(ChildButton, {
        id: h.props.id,
        count: model.count,
        onInc: h.event(ChildMsg.Inc())
      })
  })

  const ParentMsg = UiSchema.TaggedEnum({ ToggleTheme: {} })
  const ParentApp = React.component({
    name: "ParentApp",
    model: Schema.Struct({ theme: Schema.String }),
    message: ParentMsg
  }).make({
    init: () => ({ theme: "dark" }),
    update: {
      ToggleTheme: ($) => $.evolve({ theme: (t) => (t === "dark" ? "light" : "dark") })
    },
    view: (h, model) =>
      h.element(ThemeProvider, {
        theme: model.theme,
        children: [
          h.element(ParentProbe, { label: "Header" }),
          h.element("button", {
            "data-id": "theme",
            onClick: h.event(ParentMsg.ToggleTheme()),
            children: model.theme
          }),
          CounterChild(h, { key: "a", props: { id: "a" } }),
          CounterChild(h, { key: "b", props: { id: "b" } })
        ]
      })
  })

  const renderer = ReactDomHost.make()
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = Layer.effectDiscard(
    Effect.gen(function*() {
      yield* Renderer.mount(ParentApp, {}, renderer.container).pipe(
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

    const parentBoundary = renderer.container.children[0]!
    const themeProviderNode = parentBoundary.children[0]!
    const childABoundary = themeProviderNode.children[2]!
    const childBBoundary = themeProviderNode.children[3]!

    // Named React component types are shared per Effect UI component name.
    expect(isValidElement(parentBoundary.cached)).toBe(true)
    expect(isValidElement(childABoundary.cached)).toBe(true)
    expect(isValidElement(childBBoundary.cached)).toBe(true)
    const parentType = (parentBoundary.cached as ReactElement).type as ComponentType
    const childAType = (childABoundary.cached as ReactElement).type as ComponentType
    const childBType = (childBBoundary.cached as ReactElement).type as ComponentType
    expect(parentType.displayName).toBe("ParentApp")
    expect(childAType.displayName).toBe("CounterChild")
    expect(childAType).toBe(childBType)

    expect(parentProbeRenders).toBe(1)
    expect(childRenders.get("a")).toBe(1)
    expect(childRenders.get("b")).toBe(1)

    const rootSnapshotBefore = renderer.container.boundary!.store.getSnapshot()
    const parentSnapshotBefore = parentBoundary.boundary!.store.getSnapshot()
    const childBSnapshotBefore = childBBoundary.boundary!.store.getSnapshot()

    // Updating child "a" must not dirty or re-render Root, ParentApp, or sibling "b".
    const btnA = element.querySelector<HTMLButtonElement>('button[data-id="a"]')!
    await clickElement(btnA, true)
    await clickElement(btnA, true)

    expect(btnA.textContent).toBe("a:2:dark")
    expect(childRenders.get("a")).toBe(3)
    expect(childRenders.get("b")).toBe(1)
    expect(parentProbeRenders).toBe(1)
    expect(renderer.container.boundary!.store.getSnapshot()).toBe(rootSnapshotBefore)
    expect(parentBoundary.boundary!.store.getSnapshot()).toBe(parentSnapshotBefore)
    expect(childBBoundary.boundary!.store.getSnapshot()).toBe(childBSnapshotBefore)

    // React Context updates in ParentApp propagate cleanly across $boundary children.
    const themeBtn = element.querySelector<HTMLButtonElement>('button[data-id="theme"]')!
    await clickElement(themeBtn, true)
    expect(btnA.textContent).toBe("a:2:light")
    expect(element.querySelector<HTMLButtonElement>('button[data-id="b"]')!.textContent).toBe("b:0:light")
    expect(parentProbeRenders).toBe(1)
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("Effect UI slots update cleanly across per-component React boundaries", async () => {
  const Card = React.component({
    name: "SlotCard",
    model: Schema.Boolean,
    message: Schema.Literal("Toggle"),
    slots: ["body"]
  }).make({
    init: () => true,
    update: ($) => !$.model,
    view: (h, open) =>
      h.element("section", {
        children: [
          h.element("button", {
            "data-id": "toggle",
            onClick: h.event("Toggle"),
            children: open ? "Hide" : "Show"
          }),
          open && h.element("div", { "data-id": "slot-body", children: h.slots.body })
        ]
      })
  })

  const Page = React.component({
    name: "SlotPage",
    model: Schema.Number,
    message: Schema.Literal("Like")
  }).make({
    init: () => 0,
    update: ($) => $.model + 1,
    view: (h, likes) =>
      Card(h, {
        key: "card",
        slots: {
          body: h.element("button", {
            "data-id": "like",
            onClick: h.event("Like"),
            children: `${likes} likes`
          })
        }
      })
  })

  const renderer = ReactDomHost.make()
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = Layer.effectDiscard(
    Effect.gen(function*() {
      yield* Renderer.mount(Page, {}, renderer.container).pipe(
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

    const likeBtn = () => element.querySelector<HTMLButtonElement>('button[data-id="like"]')
    expect(likeBtn()?.textContent).toBe("0 likes")

    await clickElement(likeBtn()!, true)
    expect(likeBtn()?.textContent).toBe("1 likes")

    // Hide and show the slot via the child boundary.
    const toggleBtn = element.querySelector<HTMLButtonElement>('button[data-id="toggle"]')!
    await clickElement(toggleBtn, true)
    expect(likeBtn()).toBeNull()
    await clickElement(toggleBtn, true)
    expect(likeBtn()?.textContent).toBe("1 likes")
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("detached keepAlive boundaries do not notify while hidden and render fresh state on re-attach", async () => {
  const { host, container, renderInto } = ReactDomHost.make()
  const element = document.createElement("div")
  document.body.append(element)
  let unmount!: () => void
  await act(async () => {
    unmount = renderInto(element)
  })

  try {
    const keptBoundary = host.createElement("$boundary", {})
    host.setProp(keptBoundary, "$name", "KeptPanel")
    const span = host.createElement("span", {})
    const text = host.createText("initial")
    host.insertBefore(span, text, undefined)
    host.insertBefore(keptBoundary, span, undefined)
    host.insertBefore(container, keptBoundary, undefined)

    await act(async () => {
      host.commit?.()
    })
    expect(element.textContent).toBe("initial")

    // Move into an offscreen keepAlive container.
    const offscreen = host.createContainer!()
    host.insertBefore(offscreen, keptBoundary, undefined)
    await act(async () => {
      host.commit?.()
    })
    expect(element.textContent).toBe("")

    // Mutate while detached; commit should skip detached boundaries without losing dirty state.
    let detachedNotified = false
    const unsub = keptBoundary.boundary!.store.subscribe(() => {
      detachedNotified = true
    })
    host.setText(text, "updated-while-hidden")
    await act(async () => {
      host.commit?.()
    })
    unsub()
    expect(detachedNotified).toBe(false)

    // Re-attach to live tree; React must render the updated snapshot.
    host.insertBefore(container, keptBoundary, undefined)
    await act(async () => {
      host.commit?.()
    })
    expect(element.textContent).toBe("updated-while-hidden")
  } finally {
    await act(async () => {
      unmount()
    })
    element.remove()
  }
})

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
      h.element("form", {
        onSubmit: h.event(Msg.Cleared(), { preventDefault: true }),
        children: h.element(Input, {
          type: "text",
          value: model.draft,
          onValueChange: h.event((value) => Msg.Changed({ value }))
        })
      })
  })

  const renderer = ReactDomHost.make()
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
      h.element(Input, {
        type: "text",
        value: model.text.toUpperCase(),
        onValueChange: h.event((value) => Msg.Changed({ value }))
      })
  })

  const renderer = ReactDomHost.make()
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

test("HtmlCommand refs work on HTML elements, React components, keyed lists, and missing refs", async () => {
  const HtmlInput = React.ref<HTMLInputElement>("HtmlInput")
  const ReactInput = React.ref<HTMLInputElement>("ReactInput")
  const FormRef = React.ref<HTMLFormElement>("FormRef")
  const RowButton = React.ref<HTMLButtonElement>("RowButton")
  const MissingEl = React.ref<HTMLDivElement>("MissingEl")

  const Msg = UiSchema.TaggedEnum({
    FocusReact: {},
    BlurReact: {},
    SelectHtml: {},
    FocusRow: { id: Schema.String },
    MeasureHtml: {},
    Measured: { width: Schema.Number, height: Schema.Number },
    RequestSubmit: {},
    SubmittedForm: {},
    FocusMissing: {},
    FocusMissingResult: { found: Schema.Boolean }
  })

  const RefApp = React.component({
    name: "RefApp",
    model: Schema.Struct({
      width: Schema.Number,
      height: Schema.Number,
      submits: Schema.Number,
      missingFound: Schema.optional(Schema.Boolean)
    }),
    message: Msg
  }).make({
    init: () => ({ width: 0, height: 0, submits: 0, missingFound: undefined }),
    update: {
      FocusReact: ($) => $.run(ReactDomCommand.Focus.make({ ref: ReactInput }).pipe(Command.asNoop)),
      BlurReact: ($) => $.run(ReactDomCommand.Blur.make({ ref: ReactInput }).pipe(Command.asNoop)),
      SelectHtml: ($) =>
        $.run(ReactDomCommand.Select.make({ ref: HtmlInput, options: { start: 1, end: 4 } }).pipe(Command.asNoop)),
      FocusRow: ($, { id }) => $.run(ReactDomCommand.Focus.make({ ref: RowButton.at(id) }).pipe(Command.asNoop)),
      MeasureHtml: ($) =>
        $.run(
          ReactDomCommand.measure(HtmlInput, (rect) =>
            Option.match(rect, {
              onNone: () => Msg.Measured({ width: -1, height: -1 }),
              onSome: (r) => Msg.Measured({ width: r.width, height: r.height })
            })
          )
        ),
      Measured: ($, { width, height }) => $.evolve({ width: () => width, height: () => height }),
      RequestSubmit: ($) => $.run(ReactDomCommand.RequestSubmit.make({ ref: FormRef }).pipe(Command.asNoop)),
      SubmittedForm: ($) => $.evolve({ submits: (n) => n + 1 }),
      FocusMissing: ($) =>
        $.run(ReactDomCommand.focus(MissingEl, ({ found }) => Msg.FocusMissingResult({ found }))),
      FocusMissingResult: ($, { found }) => $.evolve({ missingFound: () => found })
    },
    view: (h, model) =>
      h.element("div", {
        children: [
          h.element("form", {
            ref: FormRef,
            onSubmit: h.event(Msg.SubmittedForm(), { preventDefault: true }),
            children: h.element("input", {
              ref: HtmlInput,
              "data-id": "html-input",
              readOnly: true,
              value: "abcdef"
            })
          }),
          h.element(Input, {
            ref: ReactInput,
            type: "text",
            readOnly: true,
            value: "react-value",
            id: "react-input"
          }),
          ...["one", "two"].map((id) =>
            h.element("button", { key: id, ref: RowButton.at(id), "data-row": id, children: id })
          ),
          h.element("button", { "data-action": "focus-react", onClick: h.event(Msg.FocusReact()), children: "Focus React" }),
          h.element("button", { "data-action": "blur-react", onClick: h.event(Msg.BlurReact()), children: "Blur React" }),
          h.element("button", { "data-action": "select-html", onClick: h.event(Msg.SelectHtml()), children: "Select HTML" }),
          h.element("button", { "data-action": "focus-row-two", onClick: h.event(Msg.FocusRow({ id: "two" })), children: "Focus Row 2" }),
          h.element("button", { "data-action": "measure", onClick: h.event(Msg.MeasureHtml()), children: "Measure" }),
          h.element("button", { "data-action": "request-submit", onClick: h.event(Msg.RequestSubmit()), children: "Request Submit" }),
          h.element("button", { "data-action": "missing", onClick: h.event(Msg.FocusMissing()), children: "Missing" }),
          h.element("span", {
            "data-status": "true",
            children: `${model.width}x${model.height}:${model.submits}:${String(model.missingFound)}`
          })
        ]
      })
  })

  const rectSpy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    x: 10,
    y: 20,
    width: 120,
    height: 40,
    top: 20,
    right: 130,
    bottom: 60,
    left: 10,
    toJSON: () => ({})
  })

  const renderer = ReactDomHost.make()
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = Layer.effectDiscard(
    Effect.gen(function*() {
      yield* Renderer.mount(RefApp, {}, renderer.container).pipe(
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

    const htmlInput = element.querySelector<HTMLInputElement>('[data-id="html-input"]')!
    const reactInput = element.querySelector<HTMLInputElement>("#react-input")!
    const rowTwo = element.querySelector<HTMLButtonElement>('[data-row="two"]')!

    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="focus-react"]')!, true)
    expect(document.activeElement).toBe(reactInput)

    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="blur-react"]')!, true)
    expect(document.activeElement).not.toBe(reactInput)

    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="select-html"]')!, true)
    expect(htmlInput.selectionStart).toBe(1)
    expect(htmlInput.selectionEnd).toBe(4)

    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="focus-row-two"]')!, true)
    expect(document.activeElement).toBe(rowTwo)

    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="measure"]')!, true)
    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="request-submit"]')!, true)
    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="missing"]')!, true)
    expect(element.querySelector('[data-status="true"]')?.textContent).toBe("120x40:1:false")
  } finally {
    rectSpy.mockRestore()
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("ReactDomCommand.focus focuses a newly mounted element in the same update, including under StrictMode", async () => {
  const RevealInput = React.ref<HTMLInputElement>("RevealInput")
  const Msg = UiSchema.TaggedEnum({ Open: {} })

  const RevealApp = React.component({
    name: "RevealApp",
    model: Schema.Struct({ open: Schema.Boolean }),
    message: Msg
  }).make({
    init: () => ({ open: false }),
    update: {
      Open: ($) =>
        $.evolve({ open: () => true }).run(
          ReactDomCommand.Focus.make({ ref: RevealInput }).pipe(Command.asNoop)
        )
    },
    view: (h, model) =>
      h.element("div", {
        children: [
          h.element("button", { "data-open": "true", onClick: h.event(Msg.Open()), children: "Open" }),
          model.open && h.element(Input, { ref: RevealInput, type: "text", defaultValue: "" })
        ]
      })
  })

  const renderer = ReactDomHost.make()
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = Layer.effectDiscard(
    Effect.gen(function*() {
      yield* Renderer.mount(RevealApp, {}, renderer.container).pipe(
        Effect.provide(renderer.layer)
      )
      const root = createRoot(element)
      root.render(createElement(StrictMode, null, createElement(renderer.Root)))
      yield* Effect.addFinalizer(() => Effect.sync(() => root.unmount()))
    })
  )

  try {
    await act(async () => {
      await Effect.runPromise(Layer.buildWithScope(layer, scope))
      await flush()
    })

    expect(element.querySelector("input")).toBeNull()
    await clickElement(element.querySelector<HTMLButtonElement>('[data-open="true"]')!, true)
    const revealed = element.querySelector<HTMLInputElement>("input")!
    expect(revealed).not.toBeNull()
    expect(document.activeElement).toBe(revealed)
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

// Ref behaviors resolved via ReactRefs.lookup + React.Host.afterCommit (zero flushSync).

test("ReactDomCommand.measure works on a newly mounted element in the same update", async () => {
  const Panel = React.ref<HTMLDivElement>("Panel")
  const Msg = UiSchema.TaggedEnum({
    Open: {},
    Measured: { width: Schema.Number, height: Schema.Number }
  })

  const MeasureNewApp = React.component({
    name: "MeasureNewApp",
    model: Schema.Struct({ open: Schema.Boolean, width: Schema.Number, height: Schema.Number }),
    message: Msg
  }).make({
    init: () => ({ open: false, width: 0, height: 0 }),
    update: {
      Open: ($) =>
        $.evolve({ open: () => true }).run(
          ReactDomCommand.measure(Panel, (rect) =>
            Option.match(rect, {
              onNone: () => Msg.Measured({ width: -1, height: -1 }),
              onSome: (r) => Msg.Measured({ width: r.width, height: r.height })
            })
          )
        ),
      Measured: ($, { width, height }) => $.evolve({ width: () => width, height: () => height })
    },
    view: (h, model) =>
      h.element("div", {
        children: [
          h.element("button", { "data-open": "true", onClick: h.event(Msg.Open()), children: "Open" }),
          model.open && h.element("div", { ref: Panel, children: "Popover" }),
          h.element("span", { "data-size": "true", children: `${model.width}x${model.height}` })
        ]
      })
  })

  const rectSpy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    x: 0,
    y: 0,
    width: 120,
    height: 40,
    top: 0,
    right: 120,
    bottom: 40,
    left: 0,
    toJSON: () => ({})
  })

  const renderer = ReactDomHost.make()
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = Layer.effectDiscard(
    Effect.gen(function*() {
      yield* Renderer.mount(MeasureNewApp, {}, renderer.container).pipe(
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

    await clickElement(element.querySelector<HTMLButtonElement>('[data-open="true"]')!, true)
    expect(element.querySelector('[data-size="true"]')?.textContent).toBe("120x40")
  } finally {
    rectSpy.mockRestore()
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("updating props and running ReactDomCommand.Select on an already-mounted input in the same update", async () => {
  const EmailInput = React.ref<HTMLInputElement>("EmailInput")
  const Msg = UiSchema.TaggedEnum({
    PopulateAndSelect: {},
    Changed: { value: Schema.String }
  })

  const UpdateAndSelectApp = React.component({
    name: "UpdateAndSelectApp",
    model: Schema.Struct({ text: Schema.String }),
    message: Msg
  }).make({
    init: () => ({ text: "" }),
    update: {
      PopulateAndSelect: ($) =>
        $.evolve({ text: () => "hello world" }).run(
          ReactDomCommand.Select.make({ ref: EmailInput }).pipe(Command.asNoop)
        ),
      Changed: ($, { value }) => $.evolve({ text: () => value })
    },
    view: (h, model) =>
      h.element("div", {
        children: [
          h.element("input", {
            ref: EmailInput,
            "data-id": "email",
            value: model.text,
            onChange: h.event((event) => Msg.Changed({ value: event.currentTarget.value }))
          }),
          h.element("button", {
            "data-action": "select",
            onClick: h.event(Msg.PopulateAndSelect()),
            children: "Populate"
          })
        ]
      })
  })

  const renderer = ReactDomHost.make()
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = Layer.effectDiscard(
    Effect.gen(function*() {
      yield* Renderer.mount(UpdateAndSelectApp, {}, renderer.container).pipe(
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

    const input = element.querySelector<HTMLInputElement>('[data-id="email"]')!
    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="select"]')!, true)
    expect(input.value).toBe("hello world")
    expect(input.selectionStart).toBe(0)
    expect(input.selectionEnd).toBe("hello world".length)
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("ReactRefs.lookup in a custom Command returns the real mounted DOM Element", async () => {
  const TargetInput = React.ref<HTMLInputElement>("TargetInput")
  let lookedUp: unknown

  const InspectRef = Command.make(
    "InspectRef",
    { args: { ref: Renderer.Ref } },
    ({ ref }) =>
      Effect.gen(function*() {
        const found = yield* ReactRefs.lookup(ref)
        lookedUp = Option.getOrUndefined(found)
      })
  )

  const Msg = UiSchema.TaggedEnum({ Inspect: {} })
  const CustomRefApp = React.component({
    name: "CustomRefApp",
    model: Schema.Struct({}),
    message: Msg
  }).make({
    init: () => ({}),
    update: {
      Inspect: ($) => $.run(InspectRef.make({ ref: TargetInput }).pipe(Command.asNoop))
    },
    view: (h) =>
      h.element("div", {
        children: [
          h.element("input", { ref: TargetInput, "data-id": "target" }),
          h.element("button", {
            "data-action": "inspect",
            onClick: h.event(Msg.Inspect()),
            children: "Inspect"
          })
        ]
      })
  })

  const renderer = ReactDomHost.make()
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = Layer.effectDiscard(
    Effect.gen(function*() {
      yield* Renderer.mount(CustomRefApp, {}, renderer.container).pipe(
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

    const domInput = element.querySelector<HTMLInputElement>('[data-id="target"]')!
    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="inspect"]')!, true)
    expect(lookedUp).toBeInstanceOf(HTMLInputElement)
    expect(lookedUp).toBe(domInput)
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})


test("ReactRefs.lookup resolves renderer-agnostic useImperativeHandle refs on custom React components", async () => {
  interface MeterHandle {
    readonly readValue: () => number
  }

  function Meter({ value, ref }: { value: number; ref?: Ref<MeterHandle> }) {
    useImperativeHandle(ref, () => ({ readValue: () => value }), [value])
    return createElement("output", null, String(value))
  }

  const MeterRef = React.ref<MeterHandle>("Meter")
  const ReadMeter = Command.make(
    "ReadMeter",
    { args: { ref: Renderer.Ref } },
    ({ ref }) =>
      Effect.map(ReactRefs.lookup(ref as Renderer.Ref<MeterHandle>), (found) =>
        Option.match(found, {
          onNone: () => -1,
          onSome: (handle) => handle.readValue()
        })
      )
  )

  const Msg = UiSchema.TaggedEnum({
    BumpAndRead: {},
    Measured: { reading: Schema.Number }
  })

  const ImperativeApp = React.component({
    name: "ImperativeApp",
    model: Schema.Struct({ value: Schema.Number, reading: Schema.Number }),
    message: Msg
  }).make({
    init: () => ({ value: 1, reading: 0 }),
    update: {
      BumpAndRead: ($) =>
        $.evolve({ value: (n) => n + 1 }).run(
          Command.map(ReadMeter.make({ ref: MeterRef }), (reading) => Msg.Measured({ reading }))
        ),
      Measured: ($, { reading }) => $.evolve({ reading: () => reading })
    },
    view: (h, model) =>
      h.element("div", {
        children: [
          h.element(Meter, { ref: MeterRef, value: model.value }),
          h.element("button", {
            "data-action": "read",
            onClick: h.event(Msg.BumpAndRead()),
            children: "Read"
          }),
          h.element("span", { "data-reading": "true", children: String(model.reading) })
        ]
      })
  })

  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = ReactDomHost.mount(ImperativeApp, {}, element)

  try {
    await act(async () => {
      await Effect.runPromise(Layer.buildWithScope(layer, scope))
      await flush()
    })

    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="read"]')!, true)
    expect(element.querySelector('[data-reading="true"]')?.textContent).toBe("2")
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("React component taking a Component prop mounts Effect UI components via h.component with stable identity, services, refs, React Context, and Scope cleanup", async () => {
  const RouteThemeContext = createContext("light")
  const seenComponents: Array<ComponentType<any>> = []
  let pageMounted = 0
  let pageUnmounted = 0
  let settingsUnmounted = 0

  class GreetingService extends Context.Service<GreetingService, { readonly prefix: string }>()(
    "GreetingService"
  ) {}

  class LoadGreeting extends Command.Service<LoadGreeting>()("test/LoadGreeting", {
    args: { route: Schema.String },
    success: Schema.String
  }) {
    static readonly layer = this.toLayer(
      Effect.gen(function* () {
        const svc = yield* GreetingService
        return ({ route }) => Effect.succeed(`${svc.prefix}:${route}`)
      })
    )
  }

  function ThemeBadge() {
    const theme = useContext(RouteThemeContext)
    return createElement("span", { "data-theme": "true" }, theme)
  }

  function DemoRouter({
    open,
    route,
    theme,
    Component
  }: {
    readonly open: boolean
    readonly route: string
    readonly theme: string
    readonly Component: ComponentType<{ readonly route: string }>
  }) {
    seenComponents.push(Component)
    return createElement(
      RouteThemeContext.Provider,
      { value: theme },
      createElement(
        "section",
        { "data-router": "true" },
        open ? createElement(Component, { route }) : createElement("em", null, "closed")
      )
    )
  }

  const PageInput = React.ref<HTMLInputElement>("PageInput")
  const PageMsg = UiSchema.TaggedEnum({
    Increment: {},
    Load: {},
    Loaded: { greeting: Schema.String },
    FocusInput: {}
  })

  const RoutePage = React.component({
    name: "RoutePage",
    props: Schema.Struct({ route: Schema.String }),
    model: Schema.Struct({ count: Schema.Number, greeting: Schema.String }),
    message: PageMsg
  }).make({
    init: () => ({ count: 0, greeting: "" }),
    subscriptions: () => [
      Subscription.make(
        "route-page-lifecycle",
        Stream.callback<never>(() =>
          Effect.acquireRelease(
            Effect.sync(() => {
              pageMounted++
            }),
            () =>
              Effect.sync(() => {
                pageUnmounted++
              })
          )
        )
      )
    ],
    update: {
      Increment: ($) => $.evolve({ count: (n) => n + 1 }),
      Load: ($) =>
        $.run(
          LoadGreeting.make({ route: $.props.route }).pipe(
            Command.map((greeting) => PageMsg.Loaded({ greeting }))
          )
        ),
      Loaded: ($, { greeting }) => $.evolve({ greeting: () => greeting }),
      FocusInput: ($) => $.run(ReactDomCommand.Focus.make({ ref: PageInput }).pipe(Command.asNoop))
    },
    view: (h, model) =>
      h.element("div", {
        "data-page": "route",
        children: [
          h.element("span", { "data-route": "true", children: h.props.route }),
          h.element("span", { "data-count": "true", children: String(model.count) }),
          h.element("span", { "data-greeting": "true", children: model.greeting }),
          h.element(ThemeBadge),
          h.element("input", { ref: PageInput, "data-page-input": "true" }),
          h.element("button", {
            "data-action": "inc",
            onClick: h.event(PageMsg.Increment()),
            children: "+1"
          }),
          h.element("button", {
            "data-action": "load",
            onClick: h.event(PageMsg.Load()),
            children: "Load"
          }),
          h.element("button", {
            "data-action": "focus",
            onClick: h.event(PageMsg.FocusInput()),
            children: "Focus"
          })
        ]
      })
  })

  const SettingsPage = React.component({
    name: "SettingsPage",
    props: Schema.Struct({ route: Schema.String }),
    model: Schema.Struct({}),
    message: Schema.Never
  }).make({
    init: () => ({}),
    update: {},
    subscriptions: () => [
      Subscription.make(
        "settings-lifecycle",
        Stream.callback<never>(() =>
          Effect.acquireRelease(
            Effect.void,
            () =>
              Effect.sync(() => {
                settingsUnmounted++
              })
          )
        )
      )
    ],
    view: (h) => h.element("div", { "data-page": "settings", children: `settings:${h.props.route}` })
  })

  const ParentMsg = UiSchema.TaggedEnum({
    SetRoute: { route: Schema.String },
    BumpParent: {},
    SwitchToSettings: {},
    ToggleOpen: {}
  })

  const ParentApp = React.component({
    name: "RouterParentApp",
    model: Schema.Struct({
      open: Schema.Boolean,
      route: Schema.String,
      tab: Schema.Literals(["route", "settings"]),
      parentTick: Schema.Number
    }),
    message: ParentMsg
  }).make({
    init: () => ({ open: true, route: "/a", tab: "route" as const, parentTick: 0 }),
    update: {
      SetRoute: ($, { route }) => $.evolve({ route: () => route }),
      BumpParent: ($) => $.evolve({ parentTick: (n) => n + 1 }),
      SwitchToSettings: ($) => $.evolve({ tab: () => "settings" as const }),
      ToggleOpen: ($) => $.evolve({ open: (open) => !open })
    },
    view: (h, model) =>
      h.element("div", {
        children: [
          h.element("span", { "data-parent-tick": "true", children: String(model.parentTick) }),
          h.element("button", {
            "data-action": "route-b",
            onClick: h.event(ParentMsg.SetRoute({ route: "/b" })),
            children: "Go /b"
          }),
          h.element("button", {
            "data-action": "bump",
            onClick: h.event(ParentMsg.BumpParent()),
            children: "Bump"
          }),
          h.element("button", {
            "data-action": "settings",
            onClick: h.event(ParentMsg.SwitchToSettings()),
            children: "Settings"
          }),
          h.element("button", {
            "data-action": "toggle",
            onClick: h.event(ParentMsg.ToggleOpen()),
            children: "Toggle"
          }),
          h.element(DemoRouter, {
            open: model.open,
            route: model.route,
            theme: "dark",
            Component:
              model.tab === "route" ? h.component(RoutePage) : h.component(SettingsPage)
          })
        ]
      })
  })

  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = ReactDomHost.mount(ParentApp, {}, element).pipe(
    Layer.provide(
      LoadGreeting.layer.pipe(
        Layer.provide(Layer.succeed(GreetingService, { prefix: "hello" }))
      )
    )
  )

  try {
    await act(async () => {
      await Effect.runPromise(Layer.buildWithScope(layer, scope))
      await flush()
    })

    expect(element.querySelector('[data-route="true"]')?.textContent).toBe("/a")
    expect(element.querySelector('[data-count="true"]')?.textContent).toBe("0")
    expect(element.querySelector('[data-theme="true"]')?.textContent).toBe("dark")
    expect(pageMounted).toBe(1)
    expect(pageUnmounted).toBe(0)

    // Mutate child state and trigger parent re-renders + prop updates.
    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="inc"]')!, true)
    expect(element.querySelector('[data-count="true"]')?.textContent).toBe("1")

    const initialComponentRef = seenComponents[0]
    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="bump"]')!, true)
    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="route-b"]')!, true)

    // Component reference stays identical across parent re-renders and child keeps its model state.
    expect(seenComponents.length).toBeGreaterThanOrEqual(3)
    expect(seenComponents.every((ref) => ref === initialComponentRef)).toBe(true)
    expect(element.querySelector('[data-route="true"]')?.textContent).toBe("/b")
    expect(element.querySelector('[data-count="true"]')?.textContent).toBe("1")
    expect(pageMounted).toBe(1)
    expect(pageUnmounted).toBe(0)

    // Child inherits app Effect services and shared ReactHost refs.
    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="load"]')!, true)
    expect(element.querySelector('[data-greeting="true"]')?.textContent).toBe("hello:/b")

    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="focus"]')!, true)
    expect(document.activeElement).toBe(element.querySelector('[data-page-input="true"]'))

    // Swapping to a different Effect component yields a new ComponentType and closes the old Scope.
    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="settings"]')!, true)
    const settingsComponentRef = seenComponents[seenComponents.length - 1]
    expect(settingsComponentRef).not.toBe(initialComponentRef)
    expect(pageUnmounted).toBe(1)
    expect(element.querySelector('[data-page="settings"]')?.textContent).toBe("settings:/b")

    // Unmounting from inside DemoRouter closes SettingsPage's Scope.
    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="toggle"]')!, true)
    expect(settingsUnmounted).toBe(1)
    expect(element.querySelector('[data-page="settings"]')).toBeNull()
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("h.component((h, props) => ...) and React.toComponent maintain stable identity and clean up under StrictMode", async () => {
  const seenComponents: Array<ComponentType<any>> = []
  let activeSubscriptions = 0

  function StrictRouter({
    route,
    open,
    Component
  }: {
    readonly route: string
    readonly open: boolean
    readonly Component: ComponentType<{ readonly route: string }>
  }) {
    seenComponents.push(Component)
    return createElement(
      StrictMode,
      null,
      open ? createElement(Component, { route }) : null
    )
  }

  const CounterMsg = UiSchema.TaggedEnum({ Inc: {} })
  const InnerPage = React.component({
    name: "InnerPage",
    props: Schema.Struct({ label: Schema.String }),
    model: Schema.Struct({ count: Schema.Number }),
    message: CounterMsg
  }).make({
    init: () => ({ count: 0 }),
    subscriptions: () => [
      Subscription.make(
        "strict-sub",
        Stream.callback<never>(() =>
          Effect.acquireRelease(
            Effect.sync(() => {
              activeSubscriptions++
            }),
            () =>
              Effect.sync(() => {
                activeSubscriptions--
              })
          )
        )
      )
    ],
    update: {
      Inc: ($) => $.evolve({ count: (n) => n + 1 })
    },
    view: (h, model) =>
      h.element("div", {
        children: [
          h.element("span", { "data-label": "true", children: h.props.label }),
          h.element("span", { "data-count": "true", children: String(model.count) }),
          h.element("button", {
            "data-action": "inc",
            onClick: h.event(CounterMsg.Inc()),
            children: "+1"
          })
        ]
      })
  })

  // Also test module-style React.toComponent inside a nested config array.
  const InnerPageReact = React.toComponent(InnerPage)
  function RouteTable({
    routes
  }: {
    readonly routes: ReadonlyArray<{
      readonly label: string
      readonly Component: ComponentType<{ readonly label: string }>
    }>
  }) {
    return createElement(
      "div",
      { "data-table": "true" },
      ...routes.map((entry) => createElement(entry.Component, { key: entry.label, label: entry.label }))
    )
  }

  const AppMsg = UiSchema.TaggedEnum({
    ChangePrefix: {},
    Close: {}
  })

  const App = React.component({
    name: "InlineComponentApp",
    model: Schema.Struct({ prefix: Schema.String, open: Schema.Boolean }),
    message: AppMsg
  }).make({
    init: () => ({ prefix: "v1", open: true }),
    update: {
      ChangePrefix: ($) => $.evolve({ prefix: () => "v2" }),
      Close: ($) => $.evolve({ open: () => false })
    },
    view: (h, model) =>
      h.element("div", {
        children: [
          h.element("button", {
            "data-action": "prefix",
            onClick: h.event(AppMsg.ChangePrefix()),
            children: "Prefix"
          }),
          h.element("button", {
            "data-action": "close",
            onClick: h.event(AppMsg.Close()),
            children: "Close"
          }),
          h.element(StrictRouter, {
            route: "/items",
            open: model.open,
            Component: h.component((ch, props) =>
              InnerPage(ch, { props: { label: `${model.prefix}:${props.route}` } })
            )
          }),
          model.open
            ? h.element(RouteTable, {
                routes: [{ label: "table-row", Component: InnerPageReact }]
              })
            : null
        ]
      })
  })

  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = ReactDomHost.mount(App, {}, element)

  try {
    await act(async () => {
      await Effect.runPromise(Layer.buildWithScope(layer, scope))
      await flush()
    })

    // StrictMode double-invokes mount/unmount/remount, leaving 1 active sub for StrictRouter + 1 for RouteTable.
    expect(activeSubscriptions).toBe(2)
    expect(element.querySelector('[data-label="true"]')?.textContent).toBe("v1:/items")
    expect(element.querySelector('[data-table="true"] [data-label="true"]')?.textContent).toBe("table-row")

    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="inc"]')!, true)
    expect(element.querySelector('[data-count="true"]')?.textContent).toBe("1")

    const firstWrapper = seenComponents[0]
    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="prefix"]')!, true)

    // Stable wrapper identity + in-place prop update preserving InnerPage model count.
    expect(seenComponents.every((ref) => ref === firstWrapper)).toBe(true)
    expect(element.querySelector('[data-label="true"]')?.textContent).toBe("v2:/items")
    expect(element.querySelector('[data-count="true"]')?.textContent).toBe("1")
    expect(activeSubscriptions).toBe(2)

    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="close"]')!, true)
    expect(activeSubscriptions).toBe(0)
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("SSR renderToStaticMarkup renders bridged h.component and React.toComponent children without leaking Scopes", async () => {
  let openScopes = 0

  function SsrRouter({
    route,
    Component,
    Footer
  }: {
    readonly route: string
    readonly Component: ComponentType<{ readonly route: string }>
    readonly Footer: ComponentType<{ readonly label: string }>
  }) {
    return createElement(
      "main",
      null,
      createElement(Component, { route }),
      createElement(Footer, { label: "footer" })
    )
  }

  const SsrPage = React.component({
    name: "SsrPage",
    props: Schema.Struct({ route: Schema.String }),
    model: Schema.Struct({}),
    message: Schema.Never
  }).make({
    init: () => ({}),
    update: {},
    subscriptions: () => [
      Subscription.make(
        "ssr-sub",
        Stream.callback<never>(() =>
          Effect.acquireRelease(
            Effect.sync(() => {
              openScopes++
            }),
            () =>
              Effect.sync(() => {
                openScopes--
              })
          )
        )
      )
    ],
    view: (h) => h.element("article", { children: `page:${h.props.route}` })
  })

  const SsrFooter = React.component({
    name: "SsrFooter",
    props: Schema.Struct({ label: Schema.String }),
    model: Schema.Struct({}),
    message: Schema.Never
  }).make({
    init: () => ({}),
    update: {},
    view: (h) => h.element("footer", { children: `foot:${h.props.label}` })
  })

  const SsrFooterReact = React.toComponent(SsrFooter)

  const SsrApp = React.component({
    name: "SsrApp",
    model: Schema.Struct({}),
    message: Schema.Never
  }).make({
    init: () => ({}),
    update: {},
    view: (h) =>
      h.element("div", {
        children: [
          h.element(SsrRouter, {
            route: "/docs",
            Component: h.component(SsrPage),
            Footer: SsrFooterReact
          }),
          h.element(SsrRouter, {
            route: "/about",
            Component: h.component((ch, props) =>
              SsrPage(ch, { props: { route: `wrapped:${props.route}` } })
            ),
            Footer: SsrFooterReact
          })
        ]
      })
  })

  const host = ReactHost.make()
  const scope = Effect.runSync(Scope.make())
  try {
    await Effect.runPromise(
      Renderer.mount(SsrApp, {}, host.container).pipe(
        Effect.provide(host.layer),
        Effect.provideService(Scope.Scope, scope)
      )
    )
    const html = renderToStaticMarkup(createElement(host.Root))
    expect(html).toBe(
      "<div><main><article>page:/docs</article><footer>foot:footer</footer></main><main><article>page:wrapped:/about</article><footer>foot:footer</footer></main></div>"
    )
    expect(openScopes).toBe(0)
  } finally {
    await Effect.runPromise(Scope.close(scope, Exit.void))
  }
})

test("ReactRefs.withRef resolves a ref issued from root init once React commits", async () => {
  const AutoInput = React.ref<HTMLInputElement>("AutoInput")
  let focusedTag = ""

  const FocusAndReadTag = Command.make(
    "FocusAndReadTag",
    { args: { ref: Renderer.Ref } },
    ({ ref }) =>
      ReactRefs.withRef(ref, (el) => {
        const input = el as HTMLInputElement
        input.focus()
        focusedTag = input.tagName
      })
  )

  const AutoFocusApp = React.component({
    name: "AutoFocusApp",
    model: Schema.Struct({}),
    message: Schema.Never
  }).make({
    init: ($) => $.set({}).run(FocusAndReadTag.make({ ref: AutoInput }).pipe(Command.asNoop)),
    update: {},
    view: (h) => h.element("input", { ref: AutoInput, "data-auto": "true" })
  })

  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = ReactDomHost.mount(AutoFocusApp, {}, element)

  try {
    await act(async () => {
      await Effect.runPromise(Layer.buildWithScope(layer, scope))
      await flush()
    })

    const input = element.querySelector<HTMLInputElement>('[data-auto="true"]')!
    expect(focusedTag).toBe("INPUT")
    expect(document.activeElement).toBe(input)
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})
