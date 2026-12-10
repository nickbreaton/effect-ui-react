// @vitest-environment happy-dom
import { Command, Component, Renderer, Subscription, UiSchema } from "effect/ui"
import { Context, Effect, Exit, Layer, Schema, Scope, Stream } from "effect"
import {
  StrictMode,
  act,
  createContext,
  createElement,
  useContext,
  type ComponentType
} from "react"
import { createRoot } from "react-dom/client"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, test } from "vitest"
import {
  ComponentSymbol,
  containsComponentMarker,
  createBridgedEffectComponent,
  createRenderBridgeEntry,
  ReactHostContext
} from "./react-component-bridge"
import { makeInternalHost } from "./host"
import { React, ReactHost } from "../index"
import { ReactDomCommand, ReactDomHost } from "../dom/index"

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

test("component marker scans leave React objects opaque and stop after five levels", () => {
  const marker = { [ComponentSymbol]: {} }
  const styled: Record<string, unknown> = { $$typeof: Symbol.for("react.forward_ref"), marker }
  styled.__emotion_real = styled
  expect(containsComponentMarker(styled)).toBe(false)

  const circular: Record<string, unknown> = {}
  circular.self = circular
  expect(containsComponentMarker(circular)).toBe(false)

  let nested: unknown = marker
  for (let depth = 0; depth < 5; depth++) nested = [nested]
  expect(containsComponentMarker(nested)).toBe(true)
  expect(containsComponentMarker([nested])).toBe(false)
})

const flush = () => new Promise((resolve) => setTimeout(resolve, 10))

async function clickElement(target: HTMLElement, isReact: boolean) {
  const run = async () => {
    target.click()
    await flush()
  }
  if (isReact) await act(run)
  else await run()
}

test("React component taking a Component prop mounts Effect UI components via h.component with stable identity, services, refs, React Context, and Scope cleanup", async () => {
  const RouteThemeContext = createContext("light")
  const seenComponents: Array<ComponentType<any>> = []
  let pageMounted = 0
  let pageUnmounted = 0
  let settingsUnmounted = 0

  class GreetingService extends Context.Service<GreetingService, { readonly prefix: string }>()(
    "GreetingService"
  ) {}

  class LoadGreeting extends Command.Service<LoadGreeting>()("test/LoadGreeting", {
    args: { route: Schema.String },
    success: Schema.String
  }) {
    static readonly layer = this.toLayer(
      Effect.gen(function* () {
        const svc = yield* GreetingService
        return ({ route }) => Effect.succeed(`${svc.prefix}:${route}`)
      })
    )
  }

  function ThemeBadge() {
    const theme = useContext(RouteThemeContext)
    return createElement("span", { "data-theme": "true" }, theme)
  }

  function DemoRouter({
    open,
    route,
    theme,
    Component
  }: {
    readonly open: boolean
    readonly route: string
    readonly theme: string
    readonly Component: ComponentType<{ readonly route: string }>
  }) {
    seenComponents.push(Component)
    return createElement(
      RouteThemeContext.Provider,
      { value: theme },
      createElement(
        "section",
        { "data-router": "true" },
        open ? createElement(Component, { route }) : createElement("em", null, "closed")
      )
    )
  }

  const PageInput = Renderer.ref<HTMLInputElement>("PageInput")
  const PageMsg = UiSchema.TaggedEnum({
    Increment: {},
    Load: {},
    Loaded: { greeting: Schema.String },
    FocusInput: {}
  })

  const RoutePage = React.component({
    name: "RoutePage",
    props: Schema.Struct({ route: Schema.String }),
    model: Schema.Struct({ count: Schema.Number, greeting: Schema.String }),
    message: PageMsg
  }).make({
    init: () => ({ count: 0, greeting: "" }),
    subscriptions: () => [
      Subscription.make(
        "route-page-lifecycle",
        Stream.callback<never>(() =>
          Effect.acquireRelease(
            Effect.sync(() => {
              pageMounted++
            }),
            () =>
              Effect.sync(() => {
                pageUnmounted++
              })
          )
        )
      )
    ],
    update: {
      Increment: ($) => $.evolve({ count: (n) => n + 1 }),
      Load: ($) =>
        $.run(
          LoadGreeting.make({ route: $.props.route }).pipe(
            Command.map((greeting) => PageMsg.Loaded({ greeting }))
          )
        ),
      Loaded: ($, { greeting }) => $.evolve({ greeting: () => greeting }),
      FocusInput: ($) => $.run(ReactDomCommand.Focus.make({ ref: PageInput }).pipe(Command.asNoop))
    },
    view: (h, model) =>
      h.div
        .props({ "data-page": "route" })
        .children(
          h.span.props({ "data-route": "true" }).children(h.props.route),
          h.span.props({ "data-count": "true" }).children(String(model.count)),
          h.span.props({ "data-greeting": "true" }).children(model.greeting),
          h.el(ThemeBadge),
          h.input.ref(PageInput).props({ "data-page-input": "true" }),
          h.button
            .props({
              "data-action": "inc",
              onClick: h.event(PageMsg.Increment())
            })
            .children("+1"),
          h.button
            .props({
              "data-action": "load",
              onClick: h.event(PageMsg.Load())
            })
            .children("Load"),
          h.button
            .props({
              "data-action": "focus",
              onClick: h.event(PageMsg.FocusInput())
            })
            .children("Focus")
        )
  })

  const SettingsPage = React.component({
    name: "SettingsPage",
    props: Schema.Struct({ route: Schema.String }),
    model: Schema.Struct({}),
    message: Schema.Never
  }).make({
    init: () => ({}),
    update: {},
    subscriptions: () => [
      Subscription.make(
        "settings-lifecycle",
        Stream.callback<never>(() =>
          Effect.acquireRelease(
            Effect.void,
            () =>
              Effect.sync(() => {
                settingsUnmounted++
              })
          )
        )
      )
    ],
    view: (h) => h.div.props({ "data-page": "settings" }).children(`settings:${h.props.route}`)
  })

  const ParentMsg = UiSchema.TaggedEnum({
    SetRoute: { route: Schema.String },
    BumpParent: {},
    SwitchToSettings: {},
    ToggleOpen: {}
  })

  const ParentApp = React.component({
    name: "RouterParentApp",
    model: Schema.Struct({
      open: Schema.Boolean,
      route: Schema.String,
      tab: Schema.Literals(["route", "settings"]),
      parentTick: Schema.Number
    }),
    message: ParentMsg
  }).make({
    init: () => ({ open: true, route: "/a", tab: "route" as const, parentTick: 0 }),
    update: {
      SetRoute: ($, { route }) => $.evolve({ route: () => route }),
      BumpParent: ($) => $.evolve({ parentTick: (n) => n + 1 }),
      SwitchToSettings: ($) => $.evolve({ tab: () => "settings" as const }),
      ToggleOpen: ($) => $.evolve({ open: (open) => !open })
    },
    view: (h, model) =>
      h.div(
        h.span.props({ "data-parent-tick": "true" }).children(String(model.parentTick)),
        h.button
          .props({
            "data-action": "route-b",
            onClick: h.event(ParentMsg.SetRoute({ route: "/b" }))
          })
          .children("Go /b"),
        h.button
          .props({
            "data-action": "bump",
            onClick: h.event(ParentMsg.BumpParent())
          })
          .children("Bump"),
        h.button
          .props({
            "data-action": "settings",
            onClick: h.event(ParentMsg.SwitchToSettings())
          })
          .children("Settings"),
        h.button
          .props({
            "data-action": "toggle",
            onClick: h.event(ParentMsg.ToggleOpen())
          })
          .children("Toggle"),
        h.el(DemoRouter).props({
          open: model.open,
          route: model.route,
          theme: "dark",
          Component:
            model.tab === "route" ? h.component(RoutePage) : h.component(SettingsPage)
        })
      )
  })

  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = ReactDomHost.mount(ParentApp, {}, element).pipe(
    Layer.provide(
      LoadGreeting.layer.pipe(
        Layer.provide(Layer.succeed(GreetingService, { prefix: "hello" }))
      )
    )
  )

  try {
    await act(async () => {
      await Effect.runPromise(Layer.buildWithScope(layer, scope))
      await flush()
    })

    expect(element.querySelector('[data-route="true"]')?.textContent).toBe("/a")
    expect(element.querySelector('[data-count="true"]')?.textContent).toBe("0")
    expect(element.querySelector('[data-theme="true"]')?.textContent).toBe("dark")
    expect(pageMounted).toBe(1)
    expect(pageUnmounted).toBe(0)

    // Mutate child state and trigger parent re-renders + prop updates.
    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="inc"]')!, true)
    expect(element.querySelector('[data-count="true"]')?.textContent).toBe("1")

    const initialComponentRef = seenComponents[0]
    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="bump"]')!, true)
    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="route-b"]')!, true)

    // Component reference stays identical across parent re-renders and child keeps its model state.
    expect(seenComponents.length).toBeGreaterThanOrEqual(3)
    expect(seenComponents.every((ref) => ref === initialComponentRef)).toBe(true)
    expect(element.querySelector('[data-route="true"]')?.textContent).toBe("/b")
    expect(element.querySelector('[data-count="true"]')?.textContent).toBe("1")
    expect(pageMounted).toBe(1)
    expect(pageUnmounted).toBe(0)

    // Child inherits app Effect services and shared ReactHost refs.
    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="load"]')!, true)
    expect(element.querySelector('[data-greeting="true"]')?.textContent).toBe("hello:/b")

    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="focus"]')!, true)
    expect(document.activeElement).toBe(element.querySelector('[data-page-input="true"]'))

    // Swapping to a different Effect component yields a new ComponentType and closes the old Scope.
    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="settings"]')!, true)
    const settingsComponentRef = seenComponents[seenComponents.length - 1]
    expect(settingsComponentRef).not.toBe(initialComponentRef)
    expect(pageUnmounted).toBe(1)
    expect(element.querySelector('[data-page="settings"]')?.textContent).toBe("settings:/b")

    // Unmounting from inside DemoRouter closes SettingsPage's Scope.
    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="toggle"]')!, true)
    expect(settingsUnmounted).toBe(1)
    expect(element.querySelector('[data-page="settings"]')).toBeNull()
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("h.component((h, props) => ...) and internal component bridges maintain stable identity and clean up under StrictMode", async () => {
  const seenComponents: Array<ComponentType<any>> = []
  let activeSubscriptions = 0

  function StrictRouter({
    route,
    open,
    Component
  }: {
    readonly route: string
    readonly open: boolean
    readonly Component: ComponentType<{ readonly route: string }>
  }) {
    seenComponents.push(Component)
    return createElement(
      StrictMode,
      null,
      open ? createElement(Component, { route }) : null
    )
  }

  const CounterMsg = UiSchema.TaggedEnum({ Inc: {} })
  const InnerPage = React.component({
    name: "InnerPage",
    props: Schema.Struct({ label: Schema.String }),
    model: Schema.Struct({ count: Schema.Number }),
    message: CounterMsg
  }).make({
    init: () => ({ count: 0 }),
    subscriptions: () => [
      Subscription.make(
        "strict-sub",
        Stream.callback<never>(() =>
          Effect.acquireRelease(
            Effect.sync(() => {
              activeSubscriptions++
            }),
            () =>
              Effect.sync(() => {
                activeSubscriptions--
              })
          )
        )
      )
    ],
    update: {
      Inc: ($) => $.evolve({ count: (n) => n + 1 })
    },
    view: (h, model) =>
      h.div(
        h.span.props({ "data-label": "true" }).children(h.props.label),
        h.span.props({ "data-count": "true" }).children(String(model.count)),
        h.button
          .props({
            "data-action": "inc",
            onClick: h.event(CounterMsg.Inc())
          })
          .children("+1")
      )
  })

  // Also test module-style internal component bridges inside a nested config array.
  const InnerPageReact = createBridgedEffectComponent(InnerPage)
  function RouteTable({
    routes
  }: {
    readonly routes: ReadonlyArray<{
      readonly label: string
      readonly Component: ComponentType<{ readonly label: string }>
    }>
  }) {
    return createElement(
      "div",
      { "data-table": "true" },
      ...routes.map((entry) => createElement(entry.Component, { key: entry.label, label: entry.label }))
    )
  }

  const AppMsg = UiSchema.TaggedEnum({
    ChangePrefix: {},
    Close: {}
  })

  const App = React.component({
    name: "InlineComponentApp",
    model: Schema.Struct({ prefix: Schema.String, open: Schema.Boolean }),
    message: AppMsg
  }).make({
    init: () => ({ prefix: "v1", open: true }),
    update: {
      ChangePrefix: ($) => $.evolve({ prefix: () => "v2" }),
      Close: ($) => $.evolve({ open: () => false })
    },
    view: (h, model) =>
      h.div(
        h.button
          .props({
            "data-action": "prefix",
            onClick: h.event(AppMsg.ChangePrefix())
          })
          .children("Prefix"),
        h.button
          .props({
            "data-action": "close",
            onClick: h.event(AppMsg.Close())
          })
          .children("Close"),
        h.el(StrictRouter).props({
          route: "/items",
          open: model.open,
          Component: h.component((ch, props) =>
            InnerPage(ch, { props: { label: `${model.prefix}:${props.route}` } })
          )
        }),
        model.open
          ? h.el(RouteTable).props({
              routes: [{ label: "table-row", Component: InnerPageReact }]
            })
          : null
      )
  })

  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = ReactDomHost.mount(App, {}, element)

  try {
    await act(async () => {
      await Effect.runPromise(Layer.buildWithScope(layer, scope))
      await flush()
    })

    // StrictMode double-invokes mount/unmount/remount, leaving 1 active sub for StrictRouter + 1 for RouteTable.
    expect(activeSubscriptions).toBe(2)
    expect(element.querySelector('[data-label="true"]')?.textContent).toBe("v1:/items")
    expect(element.querySelector('[data-table="true"] [data-label="true"]')?.textContent).toBe("table-row")

    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="inc"]')!, true)
    expect(element.querySelector('[data-count="true"]')?.textContent).toBe("1")

    const firstWrapper = seenComponents[0]
    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="prefix"]')!, true)

    // Stable wrapper identity + in-place prop update preserving InnerPage model count.
    expect(seenComponents.every((ref) => ref === firstWrapper)).toBe(true)
    expect(element.querySelector('[data-label="true"]')?.textContent).toBe("v2:/items")
    expect(element.querySelector('[data-count="true"]')?.textContent).toBe("1")
    expect(activeSubscriptions).toBe(2)

    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="close"]')!, true)
    expect(activeSubscriptions).toBe(0)
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("SSR renderToStaticMarkup renders bridged h.component and internal component bridges children without leaking Scopes", async () => {
  let openScopes = 0

  function SsrRouter({
    route,
    Component,
    Footer
  }: {
    readonly route: string
    readonly Component: ComponentType<{ readonly route: string }>
    readonly Footer: ComponentType<{ readonly label: string }>
  }) {
    return createElement(
      "main",
      null,
      createElement(Component, { route }),
      createElement(Footer, { label: "footer" })
    )
  }

  const SsrPage = React.component({
    name: "SsrPage",
    props: Schema.Struct({ route: Schema.String }),
    model: Schema.Struct({}),
    message: Schema.Never
  }).make({
    init: () => ({}),
    update: {},
    subscriptions: () => [
      Subscription.make(
        "ssr-sub",
        Stream.callback<never>(() =>
          Effect.acquireRelease(
            Effect.sync(() => {
              openScopes++
            }),
            () =>
              Effect.sync(() => {
                openScopes--
              })
          )
        )
      )
    ],
    view: (h) => h.article(`page:${h.props.route}`)
  })

  const SsrFooter = React.component({
    name: "SsrFooter",
    props: Schema.Struct({ label: Schema.String }),
    model: Schema.Struct({}),
    message: Schema.Never
  }).make({
    init: () => ({}),
    update: {},
    view: (h) => h.footer(`foot:${h.props.label}`)
  })

  const SsrFooterReact = createBridgedEffectComponent(SsrFooter)

  const SsrApp = React.component({
    name: "SsrApp",
    model: Schema.Struct({}),
    message: Schema.Never
  }).make({
    init: () => ({}),
    update: {},
    view: (h) =>
      h.div(
        h.el(SsrRouter).props({
          route: "/docs",
          Component: h.component(SsrPage),
          Footer: SsrFooterReact
        }),
        h.el(SsrRouter).props({
          route: "/about",
          Component: h.component((ch, props) =>
            SsrPage(ch, { props: { route: `wrapped:${props.route}` } })
          ),
          Footer: SsrFooterReact
        })
      )
  })

  const scope = Effect.runSync(Scope.make())
  try {
    let html = ""
    await Effect.runPromise(
      ReactHost.mountEffect(SsrApp, {}, (element) => {
        html = renderToStaticMarkup(element)
      }).pipe(
        Effect.provideService(Scope.Scope, scope)
      )
    )
    expect(html).toBe(
      "<div><main><article>page:/docs</article><footer>foot:footer</footer></main><main><article>page:wrapped:/about</article><footer>foot:footer</footer></main></div>"
    )
    expect(openScopes).toBe(0)
  } finally {
    await Effect.runPromise(Scope.close(scope, Exit.void))
  }
})


test.each(["component", "render"] as const)("direct root %s bridges update props and preserve child state", async (kind) => {
  let active = 0
  const Counter = React.component({
    name: "DirectBridgeCounter",
    props: Schema.Struct({ label: Schema.String }),
    model: Schema.Number,
    message: Schema.Number
  }).make({
    init: () => 0,
    subscriptions: () => [Subscription.make("active", Stream.callback<never>(() => Effect.acquireRelease(
      Effect.sync(() => { active++ }),
      () => Effect.sync(() => { active-- })
    )))],
    update: ($, amount) => $.model + amount,
    view: (h, count) => h.button.props({ onClick: h.event(1) }).children(`${h.props.label}:${count}`)
  })
  const Wrapper = kind === "component"
    ? createBridgedEffectComponent(Counter)
    : createRenderBridgeEntry((h, props) => Counter(h, { props })).Wrapper
  const host = makeInternalHost()
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  const root = createRoot(element)
  const tree = (label: string) => createElement(ReactHostContext.Provider, { value: host.bridge }, createElement(Wrapper, { label }))
  try {
    await Effect.runPromise(Layer.buildWithScope(host.layer, scope))
    expect(renderToStaticMarkup(tree("server"))).toBe("<button>server:0</button>")
    expect(active).toBe(0)
    await act(async () => { root.render(tree("first")) })
    const button = element.querySelector("button")!
    expect(button.textContent).toBe("first:0")
    expect(active).toBe(1)
    await act(async () => { button.click() })
    expect(button.textContent).toBe("first:1")
    await act(async () => { root.render(tree("second")) })
    expect(element.querySelector("button")).toBe(button)
    expect(button.textContent).toBe("second:1")
    expect(active).toBe(1)
  } finally {
    await act(async () => {
      root.unmount()
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
  }
  expect(active).toBe(0)
})

test("standalone React bridges inherit app services and references and close with the host scope", async () => {
  class Service extends Context.Service<Service, { readonly identity: object }>()("audit/Service") {}
  const Reference = Context.Reference<string>("audit/Reference", { defaultValue: () => "default" })
  const identity = {}
  let builds = 0
  let releases = 0
  const observed: Array<readonly [object, string]> = []
  const layer = Layer.effect(Service, Effect.sync(() => {
    builds++
    return { identity }
  }))
  const Child = React.component({ name: "ContextAuditChild", model: Schema.Null, message: Schema.Never }).make({
    init: () => null,
    update: ($) => $.model,
    subscriptions: () => [Subscription.make("audit", Stream.callback<never, never, Service>(() => Effect.acquireRelease(
      Effect.gen(function* () {
        const service = yield* Service
        const reference = yield* Reference
        observed.push([service.identity, reference])
      }),
      () => Effect.sync(() => { releases++ })
    )))],
    view: (h) => h.span.children("Child")
  }).pipe(Component.provide(layer))
  const host = makeInternalHost()
  const scope = Scope.makeUnsafe()
  const element = document.createElement("div")
  const root = createRoot(element)
  try {
    await Effect.runPromise(Layer.buildWithScope(host.layer.pipe(Layer.provide(layer)), scope).pipe(
      Effect.provideService(Reference, "app reference")
    ))
    const BridgedChild = createBridgedEffectComponent(Child)
    await act(async () => {
      root.render(createElement(
        ReactHostContext.Provider,
        { value: host.bridge },
        createElement(BridgedChild),
        createElement(BridgedChild)
      ))
    })
    expect(element.textContent).toBe("ChildChild")
    expect(builds).toBe(1)
    expect(observed).toEqual([[identity, "app reference"], [identity, "app reference"]])
    // The owning scope must release the children even while React remains mounted.
    await act(() => Effect.runPromise(Scope.close(scope, Exit.void)))
    expect(releases).toBe(2)
    await act(async () => root.unmount())
    expect(releases).toBe(2)
  } finally {
    await act(async () => root.unmount())
    await Effect.runPromise(Scope.close(scope, Exit.void))
  }
})
