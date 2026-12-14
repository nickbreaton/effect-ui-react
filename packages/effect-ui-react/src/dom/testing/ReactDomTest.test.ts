// @vitest-environment happy-dom
import { screen } from "@testing-library/dom"
import { userEvent } from "@testing-library/user-event"
import { Command, Renderer, Subscription, UiSchema } from "effect/ui"
import { Cause, Context, Effect, Exit, Layer, Schema, Scope, Stream } from "effect"
import { TestClock } from "effect/testing"
import { useEffect } from "react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { React } from "../../index"
import { act } from "../../testing"
import { ReactDomCommand } from "../index"
import { ReactDomTest } from "./index"

const Greeting = React.component({
  name: "Greeting",
  props: Schema.Struct({ name: Schema.String }),
  model: Schema.Null,
  message: UiSchema.TaggedEnum({ Noop: {} })
}).make({
  init: () => null,
  update: { Noop: ($) => $.model },
  view: (h) => h.p(`Hello ${h.props.name}`)
})

// React reports missing `act` calls and unmount problems through console.error.
const consoleError = vi.spyOn(console, "error")
beforeEach(() => consoleError.mockClear())
afterEach(() => expect(consoleError).not.toHaveBeenCalled())

test("commits the first render into the document before returning", () =>
  Effect.gen(function*() {
    const app = yield* ReactDomTest.mount(Greeting, { name: "Ada" })
    expect(app.container.isConnected).toBe(true)
    expect(app.container.textContent).toBe("Hello Ada")
  }).pipe(Effect.scoped, Effect.runPromise))

test("await using keeps the app mounted until the block ends", async () => {
  const mount = ReactDomTest.mount(Greeting, { name: "Ada" })
  expect(Effect.isEffect(mount)).toBe(true)
  expect(document.body.childElementCount).toBe(0)
  {
    await using app = await mount.runPromise()
    expect(app.container.textContent).toBe("Hello Ada")
    app.root.setProps({ name: "Grace" })
    await Effect.runPromise(app.settle)
    expect(app.container.textContent).toBe("Hello Grace")
    {
      await using other = await mount.runPromise()
      expect(other.container.textContent).toBe("Hello Ada")
      expect(document.body.childElementCount).toBe(2)
    }
    expect(document.body.childElementCount).toBe(1)
    expect(app.container.isConnected).toBe(true)
  }
  expect(document.body.childElementCount).toBe(0)
})

test("unmounts and removes its element when the scope closes, even after a failure", async () => {
  let mounted = 0
  const Probe = () => {
    useEffect(() => {
      mounted++
      return () => {
        mounted--
      }
    }, [])
    return null
  }
  const App = React.component({
    name: "App",
    model: Schema.Null,
    message: UiSchema.TaggedEnum({ Noop: {} })
  }).make({
    init: () => null,
    update: { Noop: ($) => $.model },
    view: (h) => h.el(Probe)
  })

  const exit = await Effect.gen(function*() {
    yield* ReactDomTest.mount(App, {})
    expect(mounted).toBe(1)
    expect(document.body.childElementCount).toBe(1)
    return yield* Effect.fail("test failed")
  }).pipe(Effect.scoped, Effect.runPromiseExit)

  expect(exit).toEqual(Exit.fail("test failed"))
  expect(mounted).toBe(0)
  expect(document.body.childElementCount).toBe(0)

  const failingTest = async () => {
    await using app = await ReactDomTest.mount(App, {}).runPromise()
    expect(app.container.isConnected).toBe(true)
    expect(mounted).toBe(1)
    throw new Error("test failed")
  }
  await expect(failingTest()).rejects.toThrow("test failed")
  expect(mounted).toBe(0)
  expect(document.body.childElementCount).toBe(0)
})

test("keeps separate mounts apart and unmounts each with its own scope", () =>
  Effect.gen(function*() {
    const scope = yield* Scope.make()
    const first = yield* ReactDomTest.mount(Greeting, { name: "Ada" }).pipe(Scope.provide(scope))
    const second = yield* ReactDomTest.mount(Greeting, { name: "Grace" })

    yield* Scope.close(scope, Exit.void)
    expect(first.container.isConnected).toBe(false)
    expect(first.container.textContent).toBe("")
    expect(second.container.textContent).toBe("Hello Grace")
  }).pipe(Effect.scoped, Effect.runPromise))

test("cleans up after a first render that throws", async () => {
  const Broken = (): never => {
    throw new Error("broken")
  }
  const App = React.component({ name: "App", model: Schema.Null, message: UiSchema.TaggedEnum({ Noop: {} }) }).make({
    init: () => null,
    update: { Noop: ($) => $.model },
    view: (h) => h.el(Broken)
  })
  await expect(ReactDomTest.mount(App, {}).pipe(Effect.scoped, Effect.runPromise)).rejects.toThrow("broken")
  expect(document.body.childElementCount).toBe(0)
  await expect(ReactDomTest.mount(App, {}).runPromise()).rejects.toThrow("broken")
  expect(document.body.childElementCount).toBe(0)
  consoleError.mockClear()
})

test("says when there is no DOM", async () => {
  vi.stubGlobal("document", undefined)
  const exit = await ReactDomTest.mount(Greeting, { name: "Ada" }).pipe(Effect.scoped, Effect.runPromiseExit)
  vi.unstubAllGlobals()
  expect(Exit.isFailure(exit) && Cause.pretty(exit.cause)).toContain("ReactDomTest needs a DOM")
})

test("gives the component services from the test's context", () => {
  class Names extends Context.Service<Names, { readonly current: string }>()("test/Names") {}
  const Msg = UiSchema.TaggedEnum({ Loaded: { name: Schema.String } })
  class Load extends Command.Service<Load>()("test/Load", { args: {}, success: Msg }) {
    static readonly layer = this.toLayer(
      Effect.map(Names, ({ current }) => () => Effect.succeed(Msg.Loaded({ name: current })))
    )
  }
  const App = React.component({ name: "App", model: Schema.String, message: Msg }).make({
    init: ($) => $.set("").run(Load.make({})),
    update: { Loaded: (_, { name }) => name },
    view: (h, name) => h.p(name)
  })

  const mount = ReactDomTest.mount(App, {})
  if (false) {
    // @ts-expect-error The plain Promise runner cannot supply Load.
    mount.runPromise()
  }
  return Effect.gen(function*() {
    const app = yield* mount
    expect(app.container.textContent).toBe("Ada")
  }).pipe(
    Effect.scoped,
    Effect.provide(Load.layer.pipe(Layer.provide(Layer.succeed(Names, { current: "Ada" })))),
    Effect.runPromise
  )
})

test("works with Testing Library directly, in act", () => {
  const Msg = UiSchema.TaggedEnum({ Typed: { text: Schema.String } })
  const App = React.component({ name: "App", model: Schema.String, message: Msg }).make({
    init: () => "",
    update: { Typed: (_, { text }) => text.toUpperCase() },
    view: (h, text) =>
      h.input.props({ value: text, onChange: h.event((event) => Msg.Typed({ text: event.currentTarget.value })) })
  })
  return Effect.gen(function*() {
    yield* ReactDomTest.mount(App, {})
    const input = screen.getByRole<HTMLInputElement>("textbox")
    yield* act(() => userEvent.type(input, "abc"))
    expect(input.value).toBe("ABC")
  }).pipe(Effect.scoped, Effect.runPromise)
})

test("settle commits a sent message, and new props", () => {
  const Msg = UiSchema.TaggedEnum({ Incremented: {} })
  const Counter = React.component({
    name: "Counter",
    props: Schema.Struct({ label: Schema.String }),
    model: Schema.Number,
    message: Msg
  }).make({
    init: () => 0,
    update: { Incremented: ($) => $.model + 1 },
    view: (h, count) =>
      h.button.props({ onClick: h.event(Msg.Incremented()) }).children(`${h.props.label}: ${count}`)
  })

  return Effect.gen(function*() {
    const app = yield* ReactDomTest.mount(Counter, { label: "Count" })
    app.root.send(Msg.Incremented())
    expect(app.container.textContent).toBe("Count: 0")
    yield* app.settle
    expect(app.container.textContent).toBe("Count: 1")

    app.root.setProps({ label: "Total" })
    yield* app.settle
    expect(app.container.textContent).toBe("Total: 1")

    const button = app.container.querySelector("button")!
    act(() => button.click())
    yield* app.settle
    expect(button.textContent).toBe("Total: 2")
  }).pipe(Effect.scoped, Effect.runPromise)
})

test("settle commits what a Command sends after waiting for a commit", () => {
  const Msg = UiSchema.TaggedEnum({ Opened: {}, Focused: {} })
  const input = Renderer.ref<HTMLInputElement>("input")
  const App = React.component({
    name: "App",
    model: Schema.Struct({ open: Schema.Boolean, focused: Schema.Boolean }),
    message: Msg
  }).make({
    init: () => ({ open: false, focused: false }),
    update: {
      Opened: ($) => $.evolve({ open: true }).run(ReactDomCommand.focus(input, () => Msg.Focused())),
      Focused: ($) => $.evolve({ focused: true })
    },
    view: (h, model) => h.div(h.p(model.focused ? "focused" : "idle"), model.open ? h.input.ref(input) : null)
  })

  return Effect.gen(function*() {
    const app = yield* ReactDomTest.mount(App, {})
    app.root.send(Msg.Opened())
    yield* app.settle
    expect(document.activeElement).toBe(app.container.querySelector("input"))
    expect(app.container.textContent).toBe("focused")
  }).pipe(Effect.scoped, Effect.runPromise)
})

test("settle commits updates from moving the TestClock", () => {
  const Msg = UiSchema.TaggedEnum({ Ticked: {} })
  const Timer = React.component({ name: "Timer", model: Schema.Number, message: Msg }).make({
    init: () => 0,
    update: { Ticked: ($) => $.model + 1 },
    view: (h, count) => h.p(`${count}`),
    subscriptions: () => [
      Subscription.make("tick", Stream.tick("1 second").pipe(Stream.drop(1), Stream.as(Msg.Ticked())))
    ]
  })

  return Effect.gen(function*() {
    const app = yield* ReactDomTest.mount(Timer, {})
    expect(app.container.textContent).toBe("0")
    yield* TestClock.adjust("3 seconds")
    yield* app.settle
    expect(app.container.textContent).toBe("3")
  }).pipe(Effect.scoped, Effect.provide(TestClock.layer()), Effect.runPromise)
})
