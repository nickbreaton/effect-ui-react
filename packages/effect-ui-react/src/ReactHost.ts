import { Renderer, Subscription, type View } from "effect/ui"
import type { Component } from "effect/ui"
import type * as AsyncResult from "effect/reactivity/AsyncResult"
import * as AtomRegistry from "effect/reactivity/AtomRegistry"
import { Context, Effect, Exit, Fiber, Layer, Option, Predicate, Queue, Schema, Scope, Stream } from "effect"
import {
  createElement,
  Fragment,
  isValidElement,
  useEffect,
  use,
  useLayoutEffect,
  useSyncExternalStore,
  type ComponentType,
  type ReactElement,
  type ReactPromise,
  type ReactNode
} from "react"
import * as React from "./React.js"
import {
  containsComponentMarker,
  ReactHostContext,
  type BoundaryStore,
  type ComponentBridgeCache,
  type RenderBridgeCacheEntry,
  type EffectComponentAny,
  type HostBridgeContext,
  type DynamicNodeSource,
  type RenderSource,
  type Source,
  type SubtreeHandle
} from "./internal/react-component-bridge.js"
import { makePlacementBridge, type PlacementHandle, type PlacementTarget } from "./internal/child-placement.js"
import { renderView } from "./internal/render-view.js"
import { type EventHandlerCache, toReactElement } from "./internal/to-react-element.js"

const useIsomorphicLayoutEffect =
  typeof globalThis !== "undefined" && "document" in globalThis ? useLayoutEffect : useEffect

const HostNodeBrand = Symbol.for("effect-ui-react/host-node")

function isHostNode(value: unknown): value is HostNode {
  return Predicate.isObject(value) && HostNodeBrand in value
}

interface MountArgsChannel {
  readonly make: (args: unknown) => unknown
  readonly close: (handle: unknown) => void
  readonly changes: (handle: unknown) => Stream.Stream<unknown>
}

interface InternalIssuedMount {
  readonly args: unknown
  readonly "~args": MountArgsChannel
  readonly run: (
    node: unknown,
    args: unknown,
    changes: Stream.Stream<unknown>,
    send: (result: unknown) => Effect.Effect<void>
  ) => Effect.Effect<void>
}

interface InternalHostMount {
  readonly path: string
  readonly node: HostNode
  readonly mount: InternalIssuedMount
  readonly scope: Scope.Scope
  args: unknown
}

interface BoundaryProps {
  readonly boundary: BoundaryState
  readonly bridge?: HostBridgeContext | undefined
}

interface BoundaryState {
  readonly listeners: Set<() => void>
  readonly firstCommitWaiters: Set<() => void>
  readonly store: BoundaryStore
  committed: boolean
  dirty: boolean
  snapshot: ReactNode
}

/**
 * Virtual host node owned by `ReactHost`. React creates the real target nodes
 * (DOM elements, imperative handles, Three.js objects, etc.) when rendering.
 */
export interface HostNode {
  readonly [HostNodeBrand]: true
  id: number
  tag: string
  text?: string
  attrs: Record<string, string>
  props: Record<string, unknown>
  children: HostNode[]
  parent?: HostNode
  events?: Renderer.Events
  /** Mounted target instance captured by React's ref callback, when attached. */
  refTarget?: unknown
  /** @internal */
  dirty: boolean
  /** @internal */
  cached?: ReactNode
  /** @internal */
  handlerCache?: EventHandlerCache
  /** @internal */
  componentCache?: ComponentBridgeCache
  /** @internal */
  boundary?: BoundaryState
  /** @internal */
  refCallback?: (instance: unknown) => void
  /** @internal */
  renderDispatch?: (msg: unknown) => void
  /** @internal */
  placementBridge?: HostBridgeContext
}

export interface RootProps {
  readonly children?: ReactNode
}

/**
 * Extensibility hooks for renderer-specific adapters (such as `effect-ui-react/dom`
 * or `effect-ui-nitro`).
 */
export interface Options {
  /** Called synchronously right before an event handler dispatches into Effect UI. */
  readonly onBeforeDispatch?: ((payload: unknown) => void) | undefined
  /** Called inside React's post-commit layout effect before resolving `React.Host.afterCommit` waiters. */
  readonly onAfterCommit?: (() => void) | undefined
  /** Optional head sink invoked whenever Effect UI folds document/host head entries. */
  readonly head?: ((head: unknown) => void) | undefined
  /** Controlled prop names; defaults to `new Set(["value", "checked", "selected"])`. */
  readonly controlled?: ReadonlySet<string> | undefined
}

export interface Instance {
  readonly host: Renderer.Host<HostNode>
  readonly reactHost: React.HostService
  readonly layer: Layer.Layer<Renderer.Renderer | React.Host>
  readonly container: HostNode
  readonly Root: ComponentType<RootProps>
  /** Attaches the live Effect `Context` so bridged `h.component` subtrees inherit app services. */
  readonly setContext: (context: Context.Context<any>) => void
}

export type ReactRoot<V> = [Renderer.HostOf<V>] extends [React.Host]
  ? unknown
  : {
      readonly "ReactHost mounts React elements. This root's vocabulary needs": Renderer.HostOf<V>
    }

export interface MountOptions<V extends View.Elements, RF = never, Events = unknown> {
  readonly key?: string | undefined
  readonly fallback?:
    | ((failure: AsyncResult.Failure<never, unknown>, h: View.WithTags<never, {}, V>) => View.Content<never, RF>)
    | undefined
  readonly query?: Renderer.QueryOptions | undefined
  readonly head?: boolean | undefined
  readonly onEmit?: ((event: Events) => void) | undefined
}

/** Mounts into an existing host for the current Scope, inheriting application services. */
export const mountEffect = Effect.fnUntraced(function* <
  Name extends string, Props, Model, Msg, Events, R, V extends View.Elements, RF = never, RP = never
>(
  component: Component.Members<Name, Props, Model, Msg, Events, R, V, any> & ReactRoot<V>,
  props: Component.PropsInput<Props, never, RP>,
  renderer: Instance,
  options?: MountOptions<V, RF, Events>
): Effect.fn.Return<Renderer.Root<Model, Msg, Props>, never, Exclude<R | RF | RP, React.Host> | Scope.Scope> {
  const outerContext = yield* Effect.context<never>()
  const hostContext = yield* Layer.build(renderer.layer)
  const fullContext = Context.merge(outerContext, hostContext)
  renderer.setContext(fullContext)
  return yield* Renderer.mount(component, props, renderer.container, options).pipe(
    Effect.provide(fullContext)
  ) as Effect.Effect<Renderer.Root<Model, Msg, Props>, never, Exclude<R | RF | RP, React.Host> | Scope.Scope>
})

/** A scoped application mount; closing the Layer unmounts the Effect tree. */
export function mount<
  Name extends string, Props, Model, Msg, Events, R, V extends View.Elements, RF = never, RP = never
>(
  component: Component.Members<Name, Props, Model, Msg, Events, R, V, any> & ReactRoot<V>,
  props: Component.PropsInput<Props, never, RP>,
  renderer: Instance,
  options?: MountOptions<V, RF, Events>
): Layer.Layer<never, never, Exclude<R | RF | RP, React.Host>> {
  return Layer.effectDiscard(mountEffect(component, props, renderer, options))
}

/** An Effect UI tree mounted outside React, with a component an existing React app renders. */
export interface Embedded<Model, Msg, Props> {
  /** Renders the tree. Suspends until it has mounted, and throws to the nearest error boundary if mounting fails. */
  readonly Component: ComponentType
  /** The mounted tree, for driving it from outside React (`send`, `setProps`, `model`). */
  readonly root: Promise<Renderer.Root<Model, Msg, Props>>
  /** Unmounts the tree and releases everything `layer` built. */
  readonly dispose: () => Promise<void>
}

/**
 * Starts `component` with the services `layer` builds, for an existing React
 * app (or a platform that renders one root component) to render through the
 * returned `Component`. Call it once, at module level: every rendered
 * `Component` shows this one tree, which lives until `dispose` is called.
 */
export function make<
  Name extends string, Props, Model, Msg, Events, R, V extends View.Elements, E, RF = never, RP = never
>(
  component: Component.Members<Name, Props, Model, Msg, Events, R, V, any> & ReactRoot<V>,
  props: Component.PropsInput<Props, never, RP>,
  layer: Layer.Layer<Exclude<R | RF | RP, React.Host>, E>,
  options?: MountOptions<V, RF, Events> & {
    /** The host to mount into; a fresh `makeHost()` by default. */
    readonly renderer?: Instance | undefined
  }
): Embedded<Model, Msg, Props> {
  const renderer = options?.renderer ?? makeHost()
  const scope = Scope.makeUnsafe()
  let context: Context.Context<never> = Context.empty()
  // This is an entry point for non-Effect callers. Effect callers use mountEffect.
  // The Layer is built into `scope` rather than with `Effect.provide`, which
  // would release its services as soon as mounting finished.
  const mounting = Effect.runPromise(
    Effect.gen(function* () {
      const services = yield* Layer.build(layer)
      const fullContext = Context.merge(yield* Effect.context<never>(), services)
      context = fullContext
      return yield* mountEffect(component, props, renderer, options).pipe(Effect.provide(fullContext))
    }).pipe(
      Scope.provide(scope),
      Effect.onError(() => Scope.close(scope, Exit.void))
    ),
    { onFiberStart: (fiber) => { Fiber.runIn(fiber, scope) } }
  )
  const root: Promise<Renderer.Root<Model, Msg, Props>> & ReactPromise<Renderer.Root<Model, Msg, Props>> = Object.assign(mounting.then(
    (value) => {
      Object.assign(root, { status: "fulfilled", value })
      return value
    },
    (reason: unknown) => {
      Object.assign(root, { status: "rejected", reason })
      throw reason
    }
  ), {
    // React's thenable protocol also lets renderToString read an already mounted
    // tree synchronously, without first suspending to discover its result.
    status: "pending" as const
  })

  function Component() {
    use(root)
    return createElement(renderer.Root)
  }

  return {
    Component,
    root,
    dispose: () => Effect.runPromiseWith(context)(Scope.close(scope, Exit.void))
  }
}

function sameKeys(
  a: Readonly<Record<string, unknown>> | undefined,
  b: Readonly<Record<string, unknown>> | undefined
): boolean {
  const aKeys = a === undefined ? [] : Object.keys(a)
  const bKeys = b === undefined ? [] : Object.keys(b)
  if (aKeys.length !== bKeys.length) return false
  for (const key of aKeys) {
    if (b === undefined || !(key in b)) return false
  }
  return true
}

const DEFAULT_CONTROLLED: ReadonlySet<string> = new Set(["value", "checked", "selected"])

const SourceChanged = Symbol.for("effect-ui-react/source-changed")

interface SourceChanged {
  readonly [SourceChanged]: number
}

const isSourceChanged = (msg: unknown): msg is SourceChanged =>
  Predicate.isObject(msg) && SourceChanged in msg

// Re-renders a shell when React hands its source a new value.
const followSource = (source: Source<unknown>, name = "source") =>
  Subscription.make(name, Stream.callback<SourceChanged>(Effect.fnUntraced(function* (queue) {
    yield* Effect.acquireRelease(
      Effect.sync(() => source.subscribe(() => {
        Queue.offerUnsafe(queue, { [SourceChanged]: source.version() })
      })),
      (unsubscribe) => Effect.sync(unsubscribe)
    )
  })))

// The shells below receive live objects from React (sources, render callbacks,
// mounted nodes), so their schemas check the shape instead of decoding data.
const isSource = (input: unknown): input is Source<unknown> =>
  Predicate.hasProperty(input, "current") && Predicate.isFunction(input.current) &&
  Predicate.hasProperty(input, "version") && Predicate.isFunction(input.version) &&
  Predicate.hasProperty(input, "subscribe") && Predicate.isFunction(input.subscribe)

const SourceSchema = <S extends Source<any>>() => Schema.declare((input): input is S => isSource(input))

const RenderSourceSchema = SourceSchema<RenderSource>()
const DynamicNodeSourceSchema = SourceSchema<DynamicNodeSource>()

const PlacementTargetSchema = Schema.declare((input): input is PlacementTarget =>
  Predicate.hasProperty(input, "kind") && (
    input.kind === "component"
      ? Predicate.hasProperty(input, "component")
      : (input.kind === "render" || input.kind === "node") &&
        Predicate.hasProperty(input, "source") && isSource(input.source)
  )
)

// Shells forward whatever the content inside them dispatches, so their
// messages are only known to be values.
const ShellMessage = Schema.Unknown

const RenderShell = React.component({
  name: "ReactComponentBridge",
  props: Schema.Struct({
    render: RenderSourceSchema,
    reactProps: Schema.Unknown
  }),
  model: Schema.Number,
  message: ShellMessage
}).make({
  init: ($) => $.props.render.version(),
  subscriptions: ($) => [followSource($.props.render)],
  update: ($, msg) => isSourceChanged(msg) ? msg[SourceChanged] : $.model,
  view: (h) =>
    (h.props.render.current()(h, h.props.reactProps) ?? null) as View.Content<never, never>
})

const renderDispatchIdentity = (msg: unknown) => msg

const DynamicNodeShell = React.component({
  name: "DynamicNodeBridge",
  props: Schema.Struct({ source: DynamicNodeSourceSchema }),
  model: Schema.Number,
  message: ShellMessage
}).make({
  init: ($) => $.props.source.version(),
  subscriptions: ($) => [followSource($.props.source)],
  update: ($, msg) => {
    if (isSourceChanged(msg)) return msg[SourceChanged]
    $.props.source.current().dispatch(msg)
    return $.model
  },
  view: (h) => h.props.source.current().node as View.Content<any, never>
})

// Renders one React-created child inside its Effect owner. Its props, render
// callback or node arrive through sources, so React updates re-render only
// this shell, never the owner.
const PlacementShell = React.component({
  name: "ReactPlacement",
  props: Schema.Struct({
    target: PlacementTargetSchema,
    props: SourceSchema<Source<unknown>>()
  }),
  model: Schema.Number,
  message: ShellMessage
}).make({
  init: () => 0,
  subscriptions: ($) => {
    const { target, props } = $.props
    return target.kind === "component"
      ? [followSource(props, "props")]
      : [followSource(props, "props"), followSource(target.source, target.kind)]
  },
  update: ($, msg) => {
    if (isSourceChanged(msg)) return $.model + 1
    const { target } = $.props
    if (target.kind === "node") target.source.current().dispatch(msg)
    return $.model
  },
  view: (h) => {
    const { target, props } = h.props
    switch (target.kind) {
      case "node":
        return target.source.current().node as View.Content<any, never>
      case "render":
        return (target.source.current()(h, props.current()) ?? null) as View.Content<never, never>
      case "component":
        return (target.component as any)(h, { props: props.current() })
    }
  }
})

/**
 * Creates a renderer-agnostic React host for `effect/ui`.
 * Depends only on `effect`, `effect/ui`, and `react` (no `react-dom` or DOM globals).
 */
export function makeHost(options?: Options): Instance {
  let nextId = 0
  const dirtyBoundaries = new Set<HostNode>()
  const dirtyBridges = new Set<RenderBridgeCacheEntry>()
  const pendingBoundaries = new Set<BoundaryState>()
  const afterCommitWaiters = new Set<() => void>()
  const boundaryComponents = new Map<string, ComponentType<BoundaryProps>>()
  let attachedContext: Context.Context<any> | undefined
  // Placements are written to the registry React.component readers resolve:
  // the app's own when one is provided above the host, otherwise this one.
  let hostRegistry: AtomRegistry.AtomRegistry = AtomRegistry.make()

  function flushFirstCommitWaiters(boundary: BoundaryState) {
    if (boundary.firstCommitWaiters.size === 0) return
    const waiters = Array.from(boundary.firstCommitWaiters)
    boundary.firstCommitWaiters.clear()
    for (const resolve of waiters) resolve()
  }

  function flushAfterCommitWaiters() {
    if (pendingBoundaries.size > 0 || afterCommitWaiters.size === 0) return
    const waiters = Array.from(afterCommitWaiters)
    afterCommitWaiters.clear()
    for (const resolve of waiters) resolve()
  }

  function markBoundarySettled(boundary: BoundaryState) {
    if (!pendingBoundaries.delete(boundary)) return
    flushAfterCommitWaiters()
  }

  function getRefCallback(target: HostNode): (instance: unknown) => void {
    if (target.refCallback === undefined) {
      let userCleanup: (() => void) | undefined
      target.refCallback = (instance: unknown) => {
        target.refTarget = instance == null ? undefined : instance
        const userRef = target.props.ref
        if (instance == null && userCleanup !== undefined) {
          const cleanup = userCleanup
          userCleanup = undefined
          cleanup()
          return
        }
        if (typeof userRef === "function") {
          const cleanup = userRef(instance)
          userCleanup = typeof cleanup === "function" ? cleanup : undefined
        } else if (Predicate.isObject(userRef) && "current" in userRef) {
          ;(userRef as { current: unknown }).current = instance
        }
      }
    }
    return target.refCallback
  }

  function useBoundarySnapshot(boundary: BoundaryState): ReactNode {
    const snapshot = useSyncExternalStore(
      boundary.store.subscribe,
      boundary.store.getSnapshot,
      boundary.store.getSnapshot
    )
    // Explicitly approved exception to the AGENTS.md rule against useLayoutEffect /
    // useEffect in the React host: notifies post-commit hooks (such as controlled
    // input caret restoration in `effect-ui-react/dom`) and resolves `React.Host.afterCommit`
    // and first-commit ref waiters once React finishes committing the latest snapshot.
    useIsomorphicLayoutEffect(() => {
      boundary.committed = true
      flushFirstCommitWaiters(boundary)
      options?.onAfterCommit?.()
      if (Object.is(snapshot, boundary.snapshot)) {
        markBoundarySettled(boundary)
      }
    }, [snapshot])
    return snapshot
  }

  function getBoundaryComponent(name: string): ComponentType<BoundaryProps> {
    let Boundary = boundaryComponents.get(name)
    if (Boundary === undefined) {
      const Component = ({ boundary, bridge }: BoundaryProps) => {
        const snapshot = useBoundarySnapshot(boundary)
        return bridge === undefined
          ? snapshot
          : createElement(ReactHostContext.Provider, { value: bridge }, snapshot)
      }
      Object.defineProperty(Component, "name", { value: name })
      Component.displayName = name
      Boundary = Component
      boundaryComponents.set(name, Boundary)
    }
    return Boundary
  }

  function rebuildBoundary(target: HostNode) {
    const boundary = target.boundary
    if (boundary === undefined || !boundary.dirty) return
    boundary.dirty = false
    boundary.snapshot = createElement(Fragment, null, ...target.children.map(toReact))
  }

  function createBoundary(target: HostNode): BoundaryState {
    const listeners = new Set<() => void>()
    const boundary: BoundaryState = {
      listeners,
      firstCommitWaiters: new Set(),
      committed: false,
      dirty: true,
      snapshot: null,
      store: {
        subscribe: (listener) => {
          listeners.add(listener)
          return () => {
            listeners.delete(listener)
            if (listeners.size === 0) {
              markBoundarySettled(boundary)
            }
          }
        },
        getSnapshot: () => {
          if (boundary.dirty) rebuildBoundary(target)
          return boundary.snapshot
        }
      }
    }
    dirtyBoundaries.add(target)
    return boundary
  }

  const node = (tag: string): HostNode => {
    const created: HostNode = {
      [HostNodeBrand]: true,
      id: nextId++,
      tag,
      attrs: {},
      props: {},
      children: [],
      dirty: true
    }
    if (tag === "$root" || tag === "$boundary" || tag === "$placement") {
      created.boundary = createBoundary(created)
    }
    return created
  }

  const container = node("$root")
  const activeRoots = new Set<HostNode>([container])

  function isConnected(target: HostNode): boolean {
    let current: HostNode | undefined = target
    while (current !== undefined) {
      if (activeRoots.has(current)) return true
      current = current.parent
    }
    return false
  }

  function markDirty(target: HostNode | undefined) {
    let current = target
    while (current !== undefined) {
      if (current.boundary !== undefined) {
        if (!current.boundary.dirty) {
          current.boundary.dirty = true
          dirtyBoundaries.add(current)
        }
        return
      }
      if (current.dirty) return
      current.dirty = true
      current = current.parent
    }
  }

  function detach(child: HostNode) {
    const parent = child.parent
    if (!parent) return
    parent.children.splice(parent.children.indexOf(child), 1)
    child.parent = undefined
    markDirty(parent)
  }

  function remove(child: HostNode) {
    if (child.tag === "$placement") {
      ;(child.props.$placementHandle as PlacementHandle | undefined)?.attach(undefined)
    }
    child.refTarget = undefined
    if (child.boundary !== undefined) {
      flushFirstCommitWaiters(child.boundary)
      markBoundarySettled(child.boundary)
    }
    detach(child)
  }

  function getRenderDispatch(target: HostNode): (msg: unknown) => void {
    if (target.renderDispatch === undefined) {
      target.renderDispatch = (msg: unknown) => {
        target.events?.dispatch("$renderDispatch", renderDispatchIdentity, msg)
      }
    }
    return target.renderDispatch
  }

  function renderPropNode(propNode: HostNode): ReactElement {
    const children = propNode.children.map(toReact)
    const result = children.length === 1 && isValidElement(children[0])
      ? children[0]
      : createElement(Fragment, null, ...children)
    propNode.cached = result
    propNode.dirty = false
    return result
  }

  function renderElement(target: HostNode): ReactElement {
    const hasHandlers = target.events !== undefined && Object.keys(target.events.handlers).length > 0
    if (hasHandlers && target.handlerCache === undefined) {
      target.handlerCache = new Map()
    }
    if (target.componentCache === undefined && Object.values(target.props).some(containsComponentMarker)) {
      target.componentCache = new Map()
    }
    let propOverrides: Record<string, ReactNode> | undefined
    const normalChildren: Array<ReactNode> = []
    for (const child of target.children) {
      if (child.tag === "$prop") {
        const propName = child.props.$propName
        if (typeof propName === "string") {
          propOverrides ??= {}
          propOverrides[propName] = renderPropNode(child)
        }
        continue
      }
      normalChildren.push(toReact(child))
    }
    const attachRef = target.props.$hasRef === true
    const dispatchMessage = getRenderDispatch(target)
    return toReactElement(target, normalChildren, {
      key: target.id,
      binding: target.events,
      getBinding: () => target.events,
      handlerCache: target.handlerCache,
      refCallback: attachRef ? getRefCallback(target) : undefined,
      componentCache: target.componentCache,
      onDirtyBridge: (entry) => {
        dirtyBridges.add(entry)
      },
      propOverrides,
      renderDynamic: (view) => renderView(view, {
        getBinding: () => target.events,
        dispatchMessage
      })
    })
  }

  function toReact(target: HostNode): ReactNode {
    if (!target.dirty) return target.cached
    let next: ReactNode
    if (target.tag === "$text") {
      next = target.text
    } else if (target.tag === "$placementScope") {
      // Content a component handed to a headless child or slot: React mounts
      // inside register with the scope, which that child instance renders.
      const name = typeof target.props.$name === "string" ? target.props.$name : "EffectComponent"
      next = createElement(
        ReactHostContext.Provider,
        { key: target.id, value: placementBridgeOf(target, name) },
        ...target.children.map(toReact)
      )
    } else if (target.tag === "$prop" || target.tag === "$placement") {
      next = null
    } else if (target.boundary !== undefined) {
      const name = typeof target.props.$name === "string" ? target.props.$name : "EffectComponent"
      next = createElement(getBoundaryComponent(name), {
        key: target.id,
        boundary: target.boundary,
        bridge: placementBridgeOf(target, name)
      })
    } else {
      next = renderElement(target)
    }
    target.cached = next
    target.dirty = false
    return next
  }

  function placementBridgeOf(target: HostNode, name: string): HostBridgeContext | undefined {
    const owner = target.props.$placementOwner
    if (typeof owner !== "string") return undefined
    target.placementBridge ??= makePlacementBridge(
      name, owner, bridgeContext, hostRegistry, PlacementShell as unknown as EffectComponentAny
    )
    return target.placementBridge
  }

  const afterCommit: Effect.Effect<void> = Effect.suspend(() => {
    if (pendingBoundaries.size === 0) return Effect.void
    return Effect.callback<void>((resume) => {
      const onSettled = () => resume(Effect.void)
      afterCommitWaiters.add(onSettled)
      return Effect.sync(() => {
        afterCommitWaiters.delete(onSettled)
      })
    })
  })

  function owningBoundaryOf(target: HostNode): BoundaryState | undefined {
    let current: HostNode | undefined = target
    while (current !== undefined) {
      if (current.boundary !== undefined) return current.boundary
      current = current.parent
    }
    return undefined
  }

  const resolveRef = Effect.fnUntraced(function* <Node>(
    target: Node
  ): Effect.fn.Return<Option.Option<Node>> {
    yield* afterCommit
    if (!isHostNode(target)) return Option.some(target)
    if (target.refTarget !== undefined) return Option.some(target.refTarget as Node)
    if (!isConnected(target)) return Option.none()
    const boundary = owningBoundaryOf(target)
    if (boundary !== undefined && !boundary.committed) {
      yield* Effect.callback<void>((resume) => {
        const onCommit = () => resume(Effect.void)
        boundary.firstCommitWaiters.add(onCommit)
        return Effect.sync(() => {
          boundary.firstCommitWaiters.delete(onCommit)
        })
      })
    }
    return target.refTarget !== undefined
      ? Option.some(target.refTarget as Node)
      : Option.none()
  })

  const runMount = Effect.fnUntraced(function* (
    hostMount: Renderer.HostMount<HostNode>,
    send: (result: unknown) => Effect.Effect<void>
  ): Effect.fn.Return<void> {
    const running = hostMount as unknown as InternalHostMount
    const resolved = yield* resolveRef(running.node)
    if (Option.isNone(resolved)) return
    const initialMount = running.mount
    const changes = Stream.unwrap(
      Effect.gen(function* () {
        const kept = running.mount["~args"]
        let made = running.args
        if (made === undefined) {
          const fresh = (made = running.args = kept.make(running.mount.args))
          yield* Scope.addFinalizer(running.scope, Effect.sync(() => kept.close(fresh)))
        }
        return kept.changes(made)
      })
    )
    return yield* initialMount.run(resolved.value, initialMount.args, changes, send)
  })

  const host: Renderer.Host<HostNode> = {
    elements: [React.name],
    controlled: options?.controlled ?? DEFAULT_CONTROLLED,
    runsMounts: runMount,
    ...(options?.head !== undefined ? { head: options.head } : {}),
    createElement: node,
    createText: (text) => ({ ...node("$text"), text }),
    setText: (target, text) => {
      if (target.text === text) return
      target.text = text
      markDirty(target)
    },
    setAttr: (target, name, value) => {
      if (value === undefined) {
        if (!(name in target.attrs)) return
        delete target.attrs[name]
      } else {
        if (target.attrs[name] === value) return
        target.attrs[name] = value
      }
      markDirty(target)
    },
    setProp: (target, name, value) => {
      if (name === "$placementHandle" && value !== target.props[name]) {
        const boundary = target.boundary!
        const output = createElement(getBoundaryComponent("ReactPlacement"), { boundary })
        ;(value as PlacementHandle | undefined)?.attach({
          subscribe: boundary.store.subscribe,
          getSnapshot: () => output
        })
      }
      if (name === "$placementOwner" && value !== target.props[name]) {
        target.placementBridge = undefined
      }
      if (value === undefined) {
        if (!(name in target.props)) return
        delete target.props[name]
      } else {
        if (Object.is(target.props[name], value)) return
        target.props[name] = value
      }
      if (target.boundary !== undefined) {
        target.dirty = true
        markDirty(target.parent)
        return
      }
      markDirty(target)
    },
    insertBefore: (parent, child, ref) => {
      if (child === ref) return
      const currentIndex = child.parent === parent ? parent.children.indexOf(child) : -1
      const targetIndex = ref === undefined ? parent.children.length : parent.children.indexOf(ref)
      if (targetIndex < 0) throw new Error("Reference node is not a child of parent")
      if (currentIndex >= 0 && currentIndex === targetIndex - 1) {
        return
      }
      detach(child)
      const insertIndex = currentIndex >= 0 && currentIndex < targetIndex ? targetIndex - 1 : targetIndex
      parent.children.splice(insertIndex, 0, child)
      child.parent = parent
      markDirty(parent)
    },
    remove,
    parentOf: (target) => target.parent,
    nextOf: (target) => {
      const siblings = target.parent?.children
      return siblings?.[siblings.indexOf(target) + 1]
    },
    setEvents: (target, handlers, dispatch, eventOptions) => {
      const prevHandlers = target.events?.handlers
      target.events = {
        handlers,
        dispatch: (event, handler, payload, onMessage) => {
          options?.onBeforeDispatch?.(payload)
          return dispatch(event, handler, payload, onMessage)
        },
        options: eventOptions
      }
      if (target.handlerCache !== undefined) {
        for (const name of target.handlerCache.keys()) {
          if (!(name in handlers)) target.handlerCache.delete(name)
        }
      }
      if (!sameKeys(prevHandlers, handlers)) {
        markDirty(target)
      }
    },
    commit: () => {
      if (dirtyBoundaries.size === 0 && dirtyBridges.size === 0) return
      const batch = Array.from(dirtyBoundaries)
      dirtyBoundaries.clear()
      const toNotify: Array<BoundaryState> = []
      // Pass 1: publish immutable snapshots for every connected dirty boundary.
      for (const boundaryNode of batch) {
        if (!isConnected(boundaryNode)) continue
        rebuildBoundary(boundaryNode)
        const boundary = boundaryNode.boundary
        if (boundary !== undefined && boundary.listeners.size > 0) {
          pendingBoundaries.add(boundary)
          toNotify.push(boundary)
        }
      }
      const bridgesToNotify = Array.from(dirtyBridges)
      dirtyBridges.clear()
      // Pass 2: notify mounted React boundaries and component bridges once all snapshots are ready.
      for (const boundary of toNotify) {
        for (const listener of boundary.listeners) listener()
      }
      for (const bridge of bridgesToNotify) {
        for (const listener of bridge.listeners) listener()
      }
    }
  }

  const reactHost: React.HostService = {
    afterCommit,
    resolve: <Node>(target: Node) => {
      if (isHostNode(target)) {
        const instance = target.refTarget
        return instance !== undefined ? Option.some(instance as Node) : Option.none()
      }
      return Option.some(target)
    },
    resolveRef
  }

  const rawLayer = Layer.mergeAll(
    Renderer.layer(host),
    Layer.succeed(React.Host, reactHost)
  )

  const layer: Layer.Layer<Renderer.Renderer | React.Host> = Layer.effectContext(
    Effect.gen(function* () {
      const outerContext = yield* Effect.context<never>()
      const rendering = yield* Layer.build(rawLayer)
      // Every React.component reads its placements through an Atom, so make
      // sure some AtomRegistry exists without replacing an app-provided one.
      const existing = yield* Effect.serviceOption(AtomRegistry.AtomRegistry)
      if (Option.isSome(existing)) hostRegistry = existing.value
      const built = Option.isSome(existing)
        ? rendering
        : Context.add(rendering, AtomRegistry.AtomRegistry, hostRegistry)
      attachedContext = Context.merge(outerContext, built)
      return built
    })
  )

  function setContext(context: Context.Context<any>) {
    attachedContext = context
  }

  function mountComponent(
    component: EffectComponentAny,
    initialProps: unknown
  ): SubtreeHandle {
    if (attachedContext === undefined) {
      throw new Error("Build the React host layer before rendering bridged components")
    }
    const parentScope = Context.get(attachedContext, Scope.Scope)
    const childScope = Scope.forkUnsafe(parentScope)
    const subContainer = node("$root")
    activeRoots.add(subContainer)
    let mountedRoot: Renderer.Root<any, any, any> | undefined
    let pendingProps: { readonly value: unknown } | undefined
    let closed = false

    const ctx = Context.merge(
      attachedContext,
      Context.make(Scope.Scope, childScope)
    )

    const mountEffect = Renderer.mount(
      component as any,
      initialProps as any,
      subContainer
    ).pipe(
      Effect.provide(ctx),
      Effect.tap((root) =>
        Effect.sync(() => {
          if (closed) return
          mountedRoot = root
          if (pendingProps !== undefined) {
            root.setProps(pendingProps.value)
            pendingProps = undefined
          }
        })
      )
    )

    // React invokes this outside a fiber. Re-enter with the captured services
    // and references, and bind suspended mounting to the subtree lifetime.
    Fiber.runIn(Effect.runForkWith(ctx)(mountEffect), childScope)

    return {
      boundary: subContainer.boundary!.store,
      setProps: (nextProps) => {
        if (closed) return
        if (mountedRoot !== undefined) {
          mountedRoot.setProps(nextProps)
        } else {
          pendingProps = { value: nextProps }
        }
      },
      close: () => {
        if (closed) return
        closed = true
        mountedRoot = undefined
        activeRoots.delete(subContainer)
        flushFirstCommitWaiters(subContainer.boundary!)
        markBoundarySettled(subContainer.boundary!)
        Effect.runForkWith(ctx)(Scope.close(childScope, Exit.void))
      }
    }
  }

  function renderServerComponent(
    component: EffectComponentAny,
    initialProps: unknown
  ): ReactNode {
    const handle = mountComponent(component, initialProps)
    try {
      return handle.boundary.getSnapshot()
    } finally {
      handle.close()
    }
  }

  const bridgeContext: HostBridgeContext = {
    mountComponent,
    mountRender: (render, initialProps) => {
      const handle = mountComponent(RenderShell, { render, reactProps: initialProps })
      return {
        ...handle,
        setProps: (reactProps) => handle.setProps({ render, reactProps })
      }
    },
    mountDynamicNode: (source) => mountComponent(DynamicNodeShell, { source }),
    renderServerComponent,
    renderServerRender: (render, initialProps) =>
      renderServerComponent(RenderShell, { render, reactProps: initialProps }),
    renderServerDynamicNode: (source) => renderServerComponent(DynamicNodeShell, { source })
  }

  const rootBoundary = container.boundary!

  function RootBoundary() {
    return useBoundarySnapshot(rootBoundary)
  }

  function Root(props: RootProps) {
    return createElement(
      ReactHostContext.Provider,
      { value: bridgeContext },
      props.children !== undefined ? props.children : createElement(RootBoundary)
    )
  }

  return { host, reactHost, layer, container, Root, setContext }
}
