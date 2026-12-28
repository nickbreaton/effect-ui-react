// @vitest-environment happy-dom
import "../dom/intrinsics"
import { it } from "@effect/vitest"
import { Component, Subscription, UiSchema, View } from "effect/ui"
import { Context, Effect, Exit, Layer, Schema, Scope, Stream } from "effect"
import {
  act,
  createContext,
  createElement,
  StrictMode,
  useContext,
  useState,
  type ComponentType,
  type ReactNode
} from "react"
import { createRoot } from "react-dom/client"
import { expect, test } from "vitest"
import { isPlacementOutlet, makeBoundaryView } from "./child-placement"
import { wrapHelper } from "./wrap-helper"
import { ReactDomTest } from "../dom/testing/index"
import { React, ReactHost } from "../index"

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
  (["component", "callback"] as const).map((kind) => ({ strict, kind }))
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
    reads: { owner: { provider: Owner, report: (_model, props) => props.label } }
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
        Screen: kind === "component" ? h.component(Reader) : h.component((ch, props: ScreenProps) => Reader(ch, {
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
  const scope = Effect.runSync(Scope.make())
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  const click = async (id: string) => {
    await act(async () => { (container.querySelector(`#${id}`) as HTMLButtonElement).click() })
  }
  try {
    await act(async () => {
      await Effect.runPromise(
        ReactHost.mountEffect(App, {}, (app) => {
          root.render(strict ? createElement(StrictMode, null, app) : app)
        }).pipe(Scope.provide(scope))
      )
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

const flush = () => new Promise((resolve) => setTimeout(resolve, 10))

function ReactSlotHost(props: {
  readonly screen?: ComponentType<{}>
  readonly renderItem?: (id: string) => ReactNode
}) {
  return createElement(
    "div",
    { "data-react-slot": "true" },
    props.screen !== undefined ? createElement(props.screen) : null,
    props.renderItem !== undefined ? props.renderItem("row-1") : null
  )
}

test("user-defined shares owner preserves reads and $.send across h.component and h.render boundaries", async () => {
  const UserMsg = UiSchema.TaggedEnum({
    Renamed: { name: Schema.String }
  })

  const UserProvider = React.component({
    name: "UserProvider",
    props: Schema.Struct({
      initialName: Schema.String
    }),
    model: Schema.Struct({
      name: Schema.String
    }),
    message: UserMsg,
    shares: {
      value: ({ model }) => ({ name: model.name }),
      schema: Schema.Struct({ name: Schema.String }),
      receives: ["Renamed"]
    }
  }).make({
    init: ($) => ({ name: $.props.initialName }),
    update: {
      Renamed: ($, { name }) => $.evolve({ name: () => name })
    }
  })

  const RowReader = React.component({
    name: "RowReader",
    props: Schema.Struct({ id: Schema.String }),
    model: Schema.Null,
    message: Schema.Never,
    reads: { user: UserProvider }
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => h.span.props({ "data-row": h.props.id }).children(`row:${h.reads.user.name}`)
  })

  const ScreenMsg = UiSchema.TaggedEnum({
    ClickedRename: {}
  })

  const BridgedProfileScreen = React.component({
    name: "BridgedProfileScreen",
    model: Schema.Null,
    message: ScreenMsg,
    reads: { user: UserProvider }
  }).make({
    init: () => null,
    update: {
      ClickedRename: ($) => $.send(UserProvider, UserMsg.Renamed({ name: "Alice" }))
    },
    view: (h) =>
      h.div.children(
        h.span.props({ "data-screen-user": "true" }).children(`screen:${h.reads.user.name}`),
        h.button
          .props({ "data-rename-btn": "true" })
          .props({ onClick: h.event(ScreenMsg.ClickedRename()) })
          .children("Rename"),
        h.el(ReactSlotHost).props({
          renderItem: h.render((id: string) => RowReader(h, { props: { id } }))
        })
      )
  })

  const DirectBadge = React.component({
    name: "DirectBadge",
    model: Schema.Null,
    message: Schema.Never,
    reads: { user: UserProvider }
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => h.span.props({ "data-direct-user": "true" }).children(`direct:${h.reads.user.name}`)
  })

  const App = React.component({
    name: "BridgeOwnershipApp",
    model: Schema.Null,
    message: Schema.Never
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      UserProvider(h, {
        props: { initialName: "Nick" },
        view: () =>
          h.div.children(
            DirectBadge(h, {}),
            h.el(ReactSlotHost).props({ screen: h.component(BridgedProfileScreen) })
          )
      })
  })

  const scope = Effect.runSync(Scope.make())
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)

  try {
    await act(async () => {
      await Effect.runPromise(
        ReactHost.mountEffect(App, {}, (element) => {
          root.render(element)
        }).pipe(Scope.provide(scope))
      )
      await flush()
    })

    expect(container.querySelector("[data-direct-user='true']")?.textContent).toBe("direct:Nick")
    expect(container.querySelector("[data-screen-user='true']")?.textContent).toBe("screen:Nick")
    expect(container.querySelector("[data-row='row-1']")?.textContent).toBe("row:Nick")

    const button = container.querySelector("[data-rename-btn='true']") as HTMLButtonElement | null
    expect(button).not.toBeNull()

    await act(async () => {
      button!.click()
      await flush()
    })

    expect(container.querySelector("[data-direct-user='true']")?.textContent).toBe("direct:Alice")
    expect(container.querySelector("[data-screen-user='true']")?.textContent).toBe("screen:Alice")
    expect(container.querySelector("[data-row='row-1']")?.textContent).toBe("row:Alice")
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
      root.unmount()
    })
    container.remove()
  }
})

test("nested user-defined shares owner overrides its bridged subtree without affecting siblings", async () => {
  const TenantProvider = React.component({
    name: "TenantProvider",
    props: Schema.Struct({
      tenant: Schema.optional(Schema.String)
    }),
    model: Schema.Null,
    message: Schema.Never,
    shares: {
      value: ({ props, reads }) => props.tenant ?? reads.parent ?? "default",
      schema: Schema.String
    },
    reads: { parent: { provider: "self", optional: true } }
  }).make({
    init: () => null,
    update: ($) => $.model
  })

  const TenantLabel = React.component({
    name: "TenantLabel",
    props: Schema.Struct({ id: Schema.String }),
    model: Schema.Null,
    message: Schema.Never,
    reads: { tenant: TenantProvider }
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => h.span.props({ "data-tenant": h.props.id }).children(h.reads.tenant)
  })

  const InnerBridged = React.component({
    name: "InnerBridged",
    model: Schema.Null,
    message: Schema.Never,
    reads: { tenant: TenantProvider }
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => TenantLabel(h, { props: { id: "inner-bridged" } })
  })

  const OuterBridged = React.component({
    name: "OuterBridged",
    model: Schema.Null,
    message: Schema.Never,
    reads: { tenant: TenantProvider }
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => TenantLabel(h, { props: { id: "outer-bridged" } })
  })

  const App = React.component({
    name: "NestedTenantApp",
    model: Schema.Null,
    message: Schema.Never
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      TenantProvider(h, {
        props: { tenant: "acme" },
        view: () =>
          h.div.children(
            h.el(ReactSlotHost).props({ screen: h.component(OuterBridged) }),
            TenantProvider(h, {
              props: { tenant: "beta" },
              view: () => h.el(ReactSlotHost).props({ screen: h.component(InnerBridged) })
            })
          )
      })
  })

  const scope = Effect.runSync(Scope.make())
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)

  try {
    await act(async () => {
      await Effect.runPromise(
        ReactHost.mountEffect(App, {}, (element) => {
          root.render(element)
        }).pipe(Scope.provide(scope))
      )
      await flush()
    })

    expect(container.querySelector("[data-tenant='outer-bridged']")?.textContent).toBe("acme")
    expect(container.querySelector("[data-tenant='inner-bridged']")?.textContent).toBe("beta")
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
      root.unmount()
    })
    container.remove()
  }
})

test("onPropsChange fires when a React host updates props on a bridged h.component without remounting", async () => {
  type Props = { readonly value: string; readonly count: number }
  function PropDriver({ Screen }: { readonly Screen: ComponentType<Props> }) {
    const [value, setValue] = useState("first")
    const [count, setCount] = useState(0)
    return createElement("div", null,
      createElement("button", { id: "bump-count", onClick: () => setCount((n) => n + 1) }, "count"),
      createElement("button", { id: "change-value", onClick: () => setValue("second") }, "value"),
      createElement(Screen, { value, count })
    )
  }

  const ChildMsg = UiSchema.TaggedEnum({
    Edited: { draft: Schema.String },
    ValueReset: { value: Schema.String }
  })
  const Child = React.component({
    name: "BridgedPropsChild",
    props: Schema.Struct({ value: Schema.String, count: Schema.Number }),
    model: Schema.Struct({ draft: Schema.String }),
    message: ChildMsg
  }).make({
    init: ($) => ({ draft: $.props.value }),
    onPropsChange: (props, previous) =>
      props.value === previous.value ? undefined : ChildMsg.ValueReset({ value: props.value }),
    update: {
      Edited: (_, { draft }) => ({ draft }),
      ValueReset: (_, { value }) => ({ draft: value })
    },
    view: (h, model) => h.div.children(
      h.button.props({ id: "edit-draft", onClick: h.event(ChildMsg.Edited({ draft: "custom" })) }).children("edit"),
      h.span.props({ id: "bridged-draft" }).children(`${model.draft}:${h.props.count}`)
    )
  })
  const App = React.component({
    name: "BridgedPropsApp",
    model: Schema.Null,
    message: Schema.Never
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => h.el(PropDriver).props({ Screen: h.component(Child) })
  })

  const scope = Effect.runSync(Scope.make())
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  try {
    await act(async () => {
      await Effect.runPromise(
        ReactHost.mountEffect(App, {}, (element) => {
          root.render(element)
        }).pipe(Scope.provide(scope))
      )
    })
    const span = container.querySelector("#bridged-draft")
    expect(span?.textContent).toBe("first:0")

    await act(async () => { (container.querySelector("#edit-draft") as HTMLButtonElement).click() })
    expect(container.querySelector("#bridged-draft")?.textContent).toBe("custom:0")

    await act(async () => { (container.querySelector("#bump-count") as HTMLButtonElement).click() })
    expect(container.querySelector("#bridged-draft")).toBe(span)
    expect(container.querySelector("#bridged-draft")?.textContent).toBe("custom:1")

    await act(async () => { (container.querySelector("#change-value") as HTMLButtonElement).click() })
    expect(container.querySelector("#bridged-draft")).toBe(span)
    expect(container.querySelector("#bridged-draft")?.textContent).toBe("second:1")
  } finally {
    await act(async () => {
      root.unmount()
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    container.remove()
  }
})

test("boundaryView skips descending into cached lazy subtrees without scoped children", () => {
  const leafChildren: ReadonlyArray<View.Node<never>> = [View.text("row")]
  let leafReads = 0
  const leaf: View.Element<never> = {
    _tag: "Element",
    tag: "td",
    elementKey: undefined,
    attrs: {},
    props: {},
    handlers: {},
    eventOptions: {},
    refKey: undefined,
    mount: undefined,
    children: leafChildren
  }
  Object.defineProperty(leaf, "children", {
    enumerable: true,
    get() {
      leafReads++
      return leafChildren
    }
  })
  const cachedRow: View.Element<never> = {
    _tag: "Element",
    tag: "tr",
    elementKey: "1",
    attrs: {},
    props: {},
    handlers: {},
    eventOptions: {},
    refKey: undefined,
    mount: undefined,
    children: [leaf]
  }

  const helper = {
    id: (name: string) => `lazy-test-${name}`
  } as unknown as View.Helper<never, unknown>
  const boundaryView = makeBoundaryView("LazySkip")
  const lazyCandidates = new Set<View.Element<any, any>>([cachedRow])

  const first = View.toNode(boundaryView(helper, cachedRow, lazyCandidates)) as View.Element<never>
  expect(first.children[0]).toBe(cachedRow)
  expect(leafReads).toBe(1)

  leafReads = 0
  const second = View.toNode(boundaryView(helper, cachedRow, lazyCandidates)) as View.Element<never>
  expect(second.children[0]).toBe(cachedRow)
  expect(leafReads).toBe(0)

  // Clearing lazy candidates drops the owner's cached set so subsequent renders scan again.
  boundaryView(helper, View.text("empty"), undefined)
  leafReads = 0
  boundaryView(helper, cachedRow, lazyCandidates)
  expect(leafReads).toBe(1)
})

const Label = React.component({
  name: "Label",
  props: Schema.Struct({ text: Schema.String }),
  model: Schema.Null,
  message: Schema.Never
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => h.span.props({ "data-label": "true" }).children(h.props.text)
})

// A headless provider and a component that shows its shared value.
const Tenant = Component.define({
  name: "Tenant",
  props: Schema.Struct({ name: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
  shares: { value: ({ props }) => props.name, schema: Schema.String }
}).make({ init: () => null, update: ($) => $.model, parts: () => ({}) })
const TenantLabel = React.component({
  name: "TenantLabel",
  model: Schema.Null,
  message: Schema.Never,
  reads: { tenant: Tenant }
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => h.span.props({ "data-label": "true" }).children(h.reads.tenant)
})

const Show = ({ Item }: { readonly Item: ComponentType }) => createElement(Item)

// Keeps showing the last screen it was given, as exit animations do.
function Exiting({ Screen }: { readonly Screen?: ComponentType<{ readonly text: string }> | undefined }) {
  const [last, setLast] = useState(() => Screen)
  if (Screen !== undefined && Screen !== last) setLast(() => Screen)
  const [done, setDone] = useState(false)
  return createElement("div", null,
    createElement("button", { onClick: () => setDone(true) }),
    last === undefined || done ? null : createElement(last, { text: Screen === undefined ? "leaving" : "shown" })
  )
}

const labels = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("[data-label]"), (label) => label.textContent)

it.effect("mounting, updating and unmounting a placed child never renders its owner again", () => {
  function Counted({ Item }: { readonly Item: ComponentType<{ readonly text: string }> }) {
    const [count, setCount] = useState(1)
    return createElement("div", null,
      createElement("button", { id: "more", onClick: () => setCount(count + 1) }),
      createElement("button", { id: "none", onClick: () => setCount(0) }),
      ...Array.from({ length: count }, (_, i) => createElement(Item, { key: i, text: `${i} of ${count}` }))
    )
  }
  let renders = 0
  const Owner = React.component({ name: "Owner", model: Schema.Null, message: Schema.Never }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      renders++
      return h.el(Counted).props({ Item: h.component(Label) })
    }
  })
  return Effect.gen(function* () {
    const { container } = yield* ReactDomTest.mount(Owner, {})
    const click = (id: string) => act(async () => { container.querySelector<HTMLElement>(id)!.click() })
    expect(labels(container)).toEqual(["0 of 1"])
    const before = renders
    const first = container.querySelector("[data-label]")
    yield* Effect.promise(() => click("#more"))
    expect(labels(container)).toEqual(["0 of 2", "1 of 2"])
    expect(container.querySelector("[data-label]")).toBe(first)
    yield* Effect.promise(() => click("#none"))
    expect(labels(container)).toEqual([])
    expect(renders).toBe(before)
  })
})

it.effect("a placed child stays while React still shows it after the view drops its marker", () => {
  const Message = UiSchema.TaggedEnum({ Closed: {} })
  const Owner = React.component({ name: "Owner", model: Schema.Boolean, message: Message }).make({
    init: () => true,
    update: { Closed: () => false },
    view: (h, open) => h.el(Exiting).props({ Screen: open ? h.component(Label) : undefined })
  })
  return Effect.gen(function* () {
    const app = yield* ReactDomTest.mount(Owner, {})
    const label = app.container.querySelector("[data-label]")
    expect(label?.textContent).toBe("shown")
    app.root.send(Message.Closed())
    yield* app.settle
    expect(app.container.querySelector("[data-label]")).toBe(label)
    expect(label?.textContent).toBe("leaving")
    yield* Effect.promise(() => act(async () => { app.container.querySelector("button")!.click() }))
    expect(labels(app.container)).toEqual([])
  })
})

it.effect("a placed child stays while React still shows it after siblings before it go too", () => {
  const Message = UiSchema.TaggedEnum({ Closed: {} })
  const box = (name: string) =>
    Component.define({ name, model: Schema.Null, message: Schema.Never })
      .make({ init: () => null, update: ($) => $.model, parts: () => ({}) })
  const Banner = box("Banner")
  const Modal = box("Modal")
  const Owner = React.component({ name: "Owner", model: Schema.Boolean, message: Message }).make({
    init: () => true,
    update: { Closed: () => false },
    view: (h, open) =>
      h.div(
        open ? Banner(h, { view: () => h.p("banner") }) : null,
        open ? Modal(h, { key: "first", view: () => h.p("first") }) : null,
        Modal(h, {
          key: "second",
          view: () => h.el(Exiting).props({ Screen: open ? h.component(Label) : undefined })
        })
      )
  })
  return Effect.gen(function* () {
    const app = yield* ReactDomTest.mount(Owner, {})
    const label = app.container.querySelector("[data-label]")
    expect(label?.textContent).toBe("shown")
    app.root.send(Message.Closed())
    yield* app.settle
    expect(app.container.querySelectorAll("p")).toHaveLength(0)
    expect(app.container.querySelector("[data-label]")).toBe(label)
    expect(label?.textContent).toBe("leaving")
  })
})

it.effect.each([
  { placesOwn: false, expected: ["inner", "inner", "inner"] },
  { placesOwn: true, expected: ["inner", "inner", "inner", "inner"] }
])("a child placed by a fallback belongs to the view that declared the fallback (view places its own: $placesOwn)", ({
  placesOwn,
  expected
}) => {
  const Crashing = React.component({
    name: "Crashing",
    model: Schema.Null,
    message: Schema.Never
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: () => {
      throw new Error("crashed")
    }
  })
  const Pending = Component.lazy("Pending", () => new Promise<typeof Label>(() => {}))
  const Inner = React.component({ name: "Inner", model: Schema.Null, message: Schema.Never }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const fallback = () => h.el(Show).props({ Item: h.component(TenantLabel) })
      return h.div(
        Crashing(h, { key: "a", fallback }),
        Crashing(h, { key: "b", fallback }),
        Pending(h, { props: { text: "loaded" }, fallback }),
        placesOwn ? h.el(Show).props({ Item: h.component(TenantLabel) }) : null
      )
    }
  })
  const App = React.component({ name: "App", model: Schema.Null, message: Schema.Never }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      Tenant(h, {
        props: { name: "outer" },
        view: () => h.el(Show).props({
          Item: h.component((h) => Tenant(h, { props: { name: "inner" }, view: () => Inner(h, {}) }))
        })
      })
  })
  return Effect.gen(function* () {
    const { container } = yield* ReactDomTest.mount(App, {})
    expect(labels(container)).toEqual(expected)
  })
})

it.effect("a render callback keeps its shared state after its element is gone", () => {
  let renderItem: (() => ReactNode) | undefined
  const Register = (props: { readonly renderItem: () => ReactNode }) => {
    renderItem = props.renderItem
    return null
  }
  function Outside({ children }: { readonly children?: ReactNode }) {
    const [node, setNode] = useState<ReactNode>(null)
    return createElement("div", null,
      createElement("button", { onClick: () => setNode(renderItem!()) }),
      node,
      children
    )
  }
  const Message = UiSchema.TaggedEnum({ Hidden: {} })
  const App = React.component({ name: "App", model: Schema.Boolean, message: Message }).make({
    init: () => true,
    update: { Hidden: () => false },
    view: (h, shown) =>
      Tenant(h, {
        props: { name: "acme" },
        view: () => h.el(Outside).children(
          shown ? h.el(Register).props({ renderItem: h.render(() => TenantLabel(h, {})) }) : null
        )
      })
  })
  return Effect.gen(function* () {
    const app = yield* ReactDomTest.mount(App, {})
    app.root.send(Message.Hidden())
    yield* app.settle
    yield* Effect.promise(() => act(async () => { app.container.querySelector("button")!.click() }))
    expect(labels(app.container)).toEqual(["acme"])
  })
})

it.effect("a placed child belongs to the view that declared it, wherever React renders it", () => {
  const Renderer = createContext<ComponentType | undefined>(undefined)
  const Provide = ({ Item, children }: { readonly Item: ComponentType; readonly children?: ReactNode }) =>
    createElement(Renderer.Provider, { value: Item }, children)
  const Consume = () => createElement(useContext(Renderer)!)
  // Declares no Effect content for React itself, but shows what an ancestor declared.
  const Nested = React.component({ name: "Nested", model: Schema.Null, message: Schema.Never }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => Tenant(h, { props: { name: "inner" }, view: () => h.el(Consume) })
  })
  const App = React.component({ name: "App", model: Schema.Null, message: Schema.Never }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      Tenant(h, {
        props: { name: "outer" },
        view: () => h.el(Provide).props({ Item: h.component(TenantLabel) }).children(Nested(h, {}))
      })
  })
  return Effect.gen(function* () {
    const { container } = yield* ReactDomTest.mount(App, {})
    expect(labels(container)).toEqual(["outer"])
  })
})

test("only containers whose content lets React mount Effect components declare an outlet", () => {
  const helper = { id: (name: string) => name } as unknown as View.Helper<never, unknown>
  const boundaryView = makeBoundaryView("Outlets")
  const childTags = (content: View.Input<any, any>) =>
    (View.toNode(boundaryView(helper, content)) as View.Element<never>).children.map((node) =>
      isPlacementOutlet(node) ? "outlet" : node._tag
    )
  const h = wrapHelper(helper) as unknown as React.Tags<never>
  const Slot = (_: { readonly Item?: ComponentType; readonly items?: ReadonlyArray<object> }) => null

  expect(childTags([h.el("div").children("static"), h.el(Slot)])).toEqual(["Element", "Element"])
  expect(childTags(h.el("div").children(h.el(Slot).props({ Item: h.component(Label) as never })))).toEqual(["Element", "outlet"])
  // Kept once declared, since React may still show what it mounted.
  expect(childTags(h.el("div"))).toEqual(["Element", "outlet"])

  for (const marked of [
    h.el(Slot).prop("Item", h.component(Label) as never),
    h.el(Slot).props({ items: [{ Item: h.component(Label) }] }),
    h.el(Slot).props({ items: [{ cell: h.render((id: string) => id) }] })
  ]) {
    expect((View.toNode(makeBoundaryView("Fresh")(helper, marked)) as View.Element<never>).children.map(isPlacementOutlet))
      .toEqual([false, true])
  }
})

test("components made from one definition declare outlets on their own", () => {
  const definition = React.component({ name: "Shared", model: Schema.Null, message: Schema.Never })
  const Placing = definition.make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => h.el(Show).props({ Item: h.component(TenantLabel) })
  })
  const Plain = definition.make({ init: () => null, update: ($) => $.model, view: (h) => h.div("plain") })
  const outlets = (component: typeof Placing | typeof Plain) =>
    (component.view(null, {}) as View.Element<never>).children.map(isPlacementOutlet)
  expect(outlets(Placing)).toEqual([false, true])
  expect(outlets(Plain)).toEqual([false])
})
