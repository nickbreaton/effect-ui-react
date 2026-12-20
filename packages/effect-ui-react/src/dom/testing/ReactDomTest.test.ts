// @vitest-environment happy-dom
import { it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as Schema from "effect/Schema"
import * as Scope from "effect/Scope"
import * as Renderer from "effect/ui/Renderer"
import * as UiSchema from "effect/ui/UiSchema"
import { expect, vi } from "vitest"
import { React } from "../../index"
import { ReactDomCommand } from "../index"
import { ReactDomTest } from "./index"

it("exports", () => {
  expect(Object.keys(ReactDomTest).sort()).toMatchInlineSnapshot(`
    [
      "mount",
    ]
  `)
})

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

it.effect("unmounts and removes the container when the scope fails", () =>
  Effect.gen(function*() {
    const scope = yield* Scope.make()
    const { container } = yield* ReactDomTest.mount(Greeting, { name: "Ada" }).pipe(Scope.provide(scope))
    expect(container.isConnected).toBe(true)
    expect(container.textContent).toBe("Hello Ada")
    yield* Scope.close(scope, Exit.fail("failed"))
    expect(container.isConnected).toBe(false)
    expect(container.textContent).toBe("")
  }))

it.effect("settle commits what a Command sends after waiting for a commit", () => {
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
  })
})

const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }

it.effect("warns about updates outside act until the last mount closes", () =>
  Effect.gen(function*() {
    const parent = yield* Effect.scope
    const first = yield* Scope.fork(parent)
    const second = yield* Scope.fork(parent)
    const errors = vi.spyOn(console, "error").mockImplementation(() => {})
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", false)
    try {
      yield* ReactDomTest.mount(Greeting, { name: "Ada" }).pipe(Scope.provide(first))
      const app = yield* ReactDomTest.mount(Greeting, { name: "Grace" }).pipe(Scope.provide(second))
      yield* Scope.close(first, Exit.void)
      expect(errors).not.toHaveBeenCalled()
      app.root.setProps({ name: "Lin" })
      yield* Effect.yieldNow
      expect(errors.mock.calls[0]?.[0]).toContain("not wrapped in act")
      yield* Scope.close(second, Exit.void)
      expect(environment.IS_REACT_ACT_ENVIRONMENT).toBe(false)
    } finally {
      errors.mockRestore()
      vi.unstubAllGlobals()
    }
  }))

it.effect("restores the act environment when the first render fails", () =>
  Effect.gen(function*() {
    const before = environment.IS_REACT_ACT_ENVIRONMENT
    const Broken = React.component({
      name: "Broken",
      model: Schema.Null,
      message: UiSchema.TaggedEnum({ Noop: {} })
    }).make({
      init: () => null,
      update: { Noop: () => null },
      view: (h) => h.el(() => { throw new Error("broken") })
    })
    const exit = yield* Effect.exit(Effect.scoped(ReactDomTest.mount(Broken, {})))
    expect(Exit.isFailure(exit)).toBe(true)
    expect(environment.IS_REACT_ACT_ENVIRONMENT).toBe(before)
  }))
