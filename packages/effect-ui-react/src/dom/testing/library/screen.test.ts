// @vitest-environment happy-dom
import { queries } from "@testing-library/dom"
import { Command, UiSchema } from "effect/ui"
import { Cause, Effect, Exit, Schema } from "effect"
import { expect, test } from "vitest"
import { React } from "../../../index"
import { ReactDomTest } from "../index"
import { screen, type Screen } from "./index"

const Msg = UiSchema.TaggedEnum({ Loaded: { items: Schema.Array(Schema.String) } })

class Load extends Command.Service<Load>()("test/Load", { args: {}, success: Msg }) {
  static readonly layer = this.toLayer(() =>
    Effect.delay(Effect.succeed(Msg.Loaded({ items: ["One", "Two"] })), "30 millis")
  )
}

const App = React.component({ name: "App", model: Schema.Array(Schema.String), message: Msg }).make({
  init: ($) => $.set([]).run(Load.make({})),
  update: { Loaded: (_, { items }) => items },
  view: (h, items) => h.div(h.h1("Items"), ...items.map((item) => h.p.key(item).children(item)))
})

test("get and query look once, and find waits for a later render", () =>
  Effect.gen(function*() {
    yield* ReactDomTest.mount(App, {})
    expect(screen.getByRole("heading").textContent).toBe("Items")
    expect(screen.queryByText("One")).toBeNull()

    const one: HTMLParagraphElement = yield* screen.findByText<HTMLParagraphElement>("One")
    expect(one.textContent).toBe("One")
    expect(yield* screen.findAllByText(/One|Two/)).toHaveLength(2)
  }).pipe(Effect.scoped, Effect.provide(Load.layer), Effect.runPromise))

test("a find that times out is a defect with Testing Library's message", async () => {
  const exit = await Effect.runPromiseExit(screen.findByText("Missing", {}, { timeout: 20 }))
  expect(Exit.isFailure(exit) && Cause.hasDies(exit.cause)).toBe(true)
  expect(Exit.isFailure(exit) && Cause.pretty(exit.cause)).toContain("Unable to find an element with the text: Missing")
})

test("wraps every find query Testing Library has", () => {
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
