// @vitest-environment happy-dom
import { layer } from "@effect/vitest"
import { Effect, Layer } from "effect"
import { KeyValueStore } from "effect/persistence"
import { ReactDomPlay } from "effect-ui-react/dom/testing/play"
import { HtmlLocator } from "effect/ui/html/testing"
import { TestHost } from "effect/ui/testing"
import { ShoppingListHandlersLayer } from "../../shopping-list-store"
import { ReactShoppingListApp } from "./ShoppingListApp"

const item = (name: RegExp) => HtmlLocator.role("checkbox", { name })
const items = HtmlLocator.role("checkbox")
const input = HtmlLocator.label("Add item:")
const error = HtmlLocator.role("alert")
const clearCompleted = HtmlLocator.role("button", { name: "[Clear Completed]" })

// A fresh in-memory store for each test. Its fibers run on the host's scheduler, so every step settles them.
const TestLayer = ShoppingListHandlersLayer.pipe(
  Layer.provide(KeyValueStore.layerMemory),
  Layer.provideMerge(TestHost.layer())
)

layer(TestLayer, { buildPerTest: true })("ReactShoppingListApp", (it) => {
  it.effect("shows the seeded items, none checked off", () =>
    Effect.gen(function*() {
      const play = yield* ReactDomPlay.make(ReactShoppingListApp, {})

      yield* play.expect(items).toHaveCount(4)
      yield* play.expect(HtmlLocator.role("checkbox", { checked: true })).toBeAbsent()
      yield* play.expect(clearCompleted).toBeDisabled()
    }))

  it.effect("adds an item and clears the input", () =>
    Effect.gen(function*() {
      const play = yield* ReactDomPlay.make(ReactShoppingListApp, {})

      yield* play.type(input, "Basil")
      yield* play.submit(input)

      yield* play.expect(item(/Basil/)).toExist()
      yield* play.expect(items).toHaveCount(5)
      yield* play.expect(input).toHaveValue("")
    }))

  it.effect("shows an error for an empty item until the user types", () =>
    Effect.gen(function*() {
      const play = yield* ReactDomPlay.make(ReactShoppingListApp, {})

      yield* play.submit(input)
      yield* play.expect(error).toHaveText("! Enter an item")
      yield* play.expect(items).toHaveCount(4)

      yield* play.type(input, "B")
      yield* play.expect(error).toBeAbsent()
    }))

  it.effect("checks an item off and clears it", () =>
    Effect.gen(function*() {
      const play = yield* ReactDomPlay.make(ReactShoppingListApp, {})

      yield* play.click(item(/Sauce/))
      yield* play.expect(item(/Sauce/)).toBeChecked()

      yield* play.click(clearCompleted)
      yield* play.expect(item(/Sauce/)).toBeAbsent()
      yield* play.expect(items).toHaveCount(3)
      yield* play.expect(clearCompleted).toBeDisabled()
    }))
})
