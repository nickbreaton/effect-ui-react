// @vitest-environment happy-dom
import { Button } from "@base-ui/react/button"
import { Command, Component, Mount, Renderer, UiSchema } from "effect/ui"
import { Context, Effect, Exit, Layer, Option, Queue, Schema, Scope, Stream } from "effect"
import {
  Component as ReactComponent,
  StrictMode,
  Suspense,
  act,
  createContext,
  createElement,
  isValidElement,
  useContext,
  useImperativeHandle,
  useState,
  useTransition,
  type ComponentType,
  type ReactElement,
  type ReactNode,
  type Ref
} from "react"
import { createRoot } from "react-dom/client"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, test, vi } from "vitest"
import { React, ReactHost, ReactRefs } from "./index"
import { ReactDomCommand, ReactDomHost } from "./dom/index"
import { makeInternalHost, mountInternalEffect, type HostNode } from "./internal/host"

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const flush = () => new Promise((resolve) => setTimeout(resolve, 10))

async function clickElement(target: HTMLElement, isReact: boolean) {
  const run = async () => {
    target.click()
    await flush()
  }
  if (isReact) await act(run)
  else await run()
}

test("untouched React subtrees bail out and keep stable handler references across commits", async () => {
  let staticRenders = 0
  let counterRenders = 0
  const seenHandlers: Array<(() => void) | undefined> = []

  function StaticPanel({ label, onPing }: { label: string; onPing?: () => void }) {
    staticRenders++
    seenHandlers.push(onPing)
    return createElement("button", { type: "button", onClick: onPing }, label)
  }

  function CounterView({ count, onInc }: { count: number; onInc?: () => void }) {
    counterRenders++
    return createElement("button", { type: "button", onClick: onInc }, `Count: ${count}`)
  }

  const Msg = UiSchema.TaggedEnum({ Inc: {}, Ping: {} })
  const App = React.component({
    name: "BailoutApp",
    model: Schema.Struct({ count: Schema.Number, pings: Schema.Number }),
    message: Msg
  }).make({
    init: () => ({ count: 0, pings: 0 }),
    update: {
      Inc: ($) => $.evolve({ count: (n) => n + 1 }),
      Ping: ($) => $.evolve({ pings: (n) => n + 1 })
    },
    view: (h, model) =>
      h.div(
        h.el(CounterView).props({
          count: model.count,
          onInc: h.event(Msg.Inc())
        }),
        h.el(StaticPanel).props({
          label: "Static",
          onPing: h.event(Msg.Ping())
        })
      )
  })

  const renderer = makeInternalHost()
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = Layer.effectDiscard(
    Effect.gen(function*() {
      yield* mountInternalEffect(App, {}, renderer)
      const reactRoot = createRoot(element)
      reactRoot.render(createElement(renderer.Root))
      yield* Effect.addFinalizer(() => Effect.sync(() => reactRoot.unmount()))
    })
  )

  try {
    await act(async () => {
      await Effect.runPromise(Layer.buildWithScope(layer, scope))
      await flush()
    })

    expect(counterRenders).toBe(1)
    expect(staticRenders).toBe(1)

    // Capture cached ReactNode reference for StaticPanel before updating CounterView.
    const appBoundary = renderer.container.children[0]!
    expect(appBoundary.tag).toBe("$boundary")
    expect(appBoundary.props.$name).toBe("BailoutApp")
    const staticNode = appBoundary.children[0]!.children[1]!
    const cachedBefore = staticNode.cached

    // Click CounterView twice: only CounterView re-renders; StaticPanel bails out completely.
    const buttons = element.querySelectorAll("button")
    await clickElement(buttons[0]!, true)
    await clickElement(buttons[0]!, true)

    expect(buttons[0]!.textContent).toBe("Count: 2")
    expect(counterRenders).toBe(3)
    expect(staticRenders).toBe(1)
    expect(staticNode.cached).toBe(cachedBefore)

    // StaticPanel's stable handler still dispatches fresh messages when clicked.
    await clickElement(buttons[1]!, true)
    expect(staticRenders).toBe(1)
    expect(seenHandlers).toHaveLength(1)
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("host supports moving and removing existing nodes", () => {
  const { host, container } = makeInternalHost()
  const a = host.createElement("div", {})
  const b = host.createElement("span", {})
  host.insertBefore(container, a, undefined)
  host.insertBefore(container, b, undefined)
  host.insertBefore(container, b, a)
  expect(container.children).toEqual([b, a])
  expect(host.parentOf(b)).toBe(container)
  expect(host.nextOf(b)).toBe(a)
  host.remove(b)
  expect(container.children).toEqual([a])
  expect(host.parentOf(b)).toBeUndefined()
})

test.each([
  ["a", "a", "abc"],
  ["a", "b", "abc"],
  ["a", "c", "bac"],
  ["a", undefined, "bca"],
  ["b", "a", "bac"],
  ["b", "c", "abc"],
  ["b", undefined, "acb"],
  ["c", "a", "cab"],
  ["c", "b", "acb"],
  ["c", undefined, "abc"]
])("moves %s before %s without duplicating children", (name, before, expected) => {
  const { host, container } = makeInternalHost()
  const nodes = Object.fromEntries(["a", "b", "c"].map((tag) => [tag, host.createElement(tag, {})]))
  for (const child of Object.values(nodes)) host.insertBefore(container, child, undefined)
  host.insertBefore(container, nodes[name!], before === undefined ? undefined : nodes[before])
  expect(container.children.map((node) => node.tag).join("")).toBe(expected)
  for (const child of container.children) expect(host.parentOf(child)).toBe(container)
})

test("moves children between parents and rejects a foreign reference before detaching", () => {
  const { host, container } = makeInternalHost()
  const parent = host.createElement("section", {})
  const child = host.createElement("button", {})
  const sibling = host.createElement("span", {})
  host.insertBefore(container, parent, undefined)
  host.insertBefore(container, child, undefined)
  host.insertBefore(parent, sibling, undefined)
  expect(() => host.insertBefore(parent, child, container)).toThrow("Reference node")
  expect(host.parentOf(child)).toBe(container)
  host.insertBefore(parent, child, sibling)
  expect(container.children).toEqual([parent])
  expect(parent.children).toEqual([child, sibling])
  expect(host.nextOf(child)).toBe(sibling)
})

test("per-component React boundaries isolate updates, preserve names, and pass React context", async () => {
  const ThemeContext = createContext("dark")
  let parentProbeRenders = 0
  const childRenders = new Map<string, number>()

  function ParentProbe({ label }: { label: string }) {
    parentProbeRenders++
    return createElement("h2", null, label)
  }

  function ThemeProvider({ theme, children }: { theme: string; children?: ReactNode }) {
    return createElement(ThemeContext.Provider, { value: theme }, children)
  }

  function ChildButton({ id, count, onInc }: { id: string; count: number; onInc?: () => void }) {
    const theme = useContext(ThemeContext)
    childRenders.set(id, (childRenders.get(id) ?? 0) + 1)
    return createElement("button", { type: "button", "data-id": id, onClick: onInc }, `${id}:${count}:${theme}`)
  }

  const ChildMsg = UiSchema.TaggedEnum({ Inc: {} })
  const CounterChild = React.component({
    name: "CounterChild",
    props: Schema.Struct({ id: Schema.String }),
    model: Schema.Struct({ count: Schema.Number }),
    message: ChildMsg
  }).make({
    init: () => ({ count: 0 }),
    update: {
      Inc: ($) => $.evolve({ count: (n) => n + 1 })
    },
    view: (h, model) =>
      h.el(ChildButton).props({
        id: h.props.id,
        count: model.count,
        onInc: h.event(ChildMsg.Inc())
      })
  })

  const ParentMsg = UiSchema.TaggedEnum({ ToggleTheme: {} })
  const ParentApp = React.component({
    name: "ParentApp",
    model: Schema.Struct({ theme: Schema.String }),
    message: ParentMsg
  }).make({
    init: () => ({ theme: "dark" }),
    update: {
      ToggleTheme: ($) => $.evolve({ theme: (t) => (t === "dark" ? "light" : "dark") })
    },
    view: (h, model) =>
      h.el(ThemeProvider)
        .props({ theme: model.theme })
        .children(
          h.el(ParentProbe).props({ label: "Header" }),
          h.button
            .props({
              "data-id": "theme",
              onClick: h.event(ParentMsg.ToggleTheme())
            })
            .children(model.theme),
          CounterChild(h, { key: "a", props: { id: "a" } }),
          CounterChild(h, { key: "b", props: { id: "b" } })
        )
  })

  const renderer = makeInternalHost()
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = Layer.effectDiscard(
    Effect.gen(function*() {
      yield* mountInternalEffect(ParentApp, {}, renderer)
      const reactRoot = createRoot(element)
      reactRoot.render(createElement(renderer.Root))
      yield* Effect.addFinalizer(() => Effect.sync(() => reactRoot.unmount()))
    })
  )

  try {
    await act(async () => {
      await Effect.runPromise(Layer.buildWithScope(layer, scope))
      await flush()
    })

    const parentBoundary = renderer.container.children[0]!
    const themeProviderNode = parentBoundary.children[0]!
    const childABoundary = themeProviderNode.children[2]!
    const childBBoundary = themeProviderNode.children[3]!

    // Named React component types are shared per Effect UI component name.
    expect(isValidElement(parentBoundary.cached)).toBe(true)
    expect(isValidElement(childABoundary.cached)).toBe(true)
    expect(isValidElement(childBBoundary.cached)).toBe(true)
    const parentType = (parentBoundary.cached as ReactElement).type as ComponentType
    const childAType = (childABoundary.cached as ReactElement).type as ComponentType
    const childBType = (childBBoundary.cached as ReactElement).type as ComponentType
    expect(parentType.displayName).toBe("ParentApp")
    expect(childAType.displayName).toBe("CounterChild")
    expect(childAType).toBe(childBType)

    expect(parentProbeRenders).toBe(1)
    expect(childRenders.get("a")).toBe(1)
    expect(childRenders.get("b")).toBe(1)

    const rootSnapshotBefore = renderer.container.boundary!.store.getSnapshot()
    const parentSnapshotBefore = parentBoundary.boundary!.store.getSnapshot()
    const childBSnapshotBefore = childBBoundary.boundary!.store.getSnapshot()

    // Updating child "a" must not dirty or re-render Root, ParentApp, or sibling "b".
    const btnA = element.querySelector<HTMLButtonElement>('button[data-id="a"]')!
    await clickElement(btnA, true)
    await clickElement(btnA, true)

    expect(btnA.textContent).toBe("a:2:dark")
    expect(childRenders.get("a")).toBe(3)
    expect(childRenders.get("b")).toBe(1)
    expect(parentProbeRenders).toBe(1)
    expect(renderer.container.boundary!.store.getSnapshot()).toBe(rootSnapshotBefore)
    expect(parentBoundary.boundary!.store.getSnapshot()).toBe(parentSnapshotBefore)
    expect(childBBoundary.boundary!.store.getSnapshot()).toBe(childBSnapshotBefore)

    // React Context updates in ParentApp propagate cleanly across $boundary children.
    const themeBtn = element.querySelector<HTMLButtonElement>('button[data-id="theme"]')!
    await clickElement(themeBtn, true)
    expect(btnA.textContent).toBe("a:2:light")
    expect(element.querySelector<HTMLButtonElement>('button[data-id="b"]')!.textContent).toBe("b:0:light")
    expect(parentProbeRenders).toBe(1)
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("Effect UI slots update cleanly across per-component React boundaries", async () => {
  const Card = React.component({
    name: "SlotCard",
    model: Schema.Boolean,
    message: Schema.Literal("Toggle"),
    slots: ["body"]
  }).make({
    init: () => true,
    update: ($) => !$.model,
    view: (h, open) =>
      h.section(
        h.button
          .props({
            "data-id": "toggle",
            onClick: h.event("Toggle")
          })
          .children(open ? "Hide" : "Show"),
        open && h.div.props({ "data-id": "slot-body" }).children(h.slots.body)
      )
  })

  const Page = React.component({
    name: "SlotPage",
    model: Schema.Number,
    message: Schema.Literal("Like")
  }).make({
    init: () => 0,
    update: ($) => $.model + 1,
    view: (h, likes) =>
      Card(h, {
        key: "card",
        slots: {
          body: h.button
            .props({
              "data-id": "like",
              onClick: h.event("Like")
            })
            .children(`${likes} likes`)
        }
      })
  })

  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = ReactDomHost.mount(Page, {}, element)

  try {
    await act(async () => {
      await Effect.runPromise(Layer.buildWithScope(layer, scope))
      await flush()
    })

    const likeBtn = () => element.querySelector<HTMLButtonElement>('button[data-id="like"]')
    expect(likeBtn()?.textContent).toBe("0 likes")

    await clickElement(likeBtn()!, true)
    expect(likeBtn()?.textContent).toBe("1 likes")

    // Hide and show the slot via the child boundary.
    const toggleBtn = element.querySelector<HTMLButtonElement>('button[data-id="toggle"]')!
    await clickElement(toggleBtn, true)
    expect(likeBtn()).toBeNull()
    await clickElement(toggleBtn, true)
    expect(likeBtn()?.textContent).toBe("1 likes")
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("detached keepAlive boundaries do not notify while hidden and render fresh state on re-attach", async () => {
  const { host, container, Root } = makeInternalHost()
  const element = document.createElement("div")
  document.body.append(element)
  const reactRoot = createRoot(element)
  const unmount = () => reactRoot.unmount()
  await act(async () => {
    reactRoot.render(createElement(Root))
  })

  try {
    const keptBoundary = host.createElement("$boundary", {})
    host.setProp(keptBoundary, "$name", "KeptPanel")
    const span = host.createElement("span", {})
    const text = host.createText("initial")
    host.insertBefore(span, text, undefined)
    host.insertBefore(keptBoundary, span, undefined)
    host.insertBefore(container, keptBoundary, undefined)

    await act(async () => {
      host.commit?.()
    })
    expect(element.textContent).toBe("initial")

    // Move into an offscreen detached container.
    const offscreen = host.createElement("$container", {})
    host.insertBefore(offscreen, keptBoundary, undefined)
    await act(async () => {
      host.commit?.()
    })
    expect(element.textContent).toBe("")

    // Mutate while detached; commit should skip detached boundaries without losing dirty state.
    let detachedNotified = false
    const unsub = keptBoundary.boundary!.store.subscribe(() => {
      detachedNotified = true
    })
    host.setText(text, "updated-while-hidden")
    await act(async () => {
      host.commit?.()
    })
    unsub()
    expect(detachedNotified).toBe(false)

    // Re-attach to live tree; React must render the updated snapshot.
    host.insertBefore(container, keptBoundary, undefined)
    await act(async () => {
      host.commit?.()
    })
    expect(element.textContent).toBe("updated-while-hidden")
  } finally {
    await act(async () => {
      unmount()
    })
    element.remove()
  }
})

test("onMount runs Mount.make with real DOM node, streams arg changes, maps messages, and cleans up Scope on unmount/switch", async () => {
  const events: Array<string> = []

  class MountTag extends Context.Service<MountTag, { readonly prefix: string }>()(
    "test/MountTag"
  ) {}

  const TrackBox = Mount.make(
    "TrackBox",
    { args: { label: Schema.String } },
    (node: HTMLDivElement, initial, changes) =>
      Effect.gen(function* () {
        const { prefix } = yield* MountTag
        events.push(`start:${prefix}:${node.tagName}:${initial.label}`)
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            events.push(`cleanup:${initial.label}`)
          })
        )
        yield* Stream.runForEach(changes, ({ label }) =>
          Effect.sync(() => {
            node.dataset.mountedLabel = `${prefix}:${label}`
            events.push(`change:${label}`)
          })
        )
        return Component.noop
      })
  )

  const ReadTagOnce = Mount.make("ReadTagOnce", {}, (node: HTMLDivElement) =>
    Effect.sync(() => `seen:${node.tagName}:${node.dataset.box ?? ""}`)
  )

  const Msg = UiSchema.TaggedEnum({
    SetLabel: { label: Schema.String },
    SetMode: { mode: Schema.Literals(["track", "once", "none", "hidden"]) },
    Reported: { value: Schema.String }
  })

  const App = React.component({
    name: "MountLifecycleApp",
    model: Schema.Struct({
      label: Schema.String,
      mode: Schema.Literals(["track", "once", "none", "hidden"]),
      reported: Schema.String
    }),
    message: Msg
  }).make({
    init: () => ({ label: "v1", mode: "track", reported: "" }),
    update: {
      SetLabel: ($, { label }) => $.evolve({ label: () => label }),
      SetMode: ($, { mode }) => $.evolve({ mode: () => mode }),
      Reported: ($, { value }) => $.evolve({ reported: () => value })
    },
    view: (h, model) =>
      h.div(
        h.span.props({ "data-reported": "true" }).children(model.reported),
        model.mode === "hidden"
          ? null
          : h.div
              .props({ "data-box": "primary" })
              .onMount(
                model.mode === "track"
                  ? TrackBox({ label: model.label })
                  : model.mode === "once"
                    ? ReadTagOnce().pipe(Mount.map((value) => Msg.Reported({ value })))
                    : undefined
              )
              .children(model.label)
      )
  })

  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  try {
    let root!: Renderer.Root<any, any, any>
    await act(async () => {
      root = await Effect.runPromise(
        ReactDomHost.mountEffect(App, {}, element).pipe(
          Effect.provideService(MountTag, { prefix: "ok" }),
          Scope.provide(scope)
        )
      )
      await flush()
    })

    const box = element.querySelector<HTMLDivElement>('[data-box="primary"]')!
    expect(box.dataset.mountedLabel).toBe("ok:v1")
    expect(events).toEqual(["start:ok:DIV:v1", "change:v1"])

    // Updating args publishes through `changes` without restarting the mount.
    await act(async () => {
      root.send(Msg.SetLabel({ label: "v2" }))
      await flush()
    })
    expect(box.dataset.mountedLabel).toBe("ok:v2")
    expect(events).toEqual(["start:ok:DIV:v1", "change:v1", "change:v2"])

    // Switching to another mount stops the previous mount (running finalizer) and sends mapped result.
    await act(async () => {
      root.send(Msg.SetMode({ mode: "once" }))
      await flush()
    })
    expect(events).toEqual(["start:ok:DIV:v1", "change:v1", "change:v2", "cleanup:v1"])
    expect(element.querySelector('[data-reported="true"]')?.textContent).toBe("seen:DIV:primary")

    // Re-attaching TrackBox after `none` starts a fresh mount, then unmounting cleans it up.
    await act(async () => {
      root.send(Msg.SetMode({ mode: "none" }))
      await flush()
      root.send(Msg.SetMode({ mode: "track" }))
      await flush()
    })
    expect(events).toEqual([
      "start:ok:DIV:v1",
      "change:v1",
      "change:v2",
      "cleanup:v1",
      "start:ok:DIV:v2",
      "change:v2"
    ])

    await act(async () => {
      root.send(Msg.SetMode({ mode: "hidden" }))
      await flush()
    })
    expect(events).toEqual([
      "start:ok:DIV:v1",
      "change:v1",
      "change:v2",
      "cleanup:v1",
      "start:ok:DIV:v2",
      "change:v2",
      "cleanup:v2"
    ])
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("onMount supports Mount.makeStream with repeated messages and cleanup under StrictMode", async () => {
  const listeners = new Set<(value: string) => void>()
  let cleanups = 0

  const ListenWidget = Mount.makeStream(
    "ListenWidget",
    { args: { channel: Schema.String } },
    (node: HTMLDivElement, { channel }) =>
      Stream.callback<string>((queue) =>
        Effect.acquireRelease(
          Effect.sync(() => {
            const onEvent = (value: string) => {
              Queue.offerUnsafe(queue, `${channel}:${node.tagName}:${value}`)
            }
            listeners.add(onEvent)
            return onEvent
          }),
          (onEvent) =>
            Effect.sync(() => {
              listeners.delete(onEvent)
              cleanups++
            })
        )
      )
  )

  const Msg = UiSchema.TaggedEnum({
    Received: { entry: Schema.String },
    Toggle: {}
  })

  const App = React.component({
    name: "StreamMountApp",
    model: Schema.Struct({ open: Schema.Boolean, items: Schema.Array(Schema.String) }),
    message: Msg
  }).make({
    init: () => ({ open: true, items: [] }),
    update: {
      Received: ($, { entry }) => $.evolve({ items: (items) => [...items, entry] }),
      Toggle: ($) => $.evolve({ open: (open) => !open })
    },
    view: (h, model) =>
      h.div(
        h.span.props({ "data-items": "true" }).children(model.items.join(",")),
        model.open
          ? h.div
              .props({ "data-widget": "true" })
              .onMount(
                ListenWidget({ channel: "ch1" }).pipe(
                  Mount.map((entry) => Msg.Received({ entry }))
                )
              )
          : null
      )
  })

  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)
  const reactRoot = createRoot(element)

  try {
    let root!: Renderer.Root<any, any, any>
    await act(async () => {
      root = await Effect.runPromise(
        ReactHost.mountEffect(App, {}, (rootElement) => {
          reactRoot.render(createElement(StrictMode, null, rootElement))
        }).pipe(Scope.provide(scope))
      )
      await flush()
    })

    expect(listeners.size).toBe(1)

    await act(async () => {
      for (const fn of listeners) fn("alpha")
      for (const fn of listeners) fn("beta")
      await flush()
    })
    expect(element.querySelector('[data-items="true"]')?.textContent).toBe(
      "ch1:DIV:alpha,ch1:DIV:beta"
    )

    await act(async () => {
      root.send(Msg.Toggle())
      await flush()
    })
    expect(listeners.size).toBe(0)
    expect(cleanups).toBe(1)
  } finally {
    await act(async () => {
      reactRoot.unmount()
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("onMount works with useImperativeHandle, composed refs, bridged h.component, and never runs during SSR", async () => {
  interface Handle {
    readonly ping: () => string
  }

  function HandleBox({ ref }: { readonly ref?: Ref<Handle> }) {
    useImperativeHandle(ref, () => ({ ping: () => "pong-handle" }), [])
    return createElement("div", { "data-handle-box": "true" }, "handle")
  }

  const MountHandle = Mount.make("MountHandle", {}, (handle: Handle) =>
    Effect.sync(() => handle.ping())
  )

  const seenReactRefs: Array<string> = []
  const MountWithRef = Mount.make("MountWithRef", {}, (el: HTMLInputElement) =>
    Effect.sync(() => `mount:${el.tagName}`)
  )
  const InputRef = Renderer.ref<HTMLInputElement>("MountInputRef")
  const ReadRefTag = Command.make("ReadRefTag", { args: { ref: Renderer.Ref } }, ({ ref }) =>
    ReactRefs.withRef(ref, (el) => `ref:${(el as HTMLInputElement).tagName}`)
  )

  const Msg = UiSchema.TaggedEnum({
    GotHandle: { value: Schema.String },
    GotInputMount: { value: Schema.String },
    GotRef: { value: Schema.String }
  })

  let ssrMountCalls = 0
  const SsrGuardMount = Mount.make("SsrGuardMount", {}, () =>
    Effect.sync(() => {
      ssrMountCalls++
      return Component.noop
    })
  )

  const ChildPage = React.component({
    name: "MountedChildPage",
    model: Schema.Struct({ handle: Schema.String, input: Schema.String, refTag: Schema.String }),
    message: Msg
  }).make({
    init: ($) =>
      $.set({ handle: "", input: "", refTag: "" }).run(
        ReadRefTag.make({ ref: InputRef }).pipe(
          Command.map((opt) => Msg.GotRef({ value: Option.getOrElse(opt, () => "none") }))
        )
      ),
    update: {
      GotHandle: ($, { value }) => $.evolve({ handle: () => value }),
      GotInputMount: ($, { value }) => $.evolve({ input: () => value }),
      GotRef: ($, { value }) => $.evolve({ refTag: () => value })
    },
    view: (h, model) =>
      h.section
        .onMount(SsrGuardMount())
        .children(
          h.el(HandleBox)
            .ref((instance) => {
              seenReactRefs.push(instance === null ? "null" : instance.ping())
            })
            .onMount(MountHandle().pipe(Mount.map((value) => Msg.GotHandle({ value })))),
          h.input
            .ref(InputRef)
            .onMount(MountWithRef().pipe(Mount.map((value) => Msg.GotInputMount({ value })))),
          h.span
            .props({ "data-summary": "true" })
            .children(`${model.handle}|${model.input}|${model.refTag}`)
        )
  })

  function Slot({ Component: Page }: { readonly Component: ComponentType<{}> }) {
    return createElement(Page)
  }

  const Shell = React.component({
    name: "MountShell",
    model: Schema.Struct({}),
    message: Schema.Never
  }).make({
    init: () => ({}),
    update: {},
    view: (h) => h.el(Slot).props({ Component: h.component(ChildPage) })
  })

  // 1. SSR renders markup without ever executing `onMount` bodies.
  const ssrScope = Effect.runSync(Scope.make())
  try {
    let html = ""
    await Effect.runPromise(
      ReactHost.mountEffect(Shell, {}, (rootElement) => {
        html = renderToStaticMarkup(rootElement)
      }).pipe(
        Scope.provide(ssrScope)
      )
    )
    expect(html).toContain('data-handle-box="true"')
    expect(ssrMountCalls).toBe(0)
  } finally {
    await Effect.runPromise(Scope.close(ssrScope, Exit.void))
  }

  // 2. Live DOM mount runs `onMount` on both HandleBox (with user callback ref) and input (with Renderer.ref).
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)
  try {
    await act(async () => {
      await Effect.runPromise(
        ReactDomHost.mountEffect(Shell, {}, element).pipe(Scope.provide(scope))
      )
      await flush()
    })

    expect(ssrMountCalls).toBe(1)
    expect(seenReactRefs).toContain("pong-handle")
    expect(element.querySelector('[data-summary="true"]')?.textContent).toBe(
      "pong-handle|mount:INPUT|ref:INPUT"
    )
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
  expect(seenReactRefs[seenReactRefs.length - 1]).toBe("null")
})

test("static h.render(view) lifts into $prop with full Effect UI events, refs, onMount, child components, and Base UI cloneElement", async () => {
  const LinkRef = Renderer.ref<HTMLAnchorElement>("RenderLinkRef")
  const mountLog: Array<string> = []

  const TrackLink = Mount.make(
    "TrackLink",
    { args: { href: Schema.String } },
    (node: HTMLAnchorElement, initial, changes) =>
      Effect.gen(function* () {
        mountLog.push(`mount:${node.tagName}:${initial.href}`)
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            mountLog.push(`unmount:${initial.href}`)
          })
        )
        yield* Stream.runForEach(changes, ({ href }) =>
          Effect.sync(() => {
            mountLog.push(`href:${href}`)
          })
        )
        return Component.noop
      })
  )

  const HeaderEvents = UiSchema.TaggedEnum({
    HeaderClicked: { count: Schema.Number }
  })
  const HeaderMsg = UiSchema.TaggedEnum({ Increment: {} })

  const HeaderChild = React.component({
    name: "RenderPropHeaderChild",
    props: Schema.Struct({ title: Schema.String }),
    model: Schema.Struct({ count: Schema.Number }),
    message: HeaderMsg,
    events: HeaderEvents
  }).make({
    init: () => ({ count: 0 }),
    update: {
      Increment: ($) =>
        $.evolve({ count: (c) => c + 1 }).emit(
          HeaderEvents.HeaderClicked({ count: $.model.count + 1 })
        )
    },
    view: (h, model) =>
      h.button
        .props({
          type: "button",
          "data-header-btn": "true",
          onClick: h.event(HeaderMsg.Increment())
        })
        .children(`${h.props.title}:${model.count}`)
  })

  function Card({ header, children }: { readonly header?: ReactNode; readonly children?: ReactNode }) {
    return createElement(
      "article",
      { "data-card": "true" },
      createElement("header", null, header),
      createElement("div", null, children)
    )
  }

  const Msg = UiSchema.TaggedEnum({
    LinkClicked: {},
    SetHref: { href: Schema.String },
    HeaderReported: { count: Schema.Number },
    FocusLink: {}
  })

  const App = React.component({
    name: "StaticRenderPropApp",
    model: Schema.Struct({
      href: Schema.String,
      clicks: Schema.Number,
      headerCount: Schema.Number
    }),
    message: Msg
  }).make({
    init: ($) =>
      $.set({ href: "/v1", clicks: 0, headerCount: 0 }).run(
        ReactDomCommand.Focus.make({ ref: LinkRef }).pipe(Command.asNoop)
      ),
    update: {
      LinkClicked: ($) => $.evolve({ clicks: (c) => c + 1 }),
      SetHref: ($, { href }) => $.evolve({ href: () => href }),
      HeaderReported: ($, { count }) => $.evolve({ headerCount: () => count }),
      FocusLink: ($) => $.run(ReactDomCommand.Focus.make({ ref: LinkRef }).pipe(Command.asNoop))
    },
    view: (h, model) =>
      h.el(Card)
        .props({
          header: h.render(
            HeaderChild(h, {
              props: { title: `H(${model.href})` },
              onEmit: {
                HeaderClicked: ({ count }) => Msg.HeaderReported({ count })
              }
            })
          )
        })
        .children(
          h.el(Button)
            .props({
              nativeButton: false,
              className: "base-ui-link",
              render: h.render(
                h.a
                  .ref(LinkRef)
                  .onMount(TrackLink({ href: model.href }))
                  .props({
                    href: model.href,
                    "data-link": "true",
                    onClick: h.event(Msg.LinkClicked(), { preventDefault: true })
                  })
              )
            })
            .children(`Go (${model.clicks})`),
          h.span
            .props({ "data-state": "true" })
            .children(`clicks=${model.clicks},header=${model.headerCount}`)
        )
  })

  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  try {
    let root!: Renderer.Root<any, any, any>
    await act(async () => {
      root = await Effect.runPromise(
        ReactDomHost.mountEffect(App, {}, element).pipe(Scope.provide(scope))
      )
      await flush()
    })

    const link = element.querySelector<HTMLAnchorElement>('[data-link="true"]')!
    expect(link).not.toBeNull()
    expect(link.className).toContain("base-ui-link")
    expect(link.getAttribute("href")).toBe("/v1")
    expect(document.activeElement).toBe(link)
    expect(mountLog).toEqual(["mount:A:/v1", "href:/v1"])

    // Clicking the Base UI rendered <a> dispatches h.event with preventDefault: true.
    let clickEvent!: MouseEvent
    await act(async () => {
      clickEvent = new MouseEvent("click", { bubbles: true, cancelable: true })
      link.dispatchEvent(clickEvent)
      await flush()
    })
    expect(clickEvent.defaultPrevented).toBe(true)
    expect(element.querySelector('[data-state="true"]')?.textContent).toBe("clicks=1,header=0")

    // Child Effect component inside header: h.render(...) maintains own state and emits to parent.
    const headerBtn = element.querySelector<HTMLButtonElement>('[data-header-btn="true"]')!
    expect(headerBtn.textContent).toBe("H(/v1):0")
    await act(async () => {
      headerBtn.click()
      await flush()
    })
    expect(headerBtn.textContent).toBe("H(/v1):1")
    expect(element.querySelector('[data-state="true"]')?.textContent).toBe("clicks=1,header=1")

    // Updating parent state updates $prop children in place (preserving child model & mount).
    await act(async () => {
      root.send(Msg.SetHref({ href: "/v2" }))
      await flush()
    })
    expect(link.getAttribute("href")).toBe("/v2")
    expect(headerBtn.textContent).toBe("H(/v2):1")
    expect(mountLog).toEqual(["mount:A:/v1", "href:/v1", "href:/v2"])
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }

  expect(mountLog).toEqual(["mount:A:/v1", "href:/v1", "href:/v2", "unmount:/v1"])
})

test("dynamic h.render(fn) and function-as-child support h.event, Base UI cloneElement + nested Effect children, onMount, StrictMode, and SSR", async () => {
  const OuterLinkRef = Renderer.ref<HTMLAnchorElement>("OuterBaseUiLink")
  const itemMountLog: Array<string> = []
  let ssrMountCalls = 0

  const TrackItem = Mount.make(
    "TrackItem",
    { args: { id: Schema.String, label: Schema.String } },
    (node: HTMLLIElement, initial, changes) =>
      Effect.gen(function* () {
        ssrMountCalls++
        itemMountLog.push(`start:${node.tagName}:${initial.id}:${initial.label}`)
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            itemMountLog.push(`stop:${initial.id}`)
          })
        )
        yield* Stream.runForEach(changes, ({ id, label }) =>
          Effect.sync(() => {
            itemMountLog.push(`update:${id}:${label}`)
          })
        )
        return Component.noop
      })
  )

  const BadgeEvents = UiSchema.TaggedEnum({
    Pinged: { tag: Schema.String }
  })
  const BadgeMsg = UiSchema.TaggedEnum({ Tap: {} })

  const StatusBadge = React.component({
    name: "DynamicStatusBadge",
    props: Schema.Struct({ label: Schema.String }),
    model: Schema.Struct({ taps: Schema.Number }),
    message: BadgeMsg,
    events: BadgeEvents
  }).make({
    init: () => ({ taps: 0 }),
    update: {
      Tap: ($) =>
        $.evolve({ taps: (t) => t + 1 }).emit(
          BadgeEvents.Pinged({ tag: `${$.props.label}#${$.model.taps + 1}` })
        )
    },
    view: (h, model) =>
      h.span
        .props({
          "data-badge": "true",
          onClick: h.event((e) => {
            e.stopPropagation()
            return BadgeMsg.Tap()
          })
        })
        .children(`${h.props.label}(${model.taps})`)
  })

  function ListRenderer({
    items,
    renderItem
  }: {
    readonly items: ReadonlyArray<{ readonly id: string; readonly label: string }>
    readonly renderItem: (item: { readonly id: string; readonly label: string }) => ReactNode
  }) {
    return createElement("ul", { "data-list": "true" }, items.map((item) => renderItem(item)))
  }

  function MouseBox({
    pos,
    children
  }: {
    readonly pos: { readonly x: number; readonly y: number }
    readonly children: (pos: { readonly x: number; readonly y: number }) => ReactNode
  }) {
    return createElement("div", { "data-mouse-box": "true" }, children(pos))
  }

  const Msg = UiSchema.TaggedEnum({
    LinkClicked: {},
    BadgePinged: { tag: Schema.String },
    MouseClicked: { x: Schema.Number },
    UpdateState: { disabled: Schema.Boolean, suffix: Schema.String, x: Schema.Number },
    ClearItems: {}
  })

  const App = React.component({
    name: "DynamicRenderPropApp",
    model: Schema.Struct({
      disabled: Schema.Boolean,
      suffix: Schema.String,
      x: Schema.Number,
      showItems: Schema.Boolean,
      log: Schema.Array(Schema.String)
    }),
    message: Msg
  }).make({
    init: ($) =>
      $.set({ disabled: false, suffix: "a", x: 10, showItems: true, log: [] }).run(
        ReactDomCommand.Focus.make({ ref: OuterLinkRef }).pipe(Command.asNoop)
      ),
    update: {
      LinkClicked: ($) => $.evolve({ log: (l) => [...l, "link"] }),
      BadgePinged: ($, { tag }) => $.evolve({ log: (l) => [...l, `badge:${tag}`] }),
      MouseClicked: ($, { x }) => $.evolve({ log: (l) => [...l, `mouse:${x}`] }),
      UpdateState: ($, { disabled, suffix, x }) =>
        $.evolve({ disabled: () => disabled, suffix: () => suffix, x: () => x }),
      ClearItems: ($) => $.evolve({ showItems: () => false })
    },
    view: (h, model) =>
      h.div(
        // Base UI render callback with outer ref, h.event, AND nested Effect child component!
        h.el(Button)
          .ref(OuterLinkRef)
          .props({
            nativeButton: false,
            disabled: model.disabled,
            className: "dynamic-base-btn",
            render: h.render((props, state) => {
              const { ref, children: _children, ...rest } = props
              const link = h.a
                .props({
                  ...rest,
                  href: "/dynamic",
                  "data-dyn-link": "true",
                  "data-disabled": String(state.disabled),
                  onClick: h.event(
                    (e) => {
                      props.onClick?.(e as any)
                      return Msg.LinkClicked()
                    },
                    { preventDefault: true }
                  )
                })
                .children(
                  StatusBadge(h, {
                    props: { label: state.disabled ? "off" : "on" },
                    onEmit: {
                      Pinged: ({ tag }) => Msg.BadgePinged({ tag })
                    }
                  })
                )
              return ref == null ? link : link.ref(ref)
            })
          }),
        // Function-as-child with h.event forwarding.
        h.el(MouseBox)
          .props({ pos: { x: model.x, y: 99 } })
          .children((pos) =>
            h.button
              .props({
                type: "button",
                "data-mouse-btn": "true",
                onClick: h.event(Msg.MouseClicked({ x: pos.x }))
              })
              .children(`pos:${pos.x}`)
          ),
        // Multi-call renderItem with keyed onMount elements.
        h.el(ListRenderer).props({
          items: model.showItems
            ? [
                { id: "i1", label: `one-${model.suffix}` },
                { id: "i2", label: `two-${model.suffix}` }
              ]
            : [],
          renderItem: h.render((item) =>
            h.li
              .key(item.id)
              .props({ "data-item": item.id })
              .onMount(TrackItem({ id: item.id, label: item.label }))
              .children(item.label)
          )
        }),
        h.output.props({ "data-log": "true" }).children(model.log.join("|"))
      )
  })

  // 1. SSR renders Base UI render callback, nested Effect child, function-as-child, and list items without running onMount.
  const ssrScope = Effect.runSync(Scope.make())
  try {
    let html = ""
    await Effect.runPromise(
      ReactHost.mountEffect(App, {}, (rootElement) => {
        html = renderToStaticMarkup(rootElement)
      }).pipe(
        Scope.provide(ssrScope)
      )
    )
    expect(html).toContain('data-dyn-link="true"')
    expect(html).toContain("dynamic-base-btn")
    expect(html).toContain('data-badge="true">on(0)</span>')
    expect(html).toContain("pos:10")
    expect(html).toContain("one-a")
    expect(html).toContain("two-a")
    expect(ssrMountCalls).toBe(0)
  } finally {
    await Effect.runPromise(Scope.close(ssrScope, Exit.void))
  }

  // 2. Live DOM mount under StrictMode: verify events, Base UI cloneElement, child preservation, onMount changes, and zero React errors.
  const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {})
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)
  const reactRoot = createRoot(element)

  try {
    let root!: Renderer.Root<any, any, any>
    await act(async () => {
      root = await Effect.runPromise(
        ReactHost.mountEffect(App, {}, (rootElement) => {
          reactRoot.render(createElement(StrictMode, null, rootElement))
        }).pipe(Scope.provide(scope))
      )
      await flush()
    })

    const link = element.querySelector<HTMLAnchorElement>('[data-dyn-link="true"]')!
    expect(link).not.toBeNull()
    expect(link.className).toContain("dynamic-base-btn")
    expect(document.activeElement).toBe(link)

    // Clicking the Base UI dynamic <a> dispatches h.event with preventDefault: true.
    let linkClick!: MouseEvent
    await act(async () => {
      linkClick = new MouseEvent("click", { bubbles: true, cancelable: true })
      link.dispatchEvent(linkClick)
      await flush()
    })
    expect(linkClick.defaultPrevented).toBe(true)

    // Clicking the nested Effect child StatusBadge updates its own model AND emits to parent.
    const badge = element.querySelector<HTMLSpanElement>('[data-badge="true"]')!
    expect(badge.textContent).toBe("on(0)")
    await act(async () => {
      badge.click()
      await flush()
    })
    expect(badge.textContent).toBe("on(1)")

    // Clicking the function-as-child button dispatches with live `pos.x`.
    await act(async () => {
      element.querySelector<HTMLButtonElement>('[data-mouse-btn="true"]')!.click()
      await flush()
    })
    expect(element.querySelector('[data-log="true"]')?.textContent).toBe("link|badge:on#1|mouse:10")

    // Updating state updates StatusBadge props in place (preserving taps=1) and streams onMount arg changes.
    await act(async () => {
      root.send(Msg.UpdateState({ disabled: true, suffix: "b", x: 42 }))
      await flush()
    })
    expect(link.getAttribute("data-disabled")).toBe("true")
    expect(element.querySelector('[data-badge="true"]')?.textContent).toBe("off(1)")
    await act(async () => {
      element.querySelector<HTMLButtonElement>('[data-mouse-btn="true"]')!.click()
      await flush()
    })
    expect(element.querySelector('[data-log="true"]')?.textContent).toBe(
      "link|badge:on#1|mouse:10|mouse:42"
    )
    expect(itemMountLog).toContain("update:i1:one-b")
    expect(itemMountLog).toContain("update:i2:two-b")

    // Clearing list items closes each item's onMount Scope cleanly.
    await act(async () => {
      root.send(Msg.ClearItems())
      await flush()
    })
    expect(itemMountLog).toContain("stop:i1")
    expect(itemMountLog).toContain("stop:i2")
    expect(errorSpy).not.toHaveBeenCalled()
  } finally {
    errorSpy.mockRestore()
    await act(async () => {
      reactRoot.unmount()
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("dynamic render callbacks reject Effect UI refs with an actionable error", () => {
  const BadRef = Renderer.ref<HTMLDivElement>("BadDynamicRef")
  const Box = ({ children }: { readonly children: () => ReactNode }) => createElement("div", null, children())
  const App = React.component({
    name: "BadDynamicRefApp",
    model: Schema.Void,
    message: Schema.Never
  }).make({
    init: () => undefined,
    update: {},
    view: (h) => h.el(Box).children(() => h.div.ref(BadRef))
  })

  const scope = Effect.runSync(Scope.make())
  try {
    expect(() =>
      Effect.runSync(
        ReactHost.mountEffect(App, {}, (rootElement) => {
          renderToStaticMarkup(rootElement)
        }).pipe(Scope.provide(scope))
      )
    ).toThrow(
      "Effect UI refs are not supported inside dynamic render callbacks"
    )
  } finally {
    Effect.runSync(Scope.close(scope, Exit.void))
  }
})

test("nested object props containing h.render(fn) (e.g. NitroUI List renderers) dispatch events and mount Effect child components", async () => {
  const RowEvents = UiSchema.TaggedEnum({ Selected: { id: Schema.Number } })
  const RowMsg = UiSchema.TaggedEnum({ Tap: {} })

  const Row = React.component({
    name: "NestedRendererRow",
    props: Schema.Struct({ id: Schema.Number, title: Schema.String }),
    model: Schema.Struct({}),
    message: RowMsg,
    events: RowEvents
  }).make({
    init: () => ({}),
    update: {
      Tap: ($) => $.emit(RowEvents.Selected({ id: $.props.id }))
    },
    view: (h) =>
      h.button
        .props({
          type: "button",
          "data-row": String(h.props.id),
          onClick: h.event(RowMsg.Tap())
        })
        .children(h.props.title)
  })

  function ListLike({
    items,
    renderers
  }: {
    readonly items: ReadonlyArray<{ readonly id: number; readonly title: string }>
    readonly renderers: {
      readonly post: (info: { readonly item: { readonly id: number; readonly title: string } }) => ReactNode
    }
  }) {
    return createElement(
      "div",
      { "data-list": "true" },
      items.map((item) => createElement("div", { key: item.id }, renderers.post({ item })))
    )
  }

  const Msg = UiSchema.TaggedEnum({ Picked: { id: Schema.Number } })
  const App = React.component({
    name: "NestedRenderersApp",
    model: Schema.Struct({ picked: Schema.Number }),
    message: Msg
  }).make({
    init: () => ({ picked: 0 }),
    update: {
      Picked: ($, { id }) => $.evolve({ picked: () => id })
    },
    view: (h, model) =>
      h.div(
        h.el(ListLike).props({
          items: [
            { id: 1, title: "First" },
            { id: 2, title: "Second" }
          ],
          renderers: {
            post: h.render(({ item }) =>
              Row(h, {
                props: { id: item.id, title: item.title },
                onEmit: { Selected: ({ id }) => Msg.Picked({ id }) }
              })
            )
          }
        }),
        h.span.props({ "data-picked": "true" }).children(String(model.picked))
      )
  })

  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)
  try {
    await act(async () => {
      await Effect.runPromise(
        ReactDomHost.mountEffect(App, {}, element).pipe(Scope.provide(scope))
      )
      await flush()
    })

    await act(async () => {
      element.querySelector<HTMLButtonElement>('[data-row="2"]')!.click()
      await flush()
    })
    expect(element.querySelector('[data-picked="true"]')?.textContent).toBe("2")
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("h.render(fn) inside arrays of object literals (e.g. table column definitions) dispatches events and mounts Effect children", async () => {
  const RowEvents = UiSchema.TaggedEnum({ Selected: { id: Schema.Number } })
  const RowMsg = UiSchema.TaggedEnum({ Tap: {} })

  const Row = React.component({
    name: "ColumnCellRow",
    props: Schema.Struct({ id: Schema.Number }),
    model: Schema.Struct({}),
    message: RowMsg,
    events: RowEvents
  }).make({
    init: () => ({}),
    update: {
      Tap: ($) => $.emit(RowEvents.Selected({ id: $.props.id }))
    },
    view: (h) =>
      h.button
        .props({ type: "button", "data-row": String(h.props.id), onClick: h.event(RowMsg.Tap()) })
        .children("Pick")
  })

  interface Item {
    readonly id: number
    readonly title: string
  }

  function TableLike({
    items,
    columns
  }: {
    readonly items: ReadonlyArray<Item>
    readonly columns: ReadonlyArray<{ readonly id: string; readonly cell: (item: Item) => ReactNode }>
  }) {
    return createElement(
      "table",
      null,
      createElement(
        "tbody",
        null,
        items.map((item) =>
          createElement("tr", { key: item.id }, columns.map((column) => createElement("td", { key: column.id }, column.cell(item))))
        )
      )
    )
  }

  const Msg = UiSchema.TaggedEnum({ Picked: { id: Schema.Number } })
  const App = React.component({
    name: "ColumnCellsApp",
    model: Schema.Struct({ picked: Schema.Number }),
    message: Msg
  }).make({
    init: () => ({ picked: 0 }),
    update: {
      Picked: ($, { id }) => $.evolve({ picked: () => id })
    },
    view: (h, model) =>
      h.div(
        h.el(TableLike).props({
          items: [
            { id: 1, title: "First" },
            { id: 2, title: "Second" }
          ],
          columns: [
            { id: "title", cell: h.render((item: Item) => h.strong(item.title)) },
            {
              id: "pick",
              cell: h.render((item: Item) =>
                Row(h, { props: { id: item.id }, onEmit: { Selected: ({ id }) => Msg.Picked({ id }) } })
              )
            }
          ]
        }),
        h.span.props({ "data-picked": "true" }).children(String(model.picked))
      )
  })

  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)
  try {
    await act(async () => {
      await Effect.runPromise(
        ReactDomHost.mountEffect(App, {}, element).pipe(Scope.provide(scope))
      )
      await flush()
    })
    expect(Array.from(element.querySelectorAll("strong"), (node) => node.textContent)).toEqual(["First", "Second"])

    await act(async () => {
      element.querySelector<HTMLButtonElement>('[data-row="2"]')!.click()
      await flush()
    })
    expect(element.querySelector('[data-picked="true"]')?.textContent).toBe("2")
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("h.event nested in arrays of object literals (e.g. a notification list's items) dispatches and keeps a stable callback per path", async () => {
  interface Notice {
    readonly id: string
    readonly content: string
    readonly onDismiss: (event: { readonly reason: string }) => void
  }

  const seen: Array<ReadonlyArray<Notice["onDismiss"]>> = []
  function NoticeList({ items }: { readonly items: ReadonlyArray<Notice> }) {
    seen.push(items.map((item) => item.onDismiss))
    return createElement(
      "ul",
      null,
      items.map((item) =>
        createElement(
          "li",
          { key: item.id },
          item.content,
          createElement("button", {
            type: "button",
            "data-dismiss": item.id,
            onClick: () => item.onDismiss({ reason: "button" })
          })
        )
      )
    )
  }

  const Msg = UiSchema.TaggedEnum({
    Dismissed: { id: Schema.String, reason: Schema.String },
    Bumped: {}
  })
  const App = React.component({
    name: "NoticesApp",
    model: Schema.Struct({ ids: Schema.Array(Schema.String), bumps: Schema.Number, reasons: Schema.Array(Schema.String) }),
    message: Msg
  }).make({
    init: () => ({ ids: ["a", "b", "c"], bumps: 0, reasons: [] }),
    update: {
      Dismissed: ($, { id, reason }) =>
        $.evolve({ ids: (ids) => ids.filter((each) => each !== id), reasons: (reasons) => [...reasons, reason] }),
      Bumped: ($) => $.evolve({ bumps: (n) => n + 1 })
    },
    view: (h, model) =>
      h.div(
        h.el(NoticeList).props({
          items: model.ids.map((id) => ({
            id,
            content: `Notice ${id}`,
            onDismiss: h.event((event: { readonly reason: string }) => Msg.Dismissed({ id, reason: event.reason }))
          }))
        }),
        h.button.props({ type: "button", "data-bump": "true", onClick: h.event(Msg.Bumped()) }).children(String(model.bumps))
      )
  })

  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)
  const click = (selector: string) =>
    act(async () => {
      element.querySelector<HTMLButtonElement>(selector)!.click()
      await flush()
    })
  const notices = () => Array.from(element.querySelectorAll("li"), (node) => node.textContent)
  try {
    await act(async () => {
      await Effect.runPromise(ReactDomHost.mountEffect(App, {}, element).pipe(Scope.provide(scope)))
      await flush()
    })
    expect(notices()).toEqual(["Notice a", "Notice b", "Notice c"])
    for (const callback of seen.at(-1)!) expect(typeof callback).toBe("function")

    // Re-rendering rebuilds the items, but each path keeps its callback.
    const before = seen.at(-1)!
    await click('[data-bump="true"]')
    expect(element.querySelector('[data-bump="true"]')?.textContent).toBe("1")
    expect(seen.at(-1)).toEqual(before)
    seen.at(-1)!.forEach((callback, index) => expect(callback).toBe(before[index]))

    // The callback passes its arguments through and dispatches this item's message.
    await click('[data-dismiss="b"]')
    expect(notices()).toEqual(["Notice a", "Notice c"])

    // Paths are positions: once "a" is gone, the first callback dismisses "c".
    await click('[data-dismiss="a"]')
    expect(notices()).toEqual(["Notice c"])
    await act(async () => {
      seen.at(-1)![0]!({ reason: "direct" })
      await flush()
    })
    expect(notices()).toEqual([])
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("h.component nested in prop objects (e.g. a page builder's config.components.X.render) keeps a stable bridged component per path", async () => {
  const CounterMsg = UiSchema.TaggedEnum({ Bumped: {} })
  const Counter = React.component({
    name: "NestedCounterBlock",
    props: Schema.Struct({ label: Schema.String }),
    model: Schema.Struct({ count: Schema.Number }),
    message: CounterMsg
  }).make({
    init: () => ({ count: 0 }),
    update: {
      Bumped: ($) => $.evolve({ count: (count) => count + 1 })
    },
    view: (h, model) =>
      h.button
        .props({ type: "button", "data-counter": h.props.label, onClick: h.event(CounterMsg.Bumped()) })
        .children(`${h.props.label}: ${model.count}`)
  })

  interface BlockConfig {
    readonly render: ComponentType<{ readonly label: string }>
  }

  const seenRenderTypes = new Set<unknown>()
  function PageBuilder({
    config,
    content
  }: {
    readonly config: { readonly components: Record<string, BlockConfig> }
    readonly content: ReadonlyArray<{ readonly type: string; readonly label: string }>
  }) {
    return createElement(
      "main",
      null,
      content.map((block, index) => {
        const Render = config.components[block.type]!.render
        seenRenderTypes.add(Render)
        return createElement(Render, { key: index, label: block.label })
      })
    )
  }

  const Msg = UiSchema.TaggedEnum({ Ticked: {} })
  const App = React.component({
    name: "NestedComponentApp",
    model: Schema.Struct({ ticks: Schema.Number }),
    message: Msg
  }).make({
    init: () => ({ ticks: 0 }),
    update: {
      Ticked: ($) => $.evolve({ ticks: (ticks) => ticks + 1 })
    },
    view: (h, model) =>
      h.div(
        h.el(PageBuilder).props({
          config: {
            components: {
              Counter: { render: h.component(Counter) },
              Banner: {
                render: h.component((h, props: { readonly label: string }) =>
                  h.p.props({ "data-banner": "true" }).children(`${props.label} after ${model.ticks} ticks`)
                )
              }
            }
          },
          content: [
            { type: "Counter", label: "first" },
            { type: "Banner", label: "news" },
            { type: "Counter", label: "second" }
          ]
        }),
        h.button.props({ type: "button", "data-tick": "true", onClick: h.event(Msg.Ticked()) }).children("tick")
      )
  })

  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)
  const click = async (selector: string) => {
    await act(async () => {
      element.querySelector<HTMLButtonElement>(selector)!.click()
      await flush()
    })
  }
  try {
    await act(async () => {
      await Effect.runPromise(ReactDomHost.mountEffect(App, {}, element).pipe(Scope.provide(scope)))
      await flush()
    })
    expect(element.querySelector('[data-counter="first"]')?.textContent).toBe("first: 0")
    expect(element.querySelector('[data-banner="true"]')?.textContent).toBe("news after 0 ticks")

    await click('[data-counter="first"]')
    await click('[data-counter="first"]')
    await click('[data-counter="second"]')
    expect(element.querySelector('[data-counter="first"]')?.textContent).toBe("first: 2")
    expect(element.querySelector('[data-counter="second"]')?.textContent).toBe("second: 1")

    // Re-rendering the parent rebuilds the config literal, but each nested
    // marker resolves to the same React component, so block state survives
    // and render functions see the latest parent model.
    await click('[data-tick="true"]')
    await click('[data-tick="true"]')
    expect(element.querySelector('[data-counter="first"]')?.textContent).toBe("first: 2")
    expect(element.querySelector('[data-counter="second"]')?.textContent).toBe("second: 1")
    expect(element.querySelector('[data-banner="true"]')?.textContent).toBe("news after 2 ticks")
    expect(seenRenderTypes.size).toBe(2)
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("one children list mixing a library's React element with Effect UI views renders both and dispatches", async () => {
  // A library render prop that hands over a ready-made React element.
  function FileRow({ renderRow }: { readonly renderRow: (icon: ReactElement) => ReactNode }) {
    return createElement("div", null, renderRow(createElement("i", { "data-icon": "file" }, "📄")))
  }

  const Msg = UiSchema.TaggedEnum({ Deleted: {} })
  const App = React.component({
    name: "MixedChildrenApp",
    model: Schema.Struct({ deleted: Schema.Number }),
    message: Msg
  }).make({
    init: () => ({ deleted: 0 }),
    update: { Deleted: ($) => $.evolve({ deleted: (n) => n + 1 }) },
    view: (h, model) =>
      h.el(FileRow).props({
        renderRow: h.render((icon: ReactElement) =>
          h.p(
            icon,
            h.span(`notes.txt (${model.deleted})`),
            h.button.props({ type: "button", onClick: h.event(Msg.Deleted()) }).children("Delete")
          )
        )
      })
  })

  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)
  try {
    await act(async () => {
      await Effect.runPromise(ReactDomHost.mountEffect(App, {}, element).pipe(Scope.provide(scope)))
      await flush()
    })
    expect(element.querySelector("p")?.innerHTML).toBe(
      '<i data-icon="file">📄</i><span>notes.txt (0)</span><button type="button">Delete</button>'
    )
    await act(async () => {
      element.querySelector("button")!.click()
      await flush()
    })
    expect(element.querySelector("span")?.textContent).toBe("notes.txt (1)")
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

const RuntimeAuditEmpty = React.component({ name: "RuntimeAuditEmpty", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => h.span.children("Ready")
})

test("an embedded component mounts in StrictMode without errors or warnings, follows its props and releases on unmount", async () => {
  let release!: () => void
  const ready = new Promise<void>((resolve) => { release = resolve })
  let acquired = 0
  let released = 0
  const Message = UiSchema.TaggedEnum({ Incremented: {} })
  const Counter = React.component({
    name: "SuspendedCounter",
    props: Schema.Struct({ label: Schema.String }),
    model: Schema.Number,
    message: Message
  }).make({
    init: () => 0,
    update: { Incremented: ($) => $.model + 1 },
    view: (h, count) => h.button.props({ onClick: h.event(Message.Incremented()) }).children(`${h.props.label}: ${count}`)
  })
  const EmbeddedCounter = ReactHost.toReactComponent(Counter, () => "counter", Layer.effectDiscard(Effect.acquireRelease(
    Effect.promise(() => ready).pipe(Effect.andThen(Effect.sync(() => { acquired++ }))),
    () => Effect.sync(() => { released++ })
  )))
  const element = document.createElement("div")
  document.body.append(element)
  const root = createRoot(element)
  const errors = vi.spyOn(console, "error").mockImplementation(() => {})
  const warnings = vi.spyOn(console, "warn").mockImplementation(() => {})
  const render = (label: string) => root.render(createElement(StrictMode, null,
    createElement(Suspense, { fallback: "Loading" }, createElement(EmbeddedCounter, { label }))))

  try {
    await act(async () => { render("Count") })
    expect(element.textContent).toBe("Loading")

    await act(async () => {
      release()
      await flush()
    })
    expect(element.textContent).toBe("Count: 0")
    // StrictMode's simulated unmount and remount keeps the same tree.
    expect(acquired).toBe(1)
    expect(released).toBe(0)
    await act(async () => { element.querySelector("button")!.click() })
    expect(element.textContent).toBe("Count: 1")
    await act(async () => {
      render("Clicks")
      await flush()
    })
    expect(element.textContent).toBe("Clicks: 1")
    await act(async () => {
      root.unmount()
      await flush()
    })
    expect(released).toBe(1)
    expect(errors).not.toHaveBeenCalled()
    expect(warnings).not.toHaveBeenCalled()
  } finally {
    errors.mockRestore()
    warnings.mockRestore()
    element.remove()
  }
})

test("toReactComponent releases acquired services when mounting fails", async () => {
  let released = 0
  const layer = Layer.effectDiscard(Effect.gen(function* () {
    yield* Effect.acquireRelease(Effect.void, () => Effect.sync(() => { released++ }))
    return yield* Effect.fail("build failed")
  }))
  const Embedded = ReactHost.toReactComponent(RuntimeAuditEmpty, () => "empty", layer)
  const element = document.createElement("div")
  const caught: Array<unknown> = []
  class Boundary extends ReactComponent<{ readonly children: ReactNode }, { readonly failed: boolean }> {
    override state = { failed: false }
    static getDerivedStateFromError() {
      return { failed: true }
    }
    override componentDidCatch(error: unknown) {
      caught.push(error)
    }
    override render() {
      return this.state.failed ? "Failed" : this.props.children
    }
  }
  const root = createRoot(element)
  const errors = vi.spyOn(console, "error").mockImplementation(() => {})
  try {
    await act(async () => {
      root.render(createElement(Boundary, null,
        createElement(Suspense, { fallback: "Loading" }, createElement(Embedded))))
      await flush()
    })
    expect(element.textContent).toBe("Failed")
    expect(caught).toHaveLength(1)
    expect(released).toBe(1)
  } finally {
    errors.mockRestore()
    await act(async () => root.unmount())
  }
  expect(released).toBe(1)
})

test("a tree whose render never commits is released after releaseUnclaimedAfter", async () => {
  let acquired = 0
  let released = 0
  const layer = Layer.effectDiscard(Effect.gen(function* () {
    yield* Effect.acquireRelease(
      Effect.sync(() => { acquired++ }),
      () => Effect.sync(() => { released++ })
    )
    yield* Effect.never
  }))
  const Embedded = ReactHost.toReactComponent(RuntimeAuditEmpty, () => "empty", layer, { releaseUnclaimedAfter: "30 millis" })
  const element = document.createElement("div")
  const root = createRoot(element)
  await act(async () => {
    root.render(createElement(Suspense, { fallback: "Loading" }, createElement(Embedded)))
    await flush()
  })
  expect(element.textContent).toBe("Loading")
  expect(acquired).toBe(1)
  await act(async () => { root.unmount() })
  expect(released).toBe(0)
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
  expect(released).toBe(1)
})

test("a transition that renders an embedded component waits for its tree to mount", async () => {
  let release!: () => void
  const ready = new Promise<void>((resolve) => { release = resolve })
  const Embedded = ReactHost.toReactComponent(RuntimeAuditEmpty, () => "empty", Layer.effectDiscard(Effect.promise(() => ready)))
  let show!: () => void
  function App() {
    const [visible, setVisible] = useState(false)
    const [isPending, startTransition] = useTransition()
    show = () => startTransition(() => setVisible(true))
    return [
      isPending ? "Pending " : "",
      createElement(Suspense, { key: "content", fallback: "Loading" }, visible ? createElement(Embedded) : "Before")
    ]
  }
  const element = document.createElement("div")
  const root = createRoot(element)
  try {
    await act(async () => { root.render(createElement(App)) })
    expect(element.textContent).toBe("Before")

    await act(async () => {
      show()
      await flush()
    })
    expect(element.textContent).toBe("Pending Before")

    await act(async () => {
      release()
      await flush()
    })
    expect(element.textContent).toBe("Ready")
  } finally {
    await act(async () => root.unmount())
  }
})

test("an embedded component whose Layer needs nothing asynchronous renders without showing the fallback", async () => {
  const Embedded = ReactHost.toReactComponent(RuntimeAuditEmpty, () => "empty", Layer.empty)
  const element = document.createElement("div")
  const root = createRoot(element)
  const shown: Array<string> = []
  const observer = new MutationObserver(() => { shown.push(element.textContent ?? "") })
  observer.observe(element, { subtree: true, childList: true, characterData: true })
  try {
    await act(async () => {
      root.render(createElement(Suspense, { fallback: "Loading" }, createElement(Embedded)))
    })
    expect(element.textContent).toBe("Ready")
    expect(shown).not.toContain("Loading")
  } finally {
    observer.disconnect()
    await act(async () => root.unmount())
  }
})

function Content({ content }: { content?: ReactNode }) {
  return createElement("section", null, content ? content : "Fallback")
}

function NestedContent({ options }: { options: { content?: ReactNode } }) {
  return createElement(Content, { content: options.content })
}

const DirectSlot = React.component({
  name: "DirectSlot",
  model: Schema.Void,
  message: Schema.Never,
  slots: ["content"]
}).make({
  init: () => undefined,
  update: {},
  view: (h) => h.el(Content).props({ content: h.render(h.slots.content) })
})

const NestedSlot = React.component({
  name: "NestedSlot",
  model: Schema.Void,
  message: Schema.Never,
  slots: ["content"]
}).make({
  init: () => undefined,
  update: {},
  view: (h) => h.el(NestedContent).props({ options: { content: h.render(h.slots.content) } })
})

test.each([
  { path: "top-level", component: DirectSlot },
  { path: "nested", component: NestedSlot }
].flatMap(({ path, component }) => [
  { path, component, supplied: true },
  { path, component, supplied: false }
]))("slot render props support $path content (supplied=$supplied)", async ({ component: Slot, supplied }) => {
  const App = React.component({
    name: "SlotPropApp",
    model: Schema.Void,
    message: Schema.Never
  }).make({
    init: () => undefined,
    update: {},
    view: (h) => supplied
      ? Slot(h, { slots: { content: h.span("Content") } })
      : Slot(h, {})
  })
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  try {
    await act(async () => {
      await Effect.runPromise(
        ReactHost.mountEffect(App, {}, (rootElement) => {
          const root = createRoot(element)
          root.render(rootElement)
          return () => root.unmount()
        }).pipe(Scope.provide(scope))
      )
    })
    expect(element.innerHTML).toBe(supplied
      ? "<section><span>Content</span></section>"
      : "<section>Fallback</section>")
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
  }
})

test.each([
  ["empty text", "", "Fallback"],
  ["null", null, "Fallback"],
  ["undefined", undefined, "Fallback"],
  ["false", false, "Fallback"],
  ["empty array", [], "Fallback"],
  ["zero text", "0", "0"],
  ["whitespace", " ", " "]
] as const)("rendered slot props preserve truthiness for %s", async (_name, content, expected) => {
  const App = React.component({
    name: "SlotContentApp",
    model: Schema.Boolean,
    message: Schema.Literal("Toggle")
  }).make({
    init: () => true,
    update: ($) => !$.model,
    view: (h, supplied) => h.div(
      DirectSlot(h, { slots: { content: supplied ? content : null } }),
      NestedSlot(h, { slots: { content: supplied ? content : null } })
    )
  })
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  try {
    let app!: Renderer.Root<boolean, "Toggle", {}>
    await act(async () => {
      app = await Effect.runPromise(
        ReactHost.mountEffect(App, {}, (rootElement) => {
          const root = createRoot(element)
          root.render(rootElement)
          return () => root.unmount()
        }).pipe(Scope.provide(scope))
      )
    })
    expect(Array.from(element.querySelectorAll("section"), (section) => section.textContent))
      .toEqual([expected, expected])
    await act(async () => { app.send("Toggle") })
    expect(Array.from(element.querySelectorAll("section"), (section) => section.textContent))
      .toEqual(["Fallback", "Fallback"])
    await act(async () => { app.send("Toggle") })
    expect(Array.from(element.querySelectorAll("section"), (section) => section.textContent))
      .toEqual([expected, expected])
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
  }
})

test("static render props in nested arrays preserve child state and events across parent updates", async () => {
  const untouched = Object.freeze({ label: "unchanged" })
  function List({ items }: { items: ReadonlyArray<{ content: ReactNode; metadata: typeof untouched }> }) {
    expect(items[0]!.metadata).toBe(untouched)
    return createElement("section", null, items[0]!.content)
  }
  const Counter = React.component({
    name: "NestedPropCounter",
    model: Schema.Number,
    message: Schema.Literal("Increment")
  }).make({
    init: () => 0,
    update: ($) => $.model + 1,
    view: (h, count) => h.button.props({ onClick: h.event("Increment") }).children(`Count: ${count}`)
  })
  const App = React.component({
    name: "NestedPropListApp",
    model: Schema.Boolean,
    message: Schema.Literal("Toggle")
  }).make({
    init: () => true,
    update: ($) => !$.model,
    view: (h, visible) => h.div(
      h.button.props({ onClick: h.event("Toggle") }).children("Toggle"),
      h.el(List).props({
        items: Object.freeze([
          Object.freeze({
            content: h.render([h.span(visible ? "Visible" : "Hidden"), Counter(h, {})]),
            metadata: untouched
          })
        ])
      })
    )
  })
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  try {
    await act(async () => {
      await Effect.runPromise(
        ReactHost.mountEffect(App, {}, (rootElement) => {
          const root = createRoot(element)
          root.render(rootElement)
          return () => root.unmount()
        }).pipe(Scope.provide(scope))
      )
    })
    const counter = element.querySelector("section button")!
    await act(async () => { (counter as HTMLButtonElement).click() })
    expect(counter.textContent).toBe("Count: 1")
    await act(async () => { element.querySelector("button")!.click() })
    expect(element.querySelector("section")!.textContent).toBe("HiddenCount: 1")
    expect(element.querySelector("section button")).toBe(counter)
    await act(async () => { (counter as HTMLButtonElement).click() })
    expect(counter.textContent).toBe("Count: 2")
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
  }
})

test("nested static render props preserve lazy content identity without allocating dynamic dispatch", async () => {
  let lazyCalls = 0
  let leafRenders = 0
  const receivedContent: ReactNode[] = []
  function Leaf() {
    leafRenders++
    return createElement("span", null, "Stable")
  }
  function Frame({ count, options }: { count: number; options: { content: ReactNode } }) {
    receivedContent.push(options.content)
    return createElement("section", null, String(count), options.content)
  }
  const lazyContent = (h: React.H<"Increment">) => {
    lazyCalls++
    return h.el(Leaf)
  }
  const lazyTail = (h: React.H<"Increment">) => h.span("Tail")
  const App = React.component({
    name: "LazyNestedPropApp",
    model: Schema.Number,
    message: Schema.Literal("Increment")
  }).make({
    init: () => 0,
    update: ($) => $.model + 1,
    view: (h, count) => h.el(Frame).props({
      count,
      options: { content: h.render([h.lazy(lazyContent), h.lazy(lazyTail)]) }
    })
  })
  const internal = makeInternalHost()
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  const root = createRoot(element)
  try {
    let app!: Renderer.Root<number, "Increment", {}>
    await act(async () => {
      app = await Effect.runPromise(mountInternalEffect(App, {}, internal).pipe(Scope.provide(scope)))
      root.render(createElement(internal.Root))
    })
    await act(async () => { app.send("Increment") })
    await act(async () => { app.send("Increment") })
    expect(element.textContent).toBe("2StableTail")
    expect(lazyCalls).toBe(1)
    expect(leafRenders).toBe(1)
    expect(receivedContent).toHaveLength(3)
    expect(receivedContent.every((content) => content === receivedContent[0])).toBe(true)
    const checkDispatch = (node: HostNode): void => {
      expect(node.renderDispatch).toBeUndefined()
      expect(node.events?.handlers["$renderDispatch"]).toBeUndefined()
      node.children.forEach(checkDispatch)
    }
    checkDispatch(internal.container)
  } finally {
    await act(async () => {
      root.unmount()
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
  }
})

test("ReactHost.mount runs the render cleanup function when its Scope closes", async () => {
  const App = React.component({
    name: "CleanupApp",
    model: Schema.Void,
    message: Schema.Never
  }).make({
    init: () => undefined,
    update: {},
    view: (h) => h.span("Mounted")
  })
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  let cleanups = 0
  try {
    await act(async () => {
      await Effect.runPromise(
        Layer.buildWithScope(
          ReactHost.mount(App, {}, (rootElement) => {
            const root = createRoot(element)
            root.render(rootElement)
            return () => {
              cleanups++
              root.unmount()
            }
          }),
          scope
        )
      )
    })
    expect(element.textContent).toBe("Mounted")
    expect(cleanups).toBe(0)
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    expect(cleanups).toBe(1)
    expect(element.textContent).toBe("")
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
  }
})
