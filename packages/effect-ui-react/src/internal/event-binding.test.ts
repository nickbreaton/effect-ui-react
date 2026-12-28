// @vitest-environment happy-dom
import "../dom/intrinsics"
import { it } from "@effect/vitest"
import { Component, Mount, UiSchema } from "effect/ui"
import * as View from "effect/ui/View"
import { Effect, Schema } from "effect"
import { act, createElement, isValidElement, useState, type ReactElement, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import { expect, test } from "vitest"
import { ReactDomTest } from "../dom/testing/index"
import { React } from "../index"
import { makeInternalHost } from "./host"
import { eventHandler, reactEl, renderProp } from "./react-element"

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

test("retained handlers read fresh bindings, stop after removal and work after reinsertion", async () => {
  const { host, container, Root } = makeInternalHost()
  const element = document.createElement("div")
  const root = createRoot(element)
  const parent = host.createElement("div", {})
  const button = host.createElement("button", {})
  const calls: string[] = []
  const bind = (label: string) => host.setEvents(button,
    { onClick: () => { calls.push(label) } },
    (_event, handler, payload) => {
      if (typeof handler === "function") handler(payload)
      return true
    },
    {}
  )
  try {
    bind("first")
    host.insertBefore(parent, button, undefined)
    host.insertBefore(container, parent, undefined)
    await act(async () => { host.commit?.(); root.render(createElement(Root)) })
    if (!isValidElement<{ onClick: () => void }>(button.cached)) throw new Error("Expected a button")
    const retainedHandler = button.cached.props.onClick
    retainedHandler()
    expect(calls).toEqual(["first"])
    bind("second")
    await act(async () => { host.commit?.() })
    retainedHandler()
    expect(calls).toEqual(["first", "second"])
    expect(button.cached.props.onClick).toBe(retainedHandler)
    await act(async () => { host.remove(parent); host.commit?.() })
    retainedHandler()
    expect(calls).toEqual(["first", "second"])
    // Binding changes while detached must not reactivate retained callbacks.
    bind("third")
    retainedHandler()
    expect(calls).toEqual(["first", "second"])
    await act(async () => { host.insertBefore(container, parent, undefined); host.commit?.() })
    retainedHandler()
    expect(calls).toEqual(["first", "second", "third"])
    expect(button.cached.props.onClick).toBe(retainedHandler)
  } finally {
    await act(async () => { root.unmount() })
  }
})

test("events inside a render callback dispatch only handlers the renderer gave the host", async () => {
  const { host, container, Root } = makeInternalHost()
  const element = document.createElement("div")
  document.body.append(element)
  const root = createRoot(element)
  const Slot = ({ render }: { render: (label: string) => ReactElement }) => render("go")
  const view = View.toNode((reactEl(Slot) as any).props({
    render: renderProp((label: string) => (reactEl("button") as any)
      .props({ onClick: eventHandler((event: Event) => `${event.type}:${label}`, { preventDefault: true }) })
      .children(label))
  })) as View.Element<string>
  const slot = host.createElement(view.tag, view.props)
  for (const name in view.props) host.setProp(slot, name, view.props[name])
  const given = new Set<unknown>(Object.values(view.handlers))
  const sent: Array<unknown> = []
  host.setEvents(slot, view.handlers, (event, handler, payload, onMessage) => {
    expect(given.has(handler)).toBe(true)
    const message = (handler as (payload: unknown) => unknown)(payload)
    onMessage?.({})
    sent.push([event, message])
    return true
  }, view.eventOptions)
  host.insertBefore(container, slot, undefined)
  try {
    await act(async () => { host.commit?.(); root.render(createElement(Root)) })
    const click = new MouseEvent("click", { bubbles: true, cancelable: true })
    await act(async () => { element.querySelector("button")!.dispatchEvent(click) })
    expect(sent).toEqual([["onClick", "click:go"]])
    expect(click.defaultPrevented).toBe(true)
  } finally {
    await act(async () => { root.unmount() })
    element.remove()
  }
})

// Content with `onMount` runs through an Effect component of its own.
it.effect.each([false, true])("events inside a render callback stop once its element is gone (onMount: %s)", (mounts) => {
  let renderItem: (() => ReactNode) | undefined
  const Register = (props: { readonly renderItem: () => ReactNode }) => {
    renderItem = props.renderItem
    return null
  }
  function Outside({ children }: { readonly children?: ReactNode }) {
    const [node, setNode] = useState<ReactNode>(null)
    return createElement("div", null,
      createElement("button", { id: "show", onClick: () => setNode(renderItem!()) }),
      node,
      children
    )
  }
  const Idle = Mount.make("Idle", {}, (_node: HTMLElement) => Effect.succeed(Component.noop))
  const Message = UiSchema.TaggedEnum({ Clicked: {}, Hidden: {} })
  const App = React.component({
    name: "App",
    model: Schema.Struct({ clicks: Schema.Number, shown: Schema.Boolean }),
    message: Message
  }).make({
    init: () => ({ clicks: 0, shown: true }),
    update: {
      Clicked: ($) => $.evolve({ clicks: $.model.clicks + 1 }),
      Hidden: ($) => $.evolve({ shown: false })
    },
    view: (h, model) =>
      h.div(
        h.output(String(model.clicks)),
        h.el(Outside).children(
          model.shown
            ? h.el(Register).props({
                renderItem: h.render(() => {
                  const item = h.button.props({ id: "item", onClick: h.event(Message.Clicked()) })
                  return mounts ? item.onMount(Idle()) : item
                })
              })
            : null
        )
      )
  })
  return Effect.gen(function* () {
    const app = yield* ReactDomTest.mount(App, {})
    const click = (id: string) =>
      Effect.promise(() => act(async () => { app.container.querySelector<HTMLElement>(id)!.click() }))
    const clicks = () => app.container.querySelector("output")!.textContent
    yield* click("#show")
    yield* click("#item")
    expect(clicks()).toBe("1")
    app.root.send(Message.Hidden())
    yield* app.settle
    yield* click("#item")
    expect(clicks()).toBe("1")
  })
})
