// @vitest-environment happy-dom
import { expect, layer } from "@effect/vitest"
import { Effect, Layer } from "effect"
import { KeyValueStore } from "effect/persistence"
import { ReactDomTest } from "effect-ui-react/dom/testing"
import { screen, userEvent } from "effect-ui-react/dom/testing/library"
import { ShoppingListHandlersLayer } from "../../shopping-list-store"
import { ReactShoppingListApp } from "./ShoppingListApp"

const item = (name: RegExp) => screen.getByRole("checkbox", { name })
const items = () => screen.getAllByRole("checkbox")
const input = () => screen.getByLabelText<HTMLInputElement>("Add item:")
const clearCompleted = () => screen.getByRole<HTMLButtonElement>("button", { name: "[Clear Completed]" })

// A fresh in-memory store for each test.
const TestLayer = ShoppingListHandlersLayer.pipe(Layer.provide(KeyValueStore.layerMemory))

layer(TestLayer, { buildPerTest: true })("ReactShoppingListApp", (it) => {
  it.effect("shows the seeded items, none checked off", () =>
    Effect.gen(function*() {
      yield* ReactDomTest.mount(ReactShoppingListApp, {})

      expect(items()).toHaveLength(4)
      expect(screen.queryByRole("checkbox", { checked: true })).toBeNull()
      expect(clearCompleted().disabled).toBe(true)
    }))

  it.effect("adds an item and clears the input", () =>
    Effect.gen(function*() {
      yield* ReactDomTest.mount(ReactShoppingListApp, {})

      yield* userEvent.type(input(), "Basil{Enter}")

      expect(item(/Basil/)).toBeDefined()
      expect(items()).toHaveLength(5)
      expect(input().value).toBe("")
    }))

  it.effect("shows an error for an empty item until the user types", () =>
    Effect.gen(function*() {
      yield* ReactDomTest.mount(ReactShoppingListApp, {})

      yield* userEvent.type(input(), "{Enter}")
      expect(screen.getByRole("alert").textContent).toBe("! Enter an item")
      expect(items()).toHaveLength(4)

      yield* userEvent.type(input(), "B")
      expect(screen.queryByRole("alert")).toBeNull()
    }))

  it.effect("checks an item off and clears it", () =>
    Effect.gen(function*() {
      yield* ReactDomTest.mount(ReactShoppingListApp, {})

      yield* userEvent.click(item(/Sauce/))
      expect(screen.getByRole("checkbox", { checked: true })).toBe(item(/Sauce/))

      yield* userEvent.click(clearCompleted())
      expect(screen.queryByRole("checkbox", { name: /Sauce/ })).toBeNull()
      expect(items()).toHaveLength(3)
      expect(clearCompleted().disabled).toBe(true)
    }))
})
