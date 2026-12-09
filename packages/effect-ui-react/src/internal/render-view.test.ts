// @vitest-environment happy-dom
import { Button } from "@base-ui/react/button"
import { Component, Mount, Renderer, View } from "effect/ui"
import { Effect, Schema } from "effect"
import { act, createElement, forwardRef, Fragment, useState, type ComponentType, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import { createPortal } from "react-dom"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, test } from "vitest"
import * as React from "../React"
import { createIntrinsicRoot, reactEl, renderProp } from "./react-element"
import { renderView } from "./render-view"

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

test("renders a styled component with circular metadata and circular prop data", () => {
  const Styled = forwardRef<HTMLDivElement, { config: object }>(({ config }, ref) => {
    expect(config).toBe(circular)
    return createElement("div", { ref }, "styled")
  })
  Object.assign(Styled, { __emotion_real: Styled })
  const circular: Record<string, unknown> = {}
  circular.self = circular
  const content = renderView((reactEl(Styled) as any).props({ config: circular }))
  expect(renderToStaticMarkup(content)).toBe("<div>styled</div>")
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
              render: h.render((props, state) => {
                const { ref, children, ...rest } = props
                const link = h.a.props({
                  ...rest,
                  href: "/locked",
                  "data-state-disabled": String(state.disabled)
                }).children(children)
                return ref == null ? link : link.ref(ref)
              })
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

// Children accept React content and Effect views.
test.each([
  ["number", (): number => 42, "42"],
  ["bigint", (): bigint => 42n, "42"],
  ["boolean", (): boolean => true, ""],
  ["iterable", () => new Set(["first", "second"]), "firstsecond"],
  ["Effect children", () => el("em").children("child"), "<em>child</em>"],
  ["Effect text node", () => View.text("text"), "text"],
  ["Effect element node", () => View.build(el("em"), ["built"]), "<em>built</em>"],
  ["callable intrinsic", () => createIntrinsicRoot("em"), "<em></em>"],
  ["static render marker", () => renderProp(el("em").children("static")), "<em>static</em>"],
  ["callback", () => (value: string) => el("em").children(value), "<em>callback</em>"],
  ["number callback", () => (): number => 42, "42"],
  ["callback marker", () => renderProp((value: string) => el("em").children(value)), "<em>callback</em>"],
  ["React element", () => createElement("em", null, "react"), "<em>react</em>"],
  ["mixed React array", () => [createElement("em", { key: "r" }, "react"), " tail", null], "<em>react</em> tail"],
  ["React numbers among Effect views", () => [42, el("strong").children(" items")], "42<strong> items</strong>"],
  ["iterables among Effect views", () => [new Set(["first", "second"]), el("em").children("effect")], "firstsecond<em>effect</em>"],
  [
    "React elements among Effect views",
    () => [createElement("em", { key: "r" }, "react", createElement("b", null, "!")), el("strong").children("effect"), " tail"],
    "<em>react<b>!</b></em><strong>effect</strong> tail"
  ],
  ["holes", () => [false, undefined, null, "text"], "text"]
] as const)("normalizes %s through children", (_name, makeChild, expected) => {
  function Frame({ children }: { children?: ReactNode | ((value: string) => ReactNode) }) {
    return createElement("section", null, typeof children === "function" ? children("callback") : children)
  }
  const base = reactEl(Frame) as any
  expect(renderToStaticMarkup(renderView(base.children(makeChild())))).toBe(`<section>${expected}</section>`)
  expect(renderToStaticMarkup(renderView(base))).toBe("<section></section>")
})

test("forwards React portals and promised children through children", async () => {
  const container = document.createElement("div")
  const portalTarget = document.createElement("div")
  const root = createRoot(container)
  const base = reactEl("section") as any
  try {
    await act(async () => {
      root.render(renderView(base.children(createPortal("portal", portalTarget))))
    })
    expect(portalTarget.textContent).toBe("portal")

    await act(async () => {
      root.render(renderView(base.children(Promise.resolve("resolved"))))
    })
    expect(container.textContent).toBe("resolved")
    expect(portalTarget.textContent).toBe("")
  } finally {
    await act(async () => root.unmount())
  }
})

test("nested marker resolution copies only changed prop containers", () => {
  const untouched = Object.freeze({ label: "unchanged" })
  const date = new Date(0)
  const reactElement = createElement("i", null, "native")
  const marker = renderProp(el("strong").children("resolved"))
  const entry = Object.freeze({ icon: marker, untouched })
  const entries = Object.freeze([entry])
  const config = Object.freeze({ entries, untouched, date, reactElement })
  let received: typeof config | undefined
  function Inspect(props: { config: typeof config }) {
    received = props.config
    return props.config.entries[0].icon
  }
  expect(renderToStaticMarkup(renderView((reactEl(Inspect) as any).props({ config })))).toBe("<strong>resolved</strong>")
  expect(received).not.toBe(config)
  expect(received!.entries).not.toBe(entries)
  expect(received!.entries[0]).not.toBe(entry)
  expect(received!.entries[0].untouched).toBe(untouched)
  expect(received!.untouched).toBe(untouched)
  expect(received!.date).toBe(date)
  expect(received!.reactElement).toBe(reactElement)
  expect(config.entries[0].icon).toBe(marker)
})

test("dynamic renderView dispatches strictly through the parent binding's opaque $renderDispatch handler", () => {
  const opaqueHandler = (call: () => unknown) => call()
  const dispatched: Array<{ readonly event: string; readonly handler: unknown; readonly message: unknown }> = []
  const parentBinding: Renderer.Events = {
    handlers: { $renderDispatch: opaqueHandler },
    options: {},
    dispatch: (event, handler, payload, onMessage) => {
      expect(event).toBe("$renderDispatch")
      expect(handler).toBe(opaqueHandler)
      const message = (handler as (call: () => unknown) => unknown)(payload as () => unknown)
      if (message === undefined) return false
      onMessage?.({})
      dispatched.push({ event, handler, message })
      return true
    }
  }

  const button = new View.ContainerBuilder<string>("button").on(
    "onClick",
    (args: ReadonlyArray<{ readonly allow: boolean }>) => (args[0]?.allow ? "Clicked" : undefined),
    { preventDefault: true }
  )
  const rendered = renderView(button, {
    getBinding: () => parentBinding,
    dispatchMessage: () => {}
  })
  const onClick = (rendered.props as { onClick: (event: { allow: boolean; preventDefault: () => void }) => void }).onClick

  let prevented = 0
  onClick({ allow: false, preventDefault: () => { prevented++ } })
  expect(dispatched).toEqual([])
  expect(prevented).toBe(0)

  onClick({ allow: true, preventDefault: () => { prevented++ } })
  expect(dispatched).toEqual([{ event: "$renderDispatch", handler: opaqueHandler, message: "Clicked" }])
  expect(prevented).toBe(1)
})
