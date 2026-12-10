// @vitest-environment happy-dom
import { Component, UiSchema, View } from "effect/ui"
import { Effect, Layer, Schema } from "effect"
import { act, createElement, Suspense, type ComponentType } from "react"
import { createRoot } from "react-dom/client"
import { expect, test } from "vitest"
import { React, ReactHost } from "./index.js"
import { ReactDomHost } from "./dom/index.js"
import { ReactDomServer } from "./dom/server/index.js"

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const flush = () => new Promise((resolve) => setTimeout(resolve, 10))

const Message = UiSchema.TaggedEnum({ Incremented: {} })
const CounterLogic = Component.define({
  name: "SharedCounter",
  props: Schema.Struct({ start: Schema.Number }),
  model: Schema.Struct({ count: Schema.Number }),
  message: Message
}).logic({
  init: ($) => ({ count: $.props.start }),
  update: { Incremented: ($) => $.evolve({ count: n => n + 1 }) }
})

test("shared logic renders through a React view without redefining initialization or updates", async () => {
  const Counter = React.component(CounterLogic).make({
    view: (h, model) => h.button.props({ onClick: h.event(Message.Incremented()) }).children(`Count: ${model.count}`)
  })
  const html = await Effect.runPromise(ReactDomServer.renderToString(Counter, { start: 4 }))
  expect(html).toBe("<button>Count: 4</button>")
  expect(Counter.definition.name).toBe("SharedCounter")
})

test("host fields and messages extend shared logic and shared handlers run before host handlers", async () => {
  const HostMessage = UiSchema.TaggedEnum({ ToggledEnabled: {} })
  const Counter = React.component(CounterLogic, {
    model: Schema.Struct({ enabled: Schema.Boolean, lastCount: Schema.Number }),
    message: HostMessage
  }).make({
    init: () => ({ enabled: true, lastCount: -1 }),
    update: {
      Incremented: ($) => $.evolve({ lastCount: $.model.count }),
      ToggledEnabled: ($) => $.evolve({ enabled: !$.model.enabled })
    },
    view: (h, model) => h.div.children(
      h.button.props({ onClick: h.event(Message.Incremented()) }).children(`Count: ${model.count}`),
      h.button.props({ onClick: h.event(HostMessage.ToggledEnabled()) }).children(`Enabled: ${model.enabled}`),
      h.span.children(`Last: ${model.lastCount}`)
    )
  })
  expect(Schema.is(Counter.message)(HostMessage.ToggledEnabled())).toBe(true)
  const EmbeddedCounter = ReactDomHost.toReactComponent(Counter, () => "counter", Layer.empty)
  const element = document.createElement("div")
  document.body.append(element)
  const root = createRoot(element)
  try {
    await act(async () => {
      root.render(createElement(Suspense, null, createElement(EmbeddedCounter, { start: 4 })))
      await flush()
    })
    expect(element.textContent).toBe("Count: 4Enabled: trueLast: -1")
    await act(async () => { element.querySelectorAll("button")[0]!.click() })
    expect(element.textContent).toBe("Count: 5Enabled: trueLast: 5")
    await act(async () => { element.querySelectorAll("button")[1]!.click() })
    expect(element.textContent).toBe("Count: 5Enabled: falseLast: 5")
    await act(async () => { element.querySelectorAll("button")[0]!.click() })
    expect(element.textContent).toBe("Count: 6Enabled: falseLast: 6")
  } finally {
    await act(async () => { root.unmount() })
    element.remove()
  }
})

test("a React view of shared logic owns children placed through React component props", async () => {
  function Slot({ Component }: { Component: ComponentType }) {
    return createElement(Component)
  }
  const Child = React.component({ name: "PlacedCounter", model: Schema.Number, message: Message }).make({
    init: () => 0,
    update: { Incremented: ($) => $.model + 1 },
    view: (h, model) => h.button.props({ onClick: h.event(Message.Incremented()) }).children(`Child: ${model}`)
  })
  const Parent = React.component(CounterLogic).make({
    view: (h) => h.el(Slot).props({ Component: h.component(Child) })
  })
  const EmbeddedParent = ReactHost.toReactComponent(Parent, () => "parent", Layer.empty)
  const element = document.createElement("div")
  document.body.append(element)
  const root = createRoot(element)
  try {
    await act(async () => {
      root.render(createElement(Suspense, null, createElement(EmbeddedParent, { start: 0 })))
      await flush()
    })
    expect(element.textContent).toBe("Child: 0")
    await act(async () => { element.querySelector("button")!.click() })
    expect(element.textContent).toBe("Child: 1")
  } finally {
    await act(async () => { root.unmount() })
    element.remove()
  }
  expect(CounterLogic.definition.reads).toBeUndefined()
})

test("onPropsChange runs shared logic before host fallback on React.component", async () => {
  const LogicMessage = UiSchema.TaggedEnum({ SyncedStart: { start: Schema.Number } })
  const HostMessage = UiSchema.TaggedEnum({ SyncedLabel: { label: Schema.String } })
  const order: Array<string> = []
  const Logic = Component.define({
    name: "HostedPropsLogic",
    props: Schema.Struct({ start: Schema.Number, label: Schema.String }),
    model: Schema.Struct({ count: Schema.Number }),
    message: LogicMessage
  }).logic({
    init: ($) => ({ count: $.props.start }),
    onPropsChange: (props, previous) => {
      order.push("logic")
      return props.start === previous.start ? undefined : LogicMessage.SyncedStart({ start: props.start })
    },
    update: {
      SyncedStart: (_, { start }) => ({ count: start })
    }
  })
  const Hosted = React.component(Logic, {
    model: Schema.Struct({ banner: Schema.String }),
    message: HostMessage
  }).make({
    init: ($) => ({ banner: $.props.label }),
    onPropsChange: (props, previous) => {
      order.push("host")
      return props.label === previous.label ? undefined : HostMessage.SyncedLabel({ label: props.label })
    },
    update: {
      SyncedLabel: ($, { label }) => $.evolve({ banner: () => label })
    },
    view: (h, model) => h.span.children(`${model.banner}:${model.count}`)
  })
  const Embedded = ReactDomHost.toReactComponent(Hosted, () => "hosted-props", Layer.empty)
  const element = document.createElement("div")
  document.body.append(element)
  const root = createRoot(element)
  try {
    await act(async () => {
      root.render(createElement(Suspense, null, createElement(Embedded, { start: 1, label: "init" })))
      await flush()
    })
    expect(element.textContent).toBe("init:1")
    expect(order).toEqual([])

    // Logic handles `start` change, so host `onPropsChange` is skipped.
    await act(async () => {
      root.render(createElement(Suspense, null, createElement(Embedded, { start: 5, label: "ignored" })))
    })
    expect(element.textContent).toBe("init:5")
    expect(order).toEqual(["logic"])

    // Logic returns undefined when `start` is unchanged, falling through to host `onPropsChange`.
    await act(async () => {
      root.render(createElement(Suspense, null, createElement(Embedded, { start: 5, label: "updated" })))
    })
    expect(element.textContent).toBe("updated:5")
    expect(order).toEqual(["logic", "logic", "host"])
  } finally {
    await act(async () => { root.unmount() })
    element.remove()
  }
})

test("static h.event stores message values directly without closure wrapping", () => {
  const msg = Message.Incremented()
  const Comp = React.component({
    name: "DirectEvent",
    model: Schema.Null,
    message: Message
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => h.button.prop("onClick", h.event(msg)).children("Go")
  })
  const root = Comp.view(null, {}) as View.Element<unknown>
  const button = root.children[0] as View.Element<unknown>
  expect(button.handlers.onClick).toBe(msg)
})
