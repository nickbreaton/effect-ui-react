// @vitest-environment happy-dom
import { it } from "@effect/vitest"
import { UiSchema } from "effect/ui"
import { Effect, Schema } from "effect"
import { expect } from "vitest"
import { React } from "../../../index"
import { ReactDomTest } from "../index"
import { screen, userEvent } from "./index"
import * as UserEvent from "./userEvent"

it("exports", () => {
  expect(Object.keys(UserEvent).sort()).toMatchInlineSnapshot(`
    [
      "userEvent",
    ]
  `)
})

const Msg = UiSchema.TaggedEnum({
  Clicked: { shift: Schema.Boolean },
  Typed: { text: Schema.String }
})

const App = React.component({
  name: "App",
  model: Schema.Struct({ clicks: Schema.Number, shift: Schema.Boolean, text: Schema.String }),
  message: Msg
}).make({
  init: () => ({ clicks: 0, shift: false, text: "" }),
  update: {
    Clicked: ($, { shift }) => ({ ...$.model, clicks: $.model.clicks + 1, shift }),
    Typed: ($, { text }) => ({ ...$.model, text })
  },
  view: (h, model) =>
    h.div(
      h.button.props({ onClick: h.event((event) => Msg.Clicked({ shift: event.shiftKey })) }).children("Add"),
      h.output(`${model.clicks} clicks${model.shift ? " with shift" : ""}`),
      h.input.props({
        value: model.text,
        onChange: h.event((event) => Msg.Typed({ text: event.currentTarget.value.toUpperCase() }))
      })
    )
})

it.effect("acts each time its Effect runs, and not before", () =>
  Effect.gen(function*() {
    yield* ReactDomTest.mount(App, {})
    const click = userEvent.click(screen.getByRole("button"))
    expect(screen.getByRole("status").textContent).toBe("0 clicks")
    yield* click
    expect(screen.getByRole("status").textContent).toBe("1 clicks")
    yield* click
    expect(screen.getByRole("status").textContent).toBe("2 clicks")
  }))

it.effect("types into a controlled input", () =>
  Effect.gen(function*() {
    yield* ReactDomTest.mount(App, {})
    const input = screen.getByRole<HTMLInputElement>("textbox")
    yield* userEvent.type(input, "abc")
    expect(input.value).toBe("ABC")
  }))

it.effect("setup shares keyboard state between calls", () =>
  Effect.gen(function*() {
    yield* ReactDomTest.mount(App, {})
    const user = userEvent.setup()
    yield* user.keyboard("{Shift>}")
    yield* user.click(screen.getByRole("button"))
    expect(screen.getByRole("status").textContent).toBe("1 clicks with shift")
    yield* user.keyboard("{/Shift}")
    yield* user.setup({ delay: null }).click(screen.getByRole("button"))
    expect(screen.getByRole("status").textContent).toBe("2 clicks")
  }))
