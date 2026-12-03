// @vitest-environment happy-dom
import "./dom/intrinsics"
import { Component, Renderer, Subscription, UiSchema } from "effect/ui"
import { Context, Effect, Exit, Layer, Schema, Scope, Stream } from "effect"
import { act, createElement, StrictMode, useState, type ComponentType } from "react"
import { createRoot } from "react-dom/client"
import { expect, test } from "vitest"
import { createBridgedEffectComponent } from "./internal/react-component-bridge"
import { React, ReactHost } from "./index"

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

type ScreenProps = { readonly id: string; readonly label: string }
type PlacementProps = { readonly Screen: ComponentType<ScreenProps>; readonly suffix: string }

function PlacementHost({ Screen, suffix }: PlacementProps) {
  const [visible, setVisible] = useState(true)
  const [count, setCount] = useState(0)
  return createElement("section", null,
    createElement("button", { id: "toggle-placement", onClick: () => setVisible(!visible) }, "toggle"),
    createElement("button", { id: "react-state", onClick: () => setCount(count + 1) }, String(count)),
    visible ? createElement(PlacementLifetime, { key: "a", id: "a", label: "A" + suffix, Screen }) : null,
    visible ? createElement(PlacementLifetime, { key: "b", id: "b", label: "B" + suffix, Screen }) : null
  )
}

function PlacementLifetime({ Screen, id, label }: Pick<PlacementProps, "Screen"> & ScreenProps) {
  const [count, setCount] = useState(0)
  return createElement("div", null,
    createElement("button", { id: `instance-${id}`, onClick: () => setCount(count + 1) }, String(count)),
    createElement(Screen, { id, label: label + (count > 0 ? "?" : "") })
  )
}

test.each([false, true].flatMap((strict) =>
  (["component", "callback", "internal"] as const).map((kind) => ({ strict, kind }))
))("placements preserve ownership and stable instances ($kind, StrictMode=$strict)", async ({ strict, kind }) => {
  class LocalService extends Context.Service<LocalService, { readonly name: string }>()("placement-test/LocalService") {}
  const activeReaders = new Set<string>()
  const observedServices: Array<string> = []
  const OwnerMessage = UiSchema.TaggedEnum({ Added: { amount: Schema.Number } })
  // A plain Effect UI owner verifies that no React-specific owner wrapper is needed.
  const Owner = Component.define({
    name: "PlacementOwner",
    model: Schema.Number,
    message: OwnerMessage,
    shares: {
      value: ({ model }) => model,
      schema: Schema.Number,
      receives: ["Added"],
      collects: { schema: Schema.String }
    }
  }).make({
    init: () => 0,
    update: ($, message) => $.model + message.amount,
    parts: (p) => ({ reports: p.collected })
  })
  const Reader = React.component({
    name: "PlacementReader",
    props: Schema.Struct({ id: Schema.String, label: Schema.String }),
    model: Schema.Number,
    message: Schema.Number,
    reads: { owner: { owner: Owner, report: (_model, props) => props.label } }
  }).make({
    init: () => 0,
    subscriptions: ($) => [Subscription.make("local-service", Stream.unwrap(
      Effect.map(LocalService, (service) => Stream.callback<never>(() => Effect.acquireRelease(
        Effect.sync(() => {
          activeReaders.add($.props.id)
          observedServices.push(service.name)
        }),
        () => Effect.sync(() => { activeReaders.delete($.props.id) })
      )))
    ))],
    update: ($, message) => $.set($.model + 1).send(Owner, OwnerMessage.Added({ amount: message })),
    view: (h, model) => h.button.props({
      id: h.props.id,
      onClick: h.event(1)
    }).children(`${h.props.label}:${model}:${h.reads.owner}`)
  })
  const BridgedReader = createBridgedEffectComponent(Reader)
  const Message = UiSchema.TaggedEnum({ Relabeled: {} })
  const Registry = React.component({
    name: "PlacementRegistry",
    model: Schema.String,
    message: Message
  }).make({
    init: () => "",
    update: { Relabeled: ($) => $.model + "!" },
    view: (h, suffix) => h.div.children(
      h.button.props({ id: "relabel", onClick: h.event(Message.Relabeled()) }).children("relabel"),
      h.el(PlacementHost).props({
        suffix: kind === "callback" ? "" : suffix,
        Screen: kind === "component" ? h.component(Reader) : kind === "internal" ? BridgedReader : h.component((ch, props: ScreenProps) => Reader(ch, {
          props: { ...props, label: props.label + suffix }
        }))
      })
    )
  })
  const LocalRegistry = Registry.pipe(Component.provide(Layer.succeed(LocalService, { name: "local" }), { local: true }))
  const App = React.component({
    name: "PlacementApp",
    model: Schema.Null,
    message: Schema.Never
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => Owner(h, {
      view: (parts) => h.div.children(
        h.span.props({ id: "reports" }).children([...parts.reports].sort().join(",")),
        LocalRegistry(h, {})
      )
    })
  })
  const host = ReactHost.make()
  const scope = Effect.runSync(Scope.make())
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  const click = async (id: string) => {
    await act(async () => { (container.querySelector(`#${id}`) as HTMLButtonElement).click() })
  }
  try {
    await act(async () => {
      await Effect.runPromise(Renderer.mount(App, {}, host.container).pipe(
        Effect.provide(host.layer), Effect.provideService(Scope.Scope, scope)
      ))
      const app = createElement(host.Root)
      root.render(strict ? createElement(StrictMode, null, app) : app)
    })
    expect(container.querySelector("#reports")?.textContent).toBe("A,B")
    expect(container.querySelector("#a")?.textContent).toBe("A:0:0")
    expect([...activeReaders].sort()).toEqual(["a", "b"])
    expect(observedServices.length).toBeGreaterThanOrEqual(2)
    expect(observedServices.every((name) => name === "local")).toBe(true)
    const initialButton = container.querySelector("#a")
    await click("a")
    expect(container.querySelector("#a")?.textContent).toBe("A:1:1")
    expect(container.querySelector("#b")?.textContent).toBe("B:0:1")
    await click("react-state")
    await click("instance-a")
    await click("relabel")
    expect(container.querySelector("#a")).toBe(initialButton)
    expect(container.querySelector("#a")?.textContent).toBe(kind === "callback" ? "A?!:1:1" : "A!?:1:1")
    expect(container.querySelector("#react-state")?.textContent).toBe("1")
    expect(container.querySelector("#instance-a")?.textContent).toBe("1")
    expect(container.querySelector("#instance-b")?.textContent).toBe("0")
    expect(container.querySelector("#reports")?.textContent).toBe(kind === "callback" ? "A?!,B!" : "A!?,B!")
    await click("toggle-placement")
    expect(container.querySelector("#a")).toBeNull()
    expect(container.querySelector("#reports")?.textContent).toBe("")
    expect(activeReaders.size).toBe(0)
    await click("toggle-placement")
    expect(container.querySelector("#a")?.textContent).toBe("A!:0:1")
    expect(container.querySelector("#reports")?.textContent).toBe("A!,B!")
    await act(async () => { await Effect.runPromise(Scope.close(scope, Exit.void)) })
    expect(container.querySelector("#a")).toBeNull()
    expect(activeReaders.size).toBe(0)
  } finally {
    await act(async () => { root.unmount(); await Effect.runPromise(Scope.close(scope, Exit.void)) })
    container.remove()
  }
})
