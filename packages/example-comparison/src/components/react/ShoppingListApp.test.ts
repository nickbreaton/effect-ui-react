// @vitest-environment happy-dom
import { Renderer } from "effect/ui"
import { Effect, Exit, Layer, Scope } from "effect"
import { KeyValueStore } from "effect/persistence"
import { act } from "react"
import { expect, test } from "vitest"
import { ReactDomHost } from "effect-ui-react/dom"
import { ReactShoppingListApp } from "./ShoppingListApp"
import { ShoppingListHandlersLayer } from "../../shopping-list-store"

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const flush = () => new Promise((resolve) => setTimeout(resolve, 10))

const testShoppingListLayer = () => ShoppingListHandlersLayer.pipe(Layer.provide(KeyValueStore.layerMemory))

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

async function verifyShoppingListPanel(root: HTMLElement, isReact: boolean) {
  const label = root.querySelector("label")!
  const input = root.querySelector<HTMLInputElement>('input[type="text"]')!
  expect(label.textContent).toBe("Add item:")
  expect(input).not.toBeNull()
  expect(input.id).not.toBe("")
  expect(label.htmlFor).toBe(input.id)
  expect(input.placeholder).toBe("...")

  expect(rowTexts(root)).toEqual([
    "- [ ] Sauce",
    "- [ ] Cheese",
    "- [ ] Dough",
    "- [ ] Pineapple"
  ])

  const checkboxes = () => Array.from(root.querySelectorAll<HTMLElement>('[role="checkbox"]'))
  expect(checkboxes().map((el) => el.getAttribute("aria-checked"))).toEqual(["false", "false", "false", "false"])

  const clearButton = Array.from(root.querySelectorAll("button")).find(
    (b) => b.textContent === "[Clear Completed]"
  )!
  expect(clearButton.disabled).toBe(true)

  // Submitting an empty item shows validation alert (Field.Validity on React, field.error on Effect UI).
  expect(root.querySelector('[role="alert"]')).toBeNull()
  await submitForm(root.querySelector("form")!, isReact)
  expect(root.querySelector('[role="alert"]')?.textContent).toBe("! Enter an item")
  expect(input.getAttribute("aria-invalid")).toBe("true")

  // Typing clears the validation alert and submits the new item.
  await setInputValue(input, "Basil", isReact)
  expect(root.querySelector('[role="alert"]')).toBeNull()
  expect(input.value).toBe("Basil")
  await submitForm(root.querySelector("form")!, isReact)
  expect(input.value).toBe("")
  expect(rowTexts(root)).toEqual([
    "- [ ] Sauce",
    "- [ ] Cheese",
    "- [ ] Dough",
    "- [ ] Pineapple",
    "- [ ] Basil"
  ])

  // Click the first row to check it off.
  const firstRowLabel = root.querySelectorAll<HTMLElement>("li label")[0]!
  await clickElement(firstRowLabel, isReact)
  expect(rowTexts(root)).toEqual([
    "- [x] Sauce",
    "- [ ] Cheese",
    "- [ ] Dough",
    "- [ ] Pineapple",
    "- [ ] Basil"
  ])
  expect(checkboxes().map((el) => el.getAttribute("aria-checked"))).toEqual(["true", "false", "false", "false", "false"])

  // Clear completed removes checked rows and disables the button.
  expect(clearButton.disabled).toBe(false)
  await clickElement(clearButton, isReact)
  expect(rowTexts(root)).toEqual(["- [ ] Cheese", "- [ ] Dough", "- [ ] Pineapple", "- [ ] Basil"])
  expect(clearButton.disabled).toBe(true)
}

test("React renderer panel (Base UI) supports full shopping list workflow", async () => {
  const renderer = ReactDomHost.makeHost()
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = Layer.effectDiscard(
    Effect.gen(function*() {
      yield* Renderer.mount(ReactShoppingListApp, {}, renderer.container).pipe(
        Effect.provide(renderer.layer)
      )
      const unmount = renderer.renderInto(element)
      yield* Effect.addFinalizer(() => Effect.sync(unmount))
    })
  ).pipe(Layer.provide(testShoppingListLayer()))

  try {
    await act(async () => {
      await Effect.runPromise(Layer.buildWithScope(layer, scope))
      await flush()
    })

    await verifyShoppingListPanel(element, true)
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
  expect(renderer.container.children).toHaveLength(0)
})
