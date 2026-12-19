// @vitest-environment happy-dom
import { UiSchema } from "effect/ui"
import { Effect, Exit, Layer, Schema, Scope } from "effect"
import { act, createElement, Suspense } from "react"
import { hydrateRoot } from "react-dom/client"
import { renderToString as renderReactToString } from "react-dom/server"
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

test("a made component shows its Suspense fallback on the server and renders on the client after hydration", async () => {
  const EmbeddedCounter = ReactDomHost.toReactComponent(Counter, Layer.empty)
  const page = createElement(
    "main",
    null,
    createElement("h1", null, "Existing app"),
    createElement(Suspense, { fallback: createElement("p", null, "Loading") }, createElement(EmbeddedCounter, { start: 5 }))
  )

  const html = renderReactToString(page)
  expect(html).toContain("<h1>Existing app</h1>")
  expect(html).toContain("<p>Loading</p>")
  expect(html).not.toContain("<button")

  const element = document.createElement("div")
  element.innerHTML = html
  document.body.append(element)
  const heading = element.querySelector("h1")!

  const errors = vi.spyOn(console, "error").mockImplementation(() => {})
  const recoverable: Array<string> = []
  let reactRoot: ReturnType<typeof hydrateRoot> | undefined
  try {
    await act(async () => {
      reactRoot = hydrateRoot(element, page, {
        onRecoverableError: (error) => { recoverable.push(String(error)) }
      })
      await new Promise((resolve) => setTimeout(resolve, 10))
    })
    expect(element.querySelector("h1")).toBe(heading)
    expect(element.querySelector("button")?.textContent).toBe("count 5")

    await act(async () => element.querySelector("button")!.click())
    expect(element.querySelector("button")?.textContent).toBe("count 6")
    // React reports the server's client-only boundary as recoverable and renders it on the client.
    expect(recoverable).toHaveLength(1)
    expect(recoverable[0]).toContain("<Counter /> renders only on the client")
    expect(errors).not.toHaveBeenCalled()
  } finally {
    errors.mockRestore()
    await act(async () => reactRoot?.unmount())
    element.remove()
  }
})

test("exports", () => {
  expect(Object.keys(ReactDomServer).sort()).toMatchInlineSnapshot(`
    [
      "renderToString",
    ]
  `)
})
