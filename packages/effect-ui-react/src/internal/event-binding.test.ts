// @vitest-environment happy-dom
import { act, createElement, isValidElement } from "react"
import { createRoot } from "react-dom/client"
import { expect, test } from "vitest"
import { makeInternalHost } from "./host"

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
