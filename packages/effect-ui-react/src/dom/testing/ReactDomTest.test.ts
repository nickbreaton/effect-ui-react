// @vitest-environment happy-dom
import { Command, UiSchema } from "effect/ui"
import { Context, Effect, Exit, Layer, Schema, Scope } from "effect"
import { useEffect } from "react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { React } from "../../index"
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

  return Effect.gen(function*() {
    const app = yield* ReactDomTest.mount(App, {})
    expect(app.container.textContent).toBe("Ada")
  }).pipe(
    Effect.scoped,
    Effect.provide(Load.layer.pipe(Layer.provide(Layer.succeed(Names, { current: "Ada" })))),
    Effect.runPromise
  )
})

test("leaves the caller's act environment as it was", () =>
  Effect.gen(function*() {
    const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean | undefined }
    const before = environment.IS_REACT_ACT_ENVIRONMENT
    yield* Effect.scoped(ReactDomTest.mount(Greeting, { name: "Ada" }))
    expect(environment.IS_REACT_ACT_ENVIRONMENT).toBe(before)
  }).pipe(Effect.runPromise))
