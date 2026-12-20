// @vitest-environment happy-dom
import { it } from "@effect/vitest"
import { queries } from "@testing-library/dom"
import { UiSchema } from "effect/ui"
import { Cause, Effect, Exit, Fiber, Schema } from "effect"
import { expect } from "vitest"
import { React } from "../../../index"
import { ReactDomTest } from "../index"
import { screen, within, type Screen } from "./index"
import * as ScreenModule from "./screen"

it("exports", () => {
  expect(Object.keys(ScreenModule).sort()).toMatchInlineSnapshot(`
    [
      "screen",
      "within",
    ]
  `)
})

const Msg = UiSchema.TaggedEnum({ Loaded: { items: Schema.Array(Schema.String) } })

const App = React.component({ name: "App", model: Schema.Array(Schema.String), message: Msg }).make({
  init: () => [],
  update: { Loaded: (_, { items }) => items },
  view: (h, items) => h.div(h.h1("Items"), ...items.map((item) => h.p.key(item).children(item)))
})

it.effect("get and query look once, and find waits for a later render", () =>
  Effect.gen(function*() {
    const app = yield* ReactDomTest.mount(App, {})
    expect(screen.getByRole("heading").textContent).toBe("Items")
    expect(screen.queryByText("One")).toBeNull()

    const pending = yield* Effect.forkScoped(screen.findByText<HTMLParagraphElement>("One"), { startImmediately: true })
    app.root.send(Msg.Loaded({ items: ["One", "Two"] }))
    yield* app.settle
    const one: HTMLParagraphElement = yield* Fiber.join(pending)
    expect(one.textContent).toBe("One")
    expect(yield* screen.findAllByText(/One|Two/)).toHaveLength(2)
  }))

it.effect("a find that times out is a defect with Testing Library's message", () =>
  Effect.gen(function*() {
    const exit = yield* Effect.exit(screen.findByText("Missing", {}, { timeout: 20 }))
    expect(Exit.isFailure(exit) && Cause.hasDies(exit.cause)).toBe(true)
    expect(Exit.isFailure(exit) && Cause.pretty(exit.cause)).toContain("Unable to find an element with the text: Missing")
  }))

it("wraps every find query Testing Library has", () => {
  const names = Object.keys(queries).filter((name) => name.startsWith("find")).sort()
  const typed: Record<Extract<keyof Screen, `find${string}`>, true> = {
    findAllByAltText: true,
    findAllByDisplayValue: true,
    findAllByLabelText: true,
    findAllByPlaceholderText: true,
    findAllByRole: true,
    findAllByTestId: true,
    findAllByText: true,
    findAllByTitle: true,
    findByAltText: true,
    findByDisplayValue: true,
    findByLabelText: true,
    findByPlaceholderText: true,
    findByRole: true,
    findByTestId: true,
    findByText: true,
    findByTitle: true
  }
  expect(Object.keys(typed).sort()).toEqual(names)
})

it.effect("scopes synchronous and asynchronous queries to one mount", () =>
  Effect.gen(function*() {
    const first = yield* ReactDomTest.mount(App, {})
    yield* ReactDomTest.mount(App, {})
    const scoped = within(first.container)
    expect(screen.getAllByRole("heading")).toHaveLength(2)
    expect(scoped.getByRole("heading")).toBe(first.container.querySelector("h1"))
    expect(scoped.queryByText("Missing")).toBeNull()
    const heading: HTMLHeadingElement = yield* scoped.findByRole<HTMLHeadingElement>("heading")
    expect(heading).toBe(scoped.getByText("Items"))
    expect(yield* scoped.findAllByText("Items")).toHaveLength(1)
  }))
