// @vitest-environment happy-dom
import { BrowserHost } from "effect/ui/html"
import { Effect, Exit, Layer, Scope } from "effect"
import { KeyValueStore } from "effect/persistence"
import { act } from "react"
import { expect, test } from "vitest"
import { ReactDomHost } from "effect-ui-react/dom"
import { DomTodoApp } from "./components/effect-ui/TodoApp"
import { ReactTodoApp } from "./components/react/TodoApp"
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
