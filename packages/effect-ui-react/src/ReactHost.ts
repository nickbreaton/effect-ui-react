import { Component, Renderer, type View } from "effect/ui"
import { Context, Effect, Exit, Layer, Option, Predicate, Schema, Scope, Stream } from "effect"
import {
  createElement,
  Fragment,
  isValidElement,
  useEffect,
  useLayoutEffect,
  useSyncExternalStore,
  type ComponentType,
  type ReactElement,
  type ReactNode
} from "react"
import * as React from "./React"
import {
  isComponentMarker,
  ReactHostContext,
  type BoundaryStore,
  type ComponentBridgeCache,
  type ComponentBridgeCacheEntry,
  type EffectComponentAny,
  type HostBridgeContext,
  type SharedKeyLike,
  type SharedRelayEntry,
  type SharedRelayMap,
  type SubtreeHandle
} from "./internal/react-component-bridge"
import { renderView } from "./internal/render-view"
import { type EventHandlerCache, toReactElement } from "./internal/to-react-element"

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
}

export interface RootProps {
  readonly children?: ReactNode
}

/**
 * Extensibility hooks for renderer-specific adapters (such as `effect-ui-react/dom`
 * or `effect-ui-react/nitro-ui`).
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
  /** Attaches the live Effect `Context` so bridged `h.component` / `React.toComponent` subtrees inherit app services. */
  readonly setContext: (context: Context.Context<any>) => void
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

function hasComponentMarkers(props: Readonly<Record<string, unknown>>): boolean {
  for (const value of Object.values(props)) {
    if (isComponentMarker(value)) return true
  }
  return false
}

const DEFAULT_CONTROLLED: ReadonlySet<string> = new Set(["value", "checked", "selected"])

const RenderShell = React.component({
  name: "ReactComponentBridge",
  props: Schema.Struct({
    render: Schema.Any,
    reactProps: Schema.Any
  }),
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: {},
  view: (h) =>
    ((h.props.render as (h: React.H<never>, props: unknown) => View.Input<never, unknown>)(
      h,
      h.props.reactProps
    ) ?? null) as View.Content<never, never>
})

const renderDispatchIdentity = (msg: unknown) => msg

const DynamicNodeShell = React.component({
  name: "DynamicNodeBridge",
  props: Schema.Struct({
    node: Schema.Any,
    dispatch: Schema.Any
  }),
  model: Schema.Void,
  message: Schema.Any
}).make({
  init: () => undefined,
  update: ($, msg) => {
    const dispatch = $.props.dispatch as ((msg: unknown) => void) | undefined
    dispatch?.(msg)
    return $.model
  },
  view: (h) => h.props.node as View.Content<any, never>
})

const emptySharedEntries: ReadonlyArray<SharedRelayEntry> = []

const SharedRelayShell = React.component({
  name: "ReactSharedRelay",
  props: Schema.Struct({
    component: Schema.Any,
    componentProps: Schema.Any,
    entries: Schema.Any,
    getRelayOwner: Schema.Any
  }),
  model: Schema.Null,
  message: Schema.Never
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const entries = h.props.entries as ReadonlyArray<SharedRelayEntry>
    const getRelay = h.props.getRelayOwner as (key: SharedKeyLike) => any
    const Target = h.props.component as any
    const renderAt = (index: number): any => {
      if (index >= entries.length) {
        return Target(h, { props: h.props.componentProps })
      }
      const entry = entries[index]!
      const Relay = getRelay(entry.key)
      return Relay(h, {
        props: { value: entry.value, send: entry.send },
        view: () => renderAt(index + 1)
      })
    }
    return renderAt(0)
  }
})

/**
 * Creates a renderer-agnostic React host for `effect/ui`.
 * Depends only on `effect`, `effect/ui`, and `react` (no `react-dom` or DOM globals).
 */
export function make(options?: Options): Instance {
  let nextId = 0
  const dirtyBoundaries = new Set<HostNode>()
  const dirtyBridges = new Set<ComponentBridgeCacheEntry>()
  const pendingBoundaries = new Set<BoundaryState>()
  const afterCommitWaiters = new Set<() => void>()
  const boundaryComponents = new Map<string, ComponentType<{ readonly boundary: BoundaryState }>>()
  const relayOwners = new Map<SharedKeyLike, Component.Headless.Any>()
  let attachedContext: Context.Context<any> | undefined

  function getRelayOwner(key: SharedKeyLike): Component.Headless.Any {
    let relay = relayOwners.get(key)
    if (relay === undefined) {
      relay = Component.define({
        name: key.name,
        props: Schema.Struct({
          value: Schema.Any,
          send: Schema.Any
        }),
        model: Schema.Null,
        message: Schema.Any,
        shares: {
          key: key as any,
          value: ({ props }) => props.value,
          schema: key.sharesSchema ?? Schema.Any
        }
      }).make({
        init: () => null,
        update: ($, msg) => {
          const send = $.props.send as ((message: unknown) => void) | undefined
          send?.(msg)
          return $.model
        }
      }) as unknown as Component.Headless.Any
      relayOwners.set(key, relay)
    }
    return relay
  }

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

  function getBoundaryComponent(name: string): ComponentType<{ readonly boundary: BoundaryState }> {
    let Boundary = boundaryComponents.get(name)
    if (Boundary === undefined) {
      const Component = ({ boundary }: { readonly boundary: BoundaryState }) =>
        useBoundarySnapshot(boundary)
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
    if (tag === "$root" || tag === "$boundary") {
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
    let result: ReactElement
    if (propNode.children.length === 1) {
      const only = propNode.children[0]
      if (only.tag !== "$text" && only.tag !== "$prop") {
        const rendered = toReact(only)
        result = isValidElement(rendered) ? rendered : createElement(Fragment, null, rendered)
      } else {
        result = createElement(Fragment, null, toReact(only))
      }
    } else {
      result = createElement(Fragment, null, ...propNode.children.map(toReact))
    }
    propNode.cached = result
    propNode.dirty = false
    return result
  }

  function toReact(target: HostNode): ReactNode {
    if (!target.dirty) return target.cached
    let next: ReactNode
    if (target.tag === "$text") {
      next = target.text
    } else if (target.tag === "$prop") {
      next = null
    } else if (target.boundary !== undefined) {
      const name = typeof target.props.$name === "string" ? target.props.$name : "EffectComponent"
      next = createElement(getBoundaryComponent(name), {
        key: target.id,
        boundary: target.boundary
      })
    } else {
      const hasHandlers = target.events !== undefined && Object.keys(target.events.handlers).length > 0
      if (hasHandlers && target.handlerCache === undefined) {
        target.handlerCache = new Map()
      }
      if (target.componentCache === undefined && hasComponentMarkers(target.props)) {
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
      next = toReactElement(
        target,
        normalChildren,
        target.id,
        target.events,
        () => target.events,
        target.handlerCache,
        attachRef ? getRefCallback(target) : undefined,
        target.componentCache,
        (entry) => {
          dirtyBridges.add(entry)
        },
        propOverrides,
        (view) =>
          renderView(view, {
            getBinding: () => target.events,
            dispatchMessage
          })
      )
    }
    target.cached = next
    target.dirty = false
    return next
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
      if (
        currentIndex >= 0 &&
        (currentIndex === targetIndex - 1 ||
          (ref === undefined && currentIndex === parent.children.length - 1))
      ) {
        return
      }
      detach(child)
      const insertIndex = ref === undefined ? parent.children.length : parent.children.indexOf(ref)
      if (insertIndex < 0) throw new Error("Reference node is not a child of parent")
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
        if (bridge.listeners !== undefined) {
          for (const listener of bridge.listeners) listener()
        }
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
      const built = yield* Layer.build(rawLayer)
      attachedContext =
        attachedContext === undefined ? built : Context.merge(attachedContext, built)
      return built
    })
  )

  function setContext(context: Context.Context<any>) {
    attachedContext =
      attachedContext === undefined ? context : Context.merge(attachedContext, context)
  }

  function toSharedEntries(shared: SharedRelayMap | undefined): ReadonlyArray<SharedRelayEntry> {
    return shared === undefined || shared.size === 0 ? emptySharedEntries : Array.from(shared.values())
  }

  function mountComponent(
    component: EffectComponentAny,
    initialProps: unknown,
    initialShared?: SharedRelayMap
  ): SubtreeHandle {
    const subContainer = node("$root")
    activeRoots.add(subContainer)
    const childScope = Effect.runSync(Scope.make())
    let mountedRoot: Renderer.Root<any, any, any> | undefined
    let pendingProps: unknown = initialProps
    let pendingShared: SharedRelayMap | undefined = initialShared
    let hasPendingProps = false
    let closed = false

    const usesRelay = initialShared !== undefined && initialShared.size > 0
    const rootComponent: EffectComponentAny = usesRelay
      ? (SharedRelayShell as unknown as EffectComponentAny)
      : component
    const resolveProps = (props: unknown, shared: SharedRelayMap | undefined) =>
      usesRelay
        ? {
            component,
            componentProps: props,
            entries: toSharedEntries(shared),
            getRelayOwner
          }
        : props

    const ctx = Context.merge(
      attachedContext ?? Context.empty(),
      Context.make(Scope.Scope, childScope)
    )

    const mountEffect = Renderer.mount(
      rootComponent as any,
      resolveProps(initialProps, initialShared) as any,
      subContainer
    ).pipe(
      Effect.provide(ctx),
      Effect.tap((root) =>
        Effect.sync(() => {
          if (closed) return
          mountedRoot = root
          if (hasPendingProps) {
            hasPendingProps = false
            root.setProps(resolveProps(pendingProps, pendingShared))
          }
        })
      )
    )

    Effect.runFork(mountEffect as Effect.Effect<any, never, never>)

    return {
      boundary: subContainer.boundary!.store,
      setProps: (nextProps, nextShared) => {
        if (closed) return
        if (mountedRoot !== undefined) {
          mountedRoot.setProps(resolveProps(nextProps, nextShared))
        } else {
          pendingProps = nextProps
          pendingShared = nextShared
          hasPendingProps = true
        }
      },
      close: () => {
        if (closed) return
        closed = true
        mountedRoot = undefined
        activeRoots.delete(subContainer)
        flushFirstCommitWaiters(subContainer.boundary!)
        markBoundarySettled(subContainer.boundary!)
        Effect.runFork(Scope.close(childScope, Exit.void))
      }
    }
  }

  function renderServerComponent(
    component: EffectComponentAny,
    initialProps: unknown,
    initialShared?: SharedRelayMap
  ): ReactNode {
    const subContainer = node("$root")
    activeRoots.add(subContainer)
    const childScope = Effect.runSync(Scope.make())
    const usesRelay = initialShared !== undefined && initialShared.size > 0
    const rootComponent: EffectComponentAny = usesRelay
      ? (SharedRelayShell as unknown as EffectComponentAny)
      : component
    const rootProps = usesRelay
      ? {
          component,
          componentProps: initialProps,
          entries: toSharedEntries(initialShared),
          getRelayOwner
        }
      : initialProps
    const ctx = Context.merge(
      attachedContext ?? Context.empty(),
      Context.make(Scope.Scope, childScope)
    )
    try {
      Effect.runFork(
        Renderer.mount(rootComponent as any, rootProps as any, subContainer).pipe(
          Effect.provide(ctx)
        ) as Effect.Effect<any, never, never>
      )
      return subContainer.boundary!.store.getSnapshot()
    } finally {
      activeRoots.delete(subContainer)
      flushFirstCommitWaiters(subContainer.boundary!)
      markBoundarySettled(subContainer.boundary!)
      Effect.runFork(Scope.close(childScope, Exit.void))
    }
  }

  const bridgeContext: HostBridgeContext = {
    mountComponent,
    mountRender: (render, initialProps, initialShared) =>
      mountComponent(RenderShell, { render, reactProps: initialProps }, initialShared),
    mountDynamicNode: (dynamicNode, dispatch, initialShared) =>
      mountComponent(DynamicNodeShell, { node: dynamicNode, dispatch }, initialShared),
    renderServerComponent,
    renderServerRender: (render, initialProps, initialShared) =>
      renderServerComponent(RenderShell, { render, reactProps: initialProps }, initialShared),
    renderServerDynamicNode: (dynamicNode, dispatch, initialShared) =>
      renderServerComponent(DynamicNodeShell, { node: dynamicNode, dispatch }, initialShared)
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
