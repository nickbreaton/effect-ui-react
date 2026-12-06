// @vitest-environment happy-dom
import { act, Children, createElement, isValidElement, useState, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import { expect, test } from "vitest"
import { makeHost } from "../ReactHost"

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

test.each([true, false])("insertions preserve state, DOM nodes and refs (initially empty: %s)", async (initiallyEmpty) => {
  const { host, container, Root } = makeHost()
  const element = document.createElement("div")
  const root = createRoot(element)
  const refEvents: string[] = []
  const refs = new Map<string, (node: HTMLButtonElement | null) => void>()
  function Counter({ id }: { id: string }) {
    const [count, setCount] = useState(0)
    let ref = refs.get(id)
    if (ref === undefined) {
      ref = (node) => { refEvents.push(`${id}:${node === null ? "detach" : "attach"}`) }
      refs.set(id, ref)
    }
    return createElement("button", { ref, "data-id": id, onClick: () => setCount(count + 1) }, `${id}:${count}`)
  }
  const parent = host.createElement("div", {})
  const makeCounter = (id: string) => {
    const node = host.createElement("$react", {})
    host.setProp(node, "$component", Counter)
    host.setProp(node, "id", id)
    return node
  }
  const change = async (edit: () => void) => {
    await act(async () => { edit(); host.commit?.() })
  }
  const a = makeCounter("a")
  const b = makeCounter("b")
  const c = makeCounter("c")
  try {
    await act(async () => {
      host.insertBefore(container, parent, undefined)
      if (!initiallyEmpty) {
        for (const child of [a, b, c]) host.insertBefore(parent, child, undefined)
      }
      host.commit?.()
      root.render(createElement(Root))
    })
    if (initiallyEmpty) {
      await change(() => {
        for (const child of [a, b, c]) host.insertBefore(parent, child, undefined)
      })
    }
    const button = element.querySelector<HTMLButtonElement>('[data-id="b"]')!
    await act(async () => { button.click() })
    const attached = refEvents.slice()
    const d = makeCounter("d")
    await change(() => {
      host.insertBefore(parent, c, a)
      host.remove(a)
      host.insertBefore(parent, d, c)
    })
    expect(element.textContent).toBe("d:0c:0b:1")
    expect(element.querySelector('[data-id="b"]')).toBe(button)
    expect(refEvents).toEqual([...attached, "a:detach", "d:attach"])
    await change(() => { host.remove(c); host.remove(d) })
    expect(element.textContent).toBe("b:1")
    expect(element.querySelector("button")).toBe(button)
    const prefix = host.createText("prefix:")
    await change(() => { host.insertBefore(parent, prefix, b) })
    expect(element.textContent).toBe("prefix:b:1")
    expect(element.querySelector("button")).toBe(button)
    await change(() => { host.remove(prefix) })
    // A transient detach/reinsert within one host commit also keeps state.
    await change(() => { host.remove(b); host.insertBefore(parent, b, undefined) })
    expect(element.querySelector("button")).toBe(button)
    expect(refEvents.filter((event) => event === "b:detach")).toHaveLength(0)
    await change(() => { host.remove(b) })
    expect(element.textContent).toBe("")
    const e = makeCounter("e")
    const f = makeCounter("f")
    await change(() => {
      host.insertBefore(parent, e, undefined)
      host.insertBefore(parent, f, undefined)
    })
    expect(element.textContent).toBe("e:0f:0")
    expect(refEvents.filter((event) => event === "b:detach")).toHaveLength(1)
    await change(() => {
      host.remove(e)
      host.remove(f)
      host.insertBefore(parent, makeCounter("g"), undefined)
      host.insertBefore(parent, makeCounter("h"), undefined)
    })
    expect(element.textContent).toBe("g:0h:0")
    expect(refEvents.filter((event) => event === "e:detach")).toHaveLength(1)
  } finally {
    await act(async () => { root.unmount() })
  }
})

test("React components keep receiving their original direct children", async () => {
  const { host, container, Root } = makeHost()
  const element = document.createElement("div")
  const root = createRoot(element)
  const seen: ReactNode[][] = []
  function Inspector({ children }: { children?: ReactNode }) {
    seen.push(Children.toArray(children))
    return createElement("div", null, children)
  }
  const parent = host.createElement("$react", {})
  host.setProp(parent, "$component", Inspector)
  try {
    await act(async () => {
      host.insertBefore(container, parent, undefined)
      host.commit?.()
      root.render(createElement(Root))
    })
    await act(async () => {
      for (const label of ["a", "b"]) {
        const span = host.createElement("span", {})
        host.insertBefore(span, host.createText(label), undefined)
        host.insertBefore(parent, span, undefined)
      }
      host.commit?.()
    })
    expect(seen.at(-1)!.map((child) => isValidElement(child) ? child.type : child)).toEqual(["span", "span"])
    expect(element.textContent).toBe("ab")
  } finally {
    await act(async () => { root.unmount() })
  }
})
