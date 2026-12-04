// @vitest-environment happy-dom
import { UiSchema } from "effect/ui"
import { Effect, Exit, Layer, Schema, Scope } from "effect"
import { act } from "react"
import { expect, test, vi } from "vitest"
import { React } from "../../index"
import { ReactDomHost } from "../index"
import { ReactDomServer } from "./index"

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const Msg = UiSchema.TaggedEnum({ Incremented: {} })

const Counter = React.component({
  name: "Counter",
  props: Schema.Struct({ start: Schema.Number }),
  model: Schema.Struct({ count: Schema.Number }),
  message: Msg
}).make({
  init: ($) => ({ count: $.props.start }),
  update: { Incremented: ($) => ({ count: $.model.count + 1 }) },
  view: (h, model) =>
    h.button.props({ type: "button", onClick: h.event(Msg.Incremented()) }).children(`count ${model.count}`)
})

test("renderToString output hydrates in place and becomes interactive", async () => {
  const html = await Effect.runPromise(ReactDomServer.renderToString(Counter, { start: 5 }))
  expect(html).toBe(`<button type="button">count 5</button>`)

  const element = document.createElement("div")
  element.innerHTML = html
  document.body.append(element)
  const serverButton = element.querySelector("button")!

  const errors = vi.spyOn(console, "error").mockImplementation(() => {})
  const scope = Effect.runSync(Scope.make())
  try {
    await act(() => Effect.runPromise(Layer.buildWithScope(ReactDomHost.hydrate(Counter, { start: 5 }, element), scope)))
    expect(element.querySelector("button")).toBe(serverButton)
    expect(errors).not.toHaveBeenCalled()

    await act(async () => serverButton.click())
    expect(serverButton.textContent).toBe("count 6")
  } finally {
    errors.mockRestore()
    await act(() => Effect.runPromise(Scope.close(scope, Exit.void)))
    element.remove()
  }
})
