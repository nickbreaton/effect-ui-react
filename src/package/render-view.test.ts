// @vitest-environment happy-dom
import { Component, Mount, Renderer, View } from "@effect/ui"
import { Effect, Schema } from "effect"
import { act, createElement, useState, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, test } from "vitest"
import * as React from "./React"
import { reactElement } from "./react-element"
import { renderView } from "./render-view"

const el = (tag: string) => new View.ContainerBuilder<never>(tag)
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

test("converts text, holes, arrays, attributes, and nested builders", () => {
  const content = renderView(el("div").attr("class", "label").children(
    "Progress: ", el("strong").children("40%"), false, null, undefined,
    [el("span").attr("data-unit", "percent").children(" complete")]
  ))
  expect(renderToStaticMarkup(content)).toBe(
    '<div class="label">Progress: <strong>40%</strong><span data-unit="percent"> complete</span></div>'
  )
  expect(renderToStaticMarkup(renderView(["Hello", false, " world"]))).toBe("Hello world")
  expect(renderToStaticMarkup(renderView(null))).toBe("")
})

test("can return an ordinary React component and preserve its children prop", () => {
  function Label({ value, children }: { value: number; children?: ReactNode }) {
    return createElement("strong", null, value, "% ", children)
  }
  const content = renderView(reactElement(Label, { value: 40, children: "complete" }))
  expect(renderToStaticMarkup(content)).toBe("<strong>40% complete</strong>")
})

test("rejects runtime-dependent content, including nested handlers", () => {
  const button = new View.ContainerBuilder<string>("button").on("click", "Clicked")
  expect(() => renderView(new View.ContainerBuilder<string>("div").children(button)))
    .toThrow("event handlers")
  expect(() => renderView(el("button").ref(Renderer.ref("button"))))
    .toThrow("refs or onMount")
  const mount = Mount.make("RenderViewMount", {}, () => Effect.succeed(Component.noop))
  expect(() => renderView(el("div").onMount(mount())))
    .toThrow("refs or onMount")
  expect(() => renderView({ _tag: "Outlet", name: "body" })).toThrow("slot outlets")
})

test("preserves React component state when keyed pure views reorder", async () => {
  function Counter({ name }: { name: string }) {
    const [count, setCount] = useState(0)
    return createElement("button", { onClick: () => setCount((n) => n + 1) }, name, ": ", count)
  }
  const element = document.createElement("div")
  const root = createRoot(element)
  const render = (names: string[]) => root.render(renderView(
    names.map((name) => reactElement(Counter, { key: name, name }))
  ))
  try {
    await act(async () => { render(["A", "B"]) })
    const first = element.querySelector("button")!
    await act(async () => { first.click() })
    expect(first.textContent).toBe("A: 1")
    await act(async () => { render(["B", "A"]) })
    expect(element.querySelectorAll("button")[0].textContent).toBe("B: 0")
    expect(element.querySelectorAll("button")[1]).toBe(first)
    expect(first.textContent).toBe("A: 1")
  } finally {
    await act(async () => { root.unmount() })
  }
})

test("h.render supports static views and render-prop callbacks without modifying upstream builders", () => {
  let output: ReactNode
  const Demo = React.component({ name: "RenderHelper", model: Schema.Void, message: Schema.Never }).make({
    init: () => undefined,
    update: {},
    view: (h) => {
      function Slider({ icon, renderThumb, children }: {
        icon?: ReactNode
        renderThumb?: (v: number) => ReactNode
        children?: ReactNode
      }) {
        return createElement("div", null, icon, renderThumb?.(42), children)
      }
      output = h.render(
        h.react(Slider, {
          key: "slider",
          icon: h.render(h.span({ children: "vol" })),
          renderThumb: h.render((v) => h.strong({ children: `${v}%` })),
          children: h.span({ children: "Master" })
        })
      )
      expect(() => h.render(h.button({ onClick: h.dispatch(() => undefined) }))).toThrow("event handlers")
      return h.div()
    }
  })
  Demo.view(undefined, {})
  expect(renderToStaticMarkup(output)).toBe("<div><span>vol</span><strong>42%</strong><span>Master</span></div>")
  expect("toReactElement" in View.ContainerBuilder.prototype).toBe(false)
})

test("function-as-child children callbacks work directly and intrinsic elements render as nodes", () => {
  let output: ReactNode
  const Demo = React.component({ name: "FunctionChildren", model: Schema.Void, message: Schema.Never }).make({
    init: () => undefined,
    update: {},
    view: (h) => {
      function MouseTracker({ children }: { children: (pos: { x: number; y: number }) => ReactNode }) {
        return createElement("div", null, children({ x: 10, y: 20 }))
      }
      function Box({ icon, children }: { icon?: ReactNode; children?: ReactNode }) {
        return createElement("section", null, icon, children)
      }
      output = h.render([
        h.react(MouseTracker, {
          children: (pos) => h.span({ children: `${pos.x},${pos.y}` })
        }),
        h.react(Box, {
          icon: h.render(h.div()),
          children: h.span()
        })
      ])
      return h.div()
    }
  })
  Demo.view(undefined, {})
  expect(renderToStaticMarkup(output)).toBe("<div><span>10,20</span></div><section><div></div><span></span></section>")
})

test("React.component resolves JSX intrinsic tags via Proxy using top-level React props", () => {
  const ProxyDemo = React.component({
    name: "ProxyDemo",
    model: Schema.String,
    message: Schema.Never
  }).make({
    init: () => "world",
    update: {},
    view: (h, name) =>
      h.div({
        className: "card",
        style: { marginTop: "8px" },
        children: [
          h.span({ children: `Hello ${name}` }),
          h.hr()
        ]
      })
  })

  const rendered = renderView(ProxyDemo.view("world", {}))
  expect(renderToStaticMarkup(rendered)).toBe(
    '<div class="card" style="margin-top:8px"><span>Hello world</span><hr/></div>'
  )
})
