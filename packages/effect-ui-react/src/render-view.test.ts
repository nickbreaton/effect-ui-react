// @vitest-environment happy-dom
import { Button } from "@base-ui/react/button"
import { Component, Mount, Renderer, View } from "@effect/ui"
import { Effect, Schema } from "effect"
import { act, createElement, Fragment, useState, type ComponentType, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, test } from "vitest"
import * as React from "./React"
import { reactEl } from "./internal/react-element"
import { renderView } from "./internal/render-view"

const el = (tag: string) => new View.ContainerBuilder<never>(tag)
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

test("converts text, holes, arrays, attributes, and nested builders", () => {
  const content = renderView(el("div").prop("className", "label").children(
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
  const content = renderView((reactEl(Label) as any).props({ value: 40 }).children("complete"))
  expect(renderToStaticMarkup(content)).toBe("<strong>40% complete</strong>")
})

test("rejects runtime-dependent content, including nested handlers", () => {
  const button = new View.ContainerBuilder<string>("button").on("onClick", "Clicked")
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
    names.map((name) => (reactEl(Counter) as any).key(name).props({ name }))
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
      output = renderView(
        h.el(Slider)
          .key("slider")
          .props({
            icon: h.render(h.span("vol")),
            renderThumb: h.render((v) => h.strong(`${v}%`))
          })
          .children(h.span("Master"))
      )
      expect(() =>
        renderView(h.button.props({ onClick: h.event(() => undefined) }))
      ).toThrow("event handlers")
      function HostSlot(_props: { Component: ComponentType<{}> }) {
        return null
      }
      expect(() =>
        renderView(h.el(HostSlot).props({ Component: h.component((ch) => ch.div) }))
      ).toThrow("without an owning ReactHost")
      return h.div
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
      output = renderView([
        h.el(MouseTracker).children((pos) => h.span(`${pos.x},${pos.y}`)),
        h.el(Box)
          .props({ icon: h.render(h.div) })
          .children(h.span)
      ])
      return h.div
    }
  })
  Demo.view(undefined, {})
  expect(renderToStaticMarkup(output)).toBe("<div><span>10,20</span></div><section><div></div><span></span></section>")
})

test("intrinsic JSX shorthands render with props, styles, data attributes, and void elements", () => {
  const Demo = React.component({
    name: "IntrinsicDemo",
    model: Schema.String,
    message: Schema.Never
  }).make({
    init: () => "world",
    update: {},
    view: (h, name) =>
      h.div
        .props({
          className: "card",
          style: { marginTop: "8px" },
          "aria-label": "Greeting",
          "data-panel": "hero"
        })
        .children(
          h.span(`Hello ${name}`),
          h.input.props({ name: "email", type: "email", readOnly: true }),
          h.meta.props({ name: "viewport", content: "width=device-width" }),
          h.hr
        )
  })

  const rendered = renderView(Demo.view("world", {}) as View.Input<never, never>)
  expect(renderToStaticMarkup(rendered)).toBe(
    '<meta name="viewport" content="width=device-width"/><div class="card" style="margin-top:8px" aria-label="Greeting" data-panel="hero"><span>Hello world</span><input type="email" readOnly="" name="email"/><hr/></div>'
  )
})

test("h.render returns a single ReactElement directly for Base UI render props and wraps multi-node content in a Fragment", () => {
  const single = renderView((reactEl("a") as any).props({ href: "/home" }))
  expect(single.type).toBe("a")
  expect(single.key).toBeNull()

  const multi = renderView(["Hello ", (reactEl("strong") as any).children("world")])
  expect(multi.type).toBe(Fragment)

  let staticMarkup = ""
  let callbackMarkup = ""
  const Demo = React.component({
    name: "BaseUiRenderProp",
    model: Schema.Void,
    message: Schema.Never
  }).make({
    init: () => undefined,
    update: {},
    view: (h) => {
      staticMarkup = renderToStaticMarkup(
        renderView(
          h.el(Button)
            .props({
              nativeButton: false,
              className: "link-btn",
              render: h.render(h.a.props({ href: "/home" }))
            })
            .children("Home")
        )
      )
      callbackMarkup = renderToStaticMarkup(
        renderView(
          h.el(Button)
            .props({
              nativeButton: false,
              disabled: true,
              render: h.render((props, state) =>
                h.a.spread(props).props({
                  href: "/locked",
                  "data-state-disabled": String(state.disabled)
                })
              )
            })
            .children(h.span("Locked"))
        )
      )
      return h.div
    }
  })

  Demo.view(undefined, {})
  expect(staticMarkup).toContain('<a href="/home"')
  expect(staticMarkup).toContain('class="link-btn"')
  expect(staticMarkup).toContain(">Home</a>")
  expect(callbackMarkup).toContain('<a ')
  expect(callbackMarkup).toContain('href="/locked"')
  expect(callbackMarkup).toContain('data-state-disabled="true"')
  expect(callbackMarkup).toContain("><span>Locked</span></a>")
})
