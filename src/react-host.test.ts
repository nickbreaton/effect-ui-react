// @vitest-environment happy-dom
import { Renderer, UiSchema } from "@effect/ui"
import { BrowserHost } from "@effect/ui/html"
import { Effect, Exit, Layer, Schema, Scope } from "effect"
import { KeyValueStore } from "effect/persistence"
import { act, createElement } from "react"
import { expect, test } from "vitest"
import { DomTodoApp } from "./components/effect-ui/TodoApp"
import { ReactTodoApp } from "./components/react/TodoApp"
import { component, createReactHost } from "./package"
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
  const renderer = createReactHost()
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = Layer.effectDiscard(
    Effect.gen(function*() {
      yield* Renderer.mount(ReactTodoApp, {}, renderer.container).pipe(
        Effect.provideService(Renderer.Renderer, { host: renderer.host })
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

  const reactPanel = Layer.effectDiscard(
    Effect.gen(function*() {
      const renderer = createReactHost()
      yield* Renderer.mount(ReactTodoApp, {}, renderer.container).pipe(
        Effect.provideService(Renderer.Renderer, { host: renderer.host })
      )
      const unmount = renderer.renderInto(reactEl)
      yield* Effect.addFinalizer(() => Effect.sync(unmount))
    })
  )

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
  const App = component({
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
      h.div.children(
        h.react(CounterView, {
          count: model.count,
          onInc: h.dispatch(Msg.Inc())
        }),
        h.react(StaticPanel, {
          label: "Static",
          onPing: h.dispatch(Msg.Ping())
        })
      )
  })

  const renderer = createReactHost()
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = Layer.effectDiscard(
    Effect.gen(function*() {
      yield* Renderer.mount(App, {}, renderer.container).pipe(
        Effect.provideService(Renderer.Renderer, { host: renderer.host })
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
    const staticNode = renderer.container.children[0]!.children[1]!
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
  const { host, container } = createReactHost()
  const a = host.createElement("div")
  const b = host.createElement("span")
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
