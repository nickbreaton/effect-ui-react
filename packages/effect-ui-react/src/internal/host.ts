import * as Renderer from "effect/ui/Renderer"
import * as Subscription from "effect/ui/Subscription"
import type * as View from "effect/ui/View"
import type * as Component from "effect/ui/Component"
import type * as AsyncResult from "effect/reactivity/AsyncResult"
import * as Cause from "effect/Cause"
import * as Context from "effect/Context"
import * as Duration from "effect/Duration"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as Fiber from "effect/Fiber"
import * as Latch from "effect/Latch"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Queue from "effect/Queue"
import * as Schema from "effect/Schema"
import * as Scope from "effect/Scope"
import * as Stream from "effect/Stream"
import {
  createContext,
  createElement,
  Fragment,
  isValidElement,
  useContext,
  // oxlint-disable-next-line eslint/no-restricted-imports -- approved post-commit isomorphic layout effect
  useEffect,
  use,
  // oxlint-disable-next-line eslint/no-restricted-imports -- approved post-commit isomorphic layout effect
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type ReactElement,
  type ReactPromise,
  type ReactNode
} from "react"
import { jsx, jsxs } from "react/jsx-runtime"
import * as React from "../React"
import {
  makeListeners,
  makeSource,
  PROP_MARKER_COMPONENT,
  PROP_MARKER_RENDER,
  ReactHostContext,
  scanPropMarkers,
  type BoundaryStore,
  type BridgeTarget,
  type ComponentBridgeCache,
  type Listeners,
  type RenderBridgeCacheEntry,
  type EffectComponentAny,
  type HostBridgeContext,
  type Source,
  type SubtreeHandle
} from "./react-component-bridge"
import { Placements, makePlacementBridge, type PlacementHandle } from "./child-placement"
import { renderView } from "./render-view"
import { type EventBinding, type EventHandlerCache, makeEventBinding, toReactElement } from "./to-react-element"
import { batchReplacedChildren } from "./child-batch"
import { wrapHelper } from "./wrap-helper"

const useIsomorphicLayoutEffect =
  typeof globalThis !== "undefined" && "document" in globalThis ? useLayoutEffect : useEffect

const HostNodeBrand = Symbol.for("effect-ui-react/host-node")

const isHostNode = Predicate.hasProperty(HostNodeBrand) as Predicate.Refinement<unknown, HostNode>

interface InternalIssuedMount {
  readonly args: unknown
  readonly run: (
    node: unknown,
    args: unknown,
    changes: Stream.Stream<unknown>,
    send: (result: unknown) => Effect.Effect<void>
  ) => Effect.Effect<void>
}

interface BoundaryProps {
  readonly boundary: BoundaryState
  readonly bridge?: HostBridgeContext | undefined
}

interface BoundaryState {
  readonly listeners: Listeners
  readonly firstCommit: Latch.Latch
  readonly store: BoundaryStore
  dirty: boolean
  snapshot: ReactNode
}

/**
 * Virtual host node owned by the React host. React creates the real target nodes
 * (DOM elements, imperative handles, native views, etc.) when rendering.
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
  /** @internal Event callbacks read this cell without retaining the host tree. */
  eventBinding?: EventBinding
  /** @internal Removed subtrees can be reinserted with their bindings intact. */
  eventsSuspended?: boolean
  /** @internal True once any descendant has event bindings, so suspension skips static subtrees. */
  hasEventDescendants?: boolean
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
  /** @internal Stable insertion group for completely replaced intrinsic children. */
  childBatchKey?: number
}

/**
 * Callback handed to `ReactHost.mount` / `ReactHost.mountEffect` that renders
 * the mounted React element into a target renderer and optionally returns a
 * cleanup function run when the mount's `Scope` closes.
 */
export type Render = (element: ReactElement) => (() => void) | void

/**
 * Extensibility hooks for renderer-specific adapters (such as `effect-ui-react/dom`
 * or `effect-ui-nitro`).
 */
export interface InternalHostOptions {
  /** Called synchronously right before an event handler dispatches into Effect UI. */
  readonly onBeforeDispatch?: ((payload: unknown) => void) | undefined
  /** Called inside React's post-commit layout effect before resolving `React.Host.afterCommit` waiters. */
  readonly onAfterCommit?: (() => void) | undefined
  /** Optional head sink invoked whenever Effect UI folds document/host head entries. */
  readonly head?: ((head: unknown) => void) | undefined
  /** Controlled prop names; defaults to an empty set since React restores controlled inputs itself. */
  readonly controlled?: ReadonlySet<string> | undefined
  /** Extra scoped services merged into the host layer (such as browser document services). */
  readonly services?: Layer.Layer<never> | undefined
}

export interface InternalHost {
  readonly host: Renderer.Host<HostNode>
  readonly reactHost: React.HostService
  readonly rawLayer: Layer.Layer<Renderer.Renderer | React.Host>
  readonly layer: Layer.Layer<Renderer.Renderer | React.Host>
  readonly container: HostNode
  readonly Root: ComponentType
  /** The bridge `Root` provides to its output, for rendering bridged components without `Root`. */
  readonly bridge: HostBridgeContext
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

/**
 * React props for a component made with `toReactComponent`: the Effect component's props,
 * or none when it takes none.
 */
export type EmbeddedProps<Props> = [Props] extends [never] ? {}
  : [Props] extends [void | undefined] ? {}
  : Props

export interface ToReactComponentOptions<
  V extends View.Elements,
  RF = never,
  Events = unknown,
  Props = never
> extends Omit<MountOptions<V, RF, Events>, "key"> {
  /** Returns a stable, distinct key for each concurrently rendered instance. */
  readonly key?: ((props: EmbeddedProps<Props>) => string) | undefined
  /**
   * How long a tree started by a render React never commits (an abandoned
   * transition, or a boundary removed while suspended) lives before it is
   * released; 30 seconds by default.
   */
  readonly releaseUnclaimedAfter?: Duration.Input | undefined
}

export interface ProviderProps {
  readonly children?: ReactNode
}

const MemoMapContext = createContext<Layer.MemoMap | undefined>(undefined)
MemoMapContext.displayName = "EffectUI.MemoMapContext"

/**
 * Provides a shared `Layer.MemoMap` to disparate sibling `toReactComponent`
 * subtrees so layers with the same reference are built once and ref-counted
 * across their scopes. Nested `Provider`s forward to the enclosing `MemoMap`.
 */
export function Provider({ children }: ProviderProps): ReactNode {
  const parent = useContext(MemoMapContext)
  const [memoMap] = useState(() => parent ?? Layer.makeMemoMapUnsafe())
  if (parent !== undefined) return children
  return createElement(MemoMapContext.Provider, { value: memoMap }, children)
}

function buildInCurrentMemoMap<ROut, E, RIn>(
  layer: Layer.Layer<ROut, E, RIn>
): Effect.Effect<Context.Context<ROut>, E, RIn | Scope.Scope> {
  return Effect.gen(function* () {
    const memoMap = Context.getOrUndefined(yield* Effect.context<never>(), Layer.CurrentMemoMap)
    if (memoMap === undefined) return yield* Layer.build(layer)
    return yield* Layer.buildWithMemoMap(layer, memoMap, yield* Effect.scope)
  })
}

/** Mounts into an internal host for the current Scope, inheriting application services. */
export const mountInternalEffect = Effect.fnUntraced(function* <
  Name extends string, Props, Model, Msg, Events, R, V extends View.Elements, RF = never, RP = never
>(
  component: Component.Members<Name, Props, Model, Msg, Events, R, V, any> & ReactRoot<V>,
  props: Component.PropsInput<Props, never, RP>,
  internal: InternalHost,
  options?: MountOptions<V, RF, Events>
): Effect.fn.Return<Renderer.Root<Model, Msg, Props>, never, Exclude<R | RF | RP, React.Host> | Scope.Scope> {
  const outerContext = yield* Effect.context<never>()
  const hostContext = yield* buildInCurrentMemoMap(internal.rawLayer)
  const fullContext = Context.merge(outerContext, hostContext)
  internal.setContext(fullContext)
  const fallback = options?.fallback
  // Effect UI makes this `h` itself, so it lacks what `React.component` adds.
  const mountOptions = fallback === undefined ? options : {
    ...options,
    fallback: ((failure, h) => fallback(failure, wrapHelper(h))) satisfies typeof fallback
  }
  return yield* Renderer.mount(component, props, internal.container, mountOptions).pipe(
    Effect.provide(fullContext)
  ) as Effect.Effect<Renderer.Root<Model, Msg, Props>, never, Exclude<R | RF | RP, React.Host> | Scope.Scope>
})

/**
 * Allocates a fresh internal host, mounts `component`, hands its root element
 * to `render`, and registers any returned cleanup function on the current `Scope`.
 */
export const mountWithRenderEffect = Effect.fnUntraced(function* <
  Name extends string, Props, Model, Msg, Events, R, V extends View.Elements, RF = never, RP = never
>(
  component: Component.Members<Name, Props, Model, Msg, Events, R, V, any> & ReactRoot<V>,
  props: Component.PropsInput<Props, never, RP>,
  createHost: () => InternalHost,
  render: Render,
  options?: MountOptions<V, RF, Events>
): Effect.fn.Return<Renderer.Root<Model, Msg, Props>, never, Exclude<R | RF | RP, React.Host> | Scope.Scope> {
  const internal = createHost()
  const root = yield* mountInternalEffect(component, props, internal, options)
  const cleanup = render(createElement(internal.Root))
  if (typeof cleanup === "function") {
    yield* Effect.addFinalizer(() => Effect.sync(cleanup))
  }
  return root
})

// Bundlers replace this expression without requiring Node types in the host.
declare const process: { readonly env: { readonly NODE_ENV?: string } }

function isDevelopment(): boolean {
  try {
    return process.env.NODE_ENV === "development"
  } catch {
    // Unbundled browsers may have no process global.
    return false
  }
}

export function makeToReactComponent<
  Name extends string, Props, Model, Msg, Events, R, V extends View.Elements, E, RF = never
>(
  component: Component.Members<Name, Props, Model, Msg, Events, R, V, any> & ReactRoot<V>,
  layer: Layer.Layer<Exclude<R | RF, React.Host>, E>,
  options: ToReactComponentOptions<V, RF, Events, NoInfer<Props>> | undefined,
  createHost: () => InternalHost
): ComponentType<EmbeddedProps<Props>> {
  const name = component.definition.name
  const releaseUnclaimedAfter = options?.releaseUnclaimedAfter ?? Duration.seconds(30)
  const mountOptions: Omit<MountOptions<V, RF, Events>, "key"> = {
    fallback: options?.fallback,
    query: options?.query,
    head: options?.head,
    onEmit: options?.onEmit
  }
  // A render that suspends before its first commit loses its state, so the
  // tree it starts waits here, by `key`, for the retry that commits and claims
  // it. Instances rendered at the same time with the same key share it until
  // one claims it, and the others then start their own.
  const unclaimed = new Map<string | typeof Embedded, MountAttempt<Model, Msg, Props>>()
  let committed = isDevelopment() ? new Set<string | typeof Embedded>() : undefined

  function Embedded(props: EmbeddedProps<Props>): ReactNode {
    const memoMap = useContext(MemoMapContext)
    const [instance] = useState(() => makeEmbeddedInstance(options?.key?.(props) ?? Embedded, props, memoMap))
    instance.update(props, memoMap)
    const attempt = useSyncExternalStore(instance.subscribe, instance.getSnapshot, getServerSnapshot)
    // TODO: Support SSR via streaming responses. ReactDOMServer.renderToString should always suspend.
    if (attempt === ServerRender) {
      // React's way to leave a subtree to the client: the server shows the
      // nearest Suspense fallback, and the client renders the boundary.
      throw new Error(`<${name} /> renders only on the client; the server shows the nearest Suspense fallback.`)
    }
    use(attempt.mounted)
    return createElement(attempt.host.Root)
  }
  Object.defineProperty(Embedded, "name", { value: `EffectUI(${name})` })
  Embedded.displayName = `EffectUI(${name})`

  function makeEmbeddedInstance(
    mountKey: string | typeof Embedded,
    initialProps: unknown,
    initialMemoMap: Layer.MemoMap | undefined
  ) {
    let props = initialProps
    let memoMap = initialMemoMap
    let attempt: MountAttempt<Model, Msg, Props> | undefined
    // Whether this instance has claimed `attempt` for itself.
    let owned = false
    const listeners = new Set<() => void>()
    function closeIfUnused() {
      if (listeners.size > 0 || attempt === undefined) return
      const current = attempt
      attempt = undefined
      owned = false
      current.close()
    }
    return {
      update: (next: unknown, nextMemoMap: Layer.MemoMap | undefined) => {
        memoMap = nextMemoMap
        // Effect UI skips props equal to the current ones.
        props = next
        attempt?.root?.setProps(next as Props)
      },
      subscribe: (listener: () => void) => {
        if (committed !== undefined && listeners.size === 0) {
          // Subscriptions start after commit, while suspended renders can be retried or abandoned.
          if (committed.has(mountKey)) {
            committed = undefined
            console.warn(
              `<${name} /> has multiple mounted instances with the same toReactComponent key. ` +
                "Pass a stable, distinct options.key for each instance, such as { key: (props) => props.id }."
            )
          } else {
            committed.add(mountKey)
          }
        }
        listeners.add(listener)
        if (!owned) {
          if (attempt !== undefined && attempt.memoMap === memoMap && unclaimed.get(mountKey) === attempt) {
            unclaimed.delete(mountKey)
            attempt.claim()
          } else {
            // Released after an unmount React then undid (such as `<Activity>`
            // showing it again), or another instance claimed the tree first.
            // Start one, and React renders with it.
            attempt = startMount(mountKey, props, () => props, memoMap)
          }
          owned = true
        }
        return () => {
          listeners.delete(listener)
          if (listeners.size > 0) return
          committed?.delete(mountKey)
          // StrictMode, and Suspense revealing content again, unsubscribe and
          // resubscribe within one synchronous pass. Release the tree a tick
          // later only if nothing resubscribed, so those keep the same tree.
          Effect.runFork(Effect.yieldNow.pipe(Effect.andThen(Effect.sync(closeIfUnused))))
        }
      },
      // Rendering starts the tree, so a transition suspends on it. A retry
      // after the first render suspended picks up the tree it started.
      getSnapshot: (): MountAttempt<Model, Msg, Props> | typeof ServerRender => {
        if (attempt !== undefined && attempt.memoMap === memoMap) return attempt
        const waiting = unclaimed.get(mountKey)
        if (waiting !== undefined && waiting.memoMap === memoMap) return (attempt = waiting)
        const started = startMount(mountKey, props, () => props, memoMap)
        unclaimed.set(mountKey, started)
        started.releaseUnlessClaimed(() => {
          if (unclaimed.get(mountKey) === started) unclaimed.delete(mountKey)
        })
        return (attempt = started)
      }
    }
  }

  function startMount(
    mountKey: string | typeof Embedded,
    props: unknown,
    latestProps: () => unknown,
    memoMap: Layer.MemoMap | undefined
  ): MountAttempt<Model, Msg, Props> {
    const host = createHost()
    const scope = Scope.makeUnsafe()
    let context: Context.Context<never> = Context.empty()
    let releaseTimer: Fiber.Fiber<void> | undefined
    let settleMounted!: (exit: Exit.Exit<Renderer.Root<Model, Msg, Props>, E>) => void
    // The Layer is built into `scope` rather than with `Effect.provide`, which
    // would release its services as soon as mounting finished.
    const mounting = Effect.runFork(
      Effect.gen(function* () {
        const services = memoMap !== undefined
          ? yield* Layer.buildWithMemoMap(layer, memoMap, scope)
          : yield* Layer.build(layer)
        context = Context.merge(yield* Effect.context<never>(), services)
        return yield* (mountInternalEffect(component, props as Component.PropsInput<Props>, host, {
          ...mountOptions,
          key: typeof mountKey === "string" ? mountKey : undefined
        }).pipe(
          Effect.provide(context)
        ) as Effect.Effect<Renderer.Root<Model, Msg, Props>, never, Scope.Scope>)
      }).pipe(
        Scope.provide(scope),
        Effect.onError(() => Scope.close(scope, Exit.void))
      ),
      { onFiberStart: (fiber) => { Fiber.runIn(fiber, scope) } }
    )
    const claim = () => {
      if (releaseTimer === undefined) return
      releaseTimer.interruptUnsafe()
      releaseTimer = undefined
    }
    const close = () => {
      claim()
      Effect.runForkWith(context)(Scope.close(scope, Exit.void))
    }
    const attempt: MountAttempt<Model, Msg, Props> = {
      host,
      memoMap,
      root: undefined,
      mounted: Object.assign(
        new Promise<void>((resolve, reject) => {
          settleMounted = (exit) =>
            Exit.match(exit, {
              onFailure: (cause) => {
                const reason = Cause.squash(cause)
                Object.assign(attempt.mounted, { status: "rejected", reason })
                reject(reason)
              },
              onSuccess: (root) => {
                attempt.root = root
                // React may have rendered new props while the tree was mounting.
                const latest = latestProps()
                if (latest !== props) root.setProps(latest as Props)
                Object.assign(attempt.mounted, { status: "fulfilled", value: undefined })
                resolve()
              }
            })
        }),
        { status: "pending" as const }
      ),
      releaseUnlessClaimed: (forget) => {
        releaseTimer = Effect.runForkWith(context)(Effect.sleep(releaseUnclaimedAfter).pipe(
          Effect.andThen(Effect.sync(() => {
            releaseTimer = undefined
            forget()
            close()
          }))
        ))
      },
      claim,
      close
    }
    // A tree closed before it mounted may never be rendered, so nothing else reads its failure.
    attempt.mounted.catch(() => {})
    // A Layer and mount that need nothing asynchronous have already finished.
    // Settling now lets React render the tree without suspending, so it never
    // shows the fallback, which React keeps up for at least 300ms.
    const exit = mounting.pollUnsafe()
    if (exit !== undefined) settleMounted(exit)
    else mounting.addObserver(settleMounted)
    return attempt
  }

  return Embedded as ComponentType<EmbeddedProps<Props>>
}

const ServerRender = Symbol.for("effect-ui-react/server-render")

function getServerSnapshot(): typeof ServerRender {
  return ServerRender
}

interface MountAttempt<Model, Msg, Props> {
  readonly host: InternalHost
  readonly memoMap: Layer.MemoMap | undefined
  /** Resolves once the tree has mounted, and rejects when mounting fails. */
  readonly mounted: Promise<void> & ReactPromise<void>
  root: Renderer.Root<Model, Msg, Props> | undefined
  /** Releases the tree after `releaseUnclaimedAfter` unless a committed instance claims it first. */
  readonly releaseUnlessClaimed: (forget: () => void) => void
  readonly claim: () => void
  readonly close: () => void
}

const EMPTY_RECORD: Record<PropertyKey, unknown> = {}
const EMPTY_ATTRS: Record<string, string> = Object.freeze({})
const EMPTY_PROPS: Record<string, unknown> = Object.freeze({})
const EMPTY_HOST_CHILDREN: HostNode[] = Object.freeze([]) as unknown as HostNode[]
const EMPTY_CHILDREN: ReadonlyArray<ReactNode> = []

function hasOwnKeys(record: Readonly<Record<string, unknown>>): boolean {
  for (const _ in record) return true
  return false
}

function sameKeys(
  a: Readonly<Record<string, unknown>>,
  b: Readonly<Record<string, unknown>>
): boolean {
  if (a === b) return true
  let count = 0
  for (const k in a) {
    if (!(k in b)) return false
    count++
  }
  for (const _ in b) count--
  return count === 0
}

const EMPTY_CONTROLLED: ReadonlySet<string> = new Set()

const SourceChanged = Symbol.for("effect-ui-react/source-changed")

interface SourceChanged {
  readonly [SourceChanged]: number
}

const isSourceChanged = Predicate.hasProperty(SourceChanged) as Predicate.Refinement<
  unknown,
  SourceChanged
>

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
  Predicate.isObject(input) &&
  Predicate.isFunction(input.current) &&
  Predicate.isFunction(input.version) &&
  Predicate.isFunction(input.subscribe)

const SourceSchema = <S extends Source<any>>() => Schema.declare((input): input is S => isSource(input))

const BridgeTargetSchema = Schema.declare((input): input is BridgeTarget =>
  Predicate.hasProperty(input, "kind") && (
    input.kind === "component"
      ? Predicate.hasProperty(input, "component")
      : (input.kind === "render" || input.kind === "node") &&
        Predicate.hasProperty(input, "source") && isSource(input.source)
  )
)

const renderDispatchIdentity = (msg: unknown) => msg

// Renders one React-created child inside its Effect owner or as a direct
// bridged subtree. Its props, render callback or node arrive through sources,
// so React updates re-render only this shell, never the owner.
// Effect UI tools show it as React.Placement (React content), React DevTools as
// EffectUI.Placement (an Effect UI helper).
const PLACEMENT_REACT_NAME = "EffectUI.Placement"
const PlacementShell = React.component({
  name: "React.Placement",
  props: Schema.Struct({
    target: BridgeTargetSchema,
    props: SourceSchema<Source<unknown>>()
  }),
  model: Schema.Number,
  // Shells forward whatever the content inside them dispatches, so their
  // messages are only known to be values.
  message: Schema.Unknown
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
 * Creates a renderer-agnostic React host instance for `effect/ui`.
 * Depends only on `effect`, `effect/ui`, and `react` (no `react-dom` or DOM globals).
 */
export function makeInternalHost(options?: InternalHostOptions): InternalHost {
  let nextId = 0
  const dirtyBoundaries = new Set<HostNode>()
  const dirtyBridges = new Set<RenderBridgeCacheEntry>()
  const onDirtyBridge = (entry: RenderBridgeCacheEntry) => {
    dirtyBridges.add(entry)
  }
  const pendingBoundaries = new Set<BoundaryState>()
  const commitLatch = Latch.makeUnsafe(true)
  const boundaryComponents = new Map<string, ComponentType<BoundaryProps>>()
  let attachedContext: Context.Context<any> | undefined
  const placements = Placements.make()

  function markBoundaryPending(boundary: BoundaryState) {
    pendingBoundaries.add(boundary)
    commitLatch.closeUnsafe()
  }

  function markBoundarySettled(boundary: BoundaryState) {
    if (pendingBoundaries.delete(boundary) && pendingBoundaries.size === 0) {
      commitLatch.openUnsafe()
    }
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
        } else if (Predicate.hasProperty(userRef, "current")) {
          userRef.current = instance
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
      boundary.firstCommit.openUnsafe()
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
    const rawChildren = target.children
    const count = rawChildren.length
    if (count === 0) {
      boundary.snapshot = jsx(Fragment, {})
    } else if (count === 1) {
      boundary.snapshot = jsx(Fragment, { children: toReact(rawChildren[0]!) })
    } else {
      const children = new Array<ReactNode>(count)
      for (let i = 0; i < count; i++) children[i] = toReact(rawChildren[i]!)
      boundary.snapshot = jsxs(Fragment, { children })
    }
  }

  function createBoundary(target: HostNode): BoundaryState {
    const listeners = makeListeners({
      onEmpty: () => markBoundarySettled(boundary)
    })
    const boundary: BoundaryState = {
      listeners,
      firstCommit: Latch.makeUnsafe(false),
      dirty: true,
      snapshot: null,
      store: {
        subscribe: listeners.subscribe,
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
      attrs: EMPTY_ATTRS,
      props: EMPTY_PROPS,
      children: EMPTY_HOST_CHILDREN,
      dirty: true
    }
    if (tag === "$root" || tag === "$boundary" || tag === "$placement") {
      created.boundary = createBoundary(created)
    }
    return created
  }

  function markAncestorsHaveEvents(target: HostNode | undefined) {
    let current = target
    while (current !== undefined && !current.hasEventDescendants) {
      current.hasEventDescendants = true
      current = current.parent
    }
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
    const children = parent.children
    const last = children.length - 1
    if (children[last] === child) children.pop()
    else if (children[0] === child) children.shift()
    else children.splice(children.indexOf(child), 1)
    child.parent = undefined
    markDirty(parent)
  }

  function remove(child: HostNode) {
    setEventsSuspended(child, true)
    if (child.tag === "$placement") {
      ;(child.props.$placementHandle as PlacementHandle | undefined)?.attach(undefined)
    }
    child.refTarget = undefined
    if (child.boundary !== undefined) {
      // Release current waiters without marking an uncommitted boundary as committed.
      if (child.boundary.firstCommit.openUnsafe()) {
        child.boundary.firstCommit.closeUnsafe()
      }
      markBoundarySettled(child.boundary)
    }
    detach(child)
  }

  function setEventsSuspended(target: HostNode, suspended: boolean) {
    if (Boolean(target.eventsSuspended) === suspended) return
    target.eventsSuspended = suspended
    if (target.eventBinding !== undefined) {
      target.eventBinding.current = suspended ? undefined : target.events
    }
    if (!target.hasEventDescendants) return
    const children = target.children
    for (let i = 0; i < children.length; i++) {
      setEventsSuspended(children[i]!, suspended)
    }
  }

  function setRecordEntry<V>(record: Record<string, V>, name: string, value: V | undefined): boolean {
    if (value === undefined) {
      if (!(name in record)) return false
      delete record[name]
      return true
    }
    if (Object.is(record[name], value)) return false
    record[name] = value
    return true
  }

  function getRenderDispatch(target: HostNode): (msg: unknown) => void {
    if (target.renderDispatch === undefined) {
      target.renderDispatch = (msg: unknown) => {
        target.events?.dispatch("$renderDispatch", renderDispatchIdentity, msg)
      }
    }
    return target.renderDispatch
  }

  function hasPropContent(target: HostNode): boolean {
    if (target.tag === "$text") return target.text !== ""
    if (target.tag === "$placementScope") return target.children.some(hasPropContent)
    return true
  }

  function renderPropNode(propNode: HostNode): ReactElement | undefined {
    if (!propNode.dirty) return propNode.cached as ReactElement | undefined
    // Settle descendants even when empty, so later changes can dirty this prop again.
    const children = propNode.children.map(toReact)
    if (!propNode.children.some(hasPropContent)) {
      propNode.cached = undefined
      propNode.dirty = false
      return undefined
    }
    const result = children.length === 1 && isValidElement(children[0])
      ? children[0]
      : children.length === 0
        ? jsx(Fragment, {})
        : children.length === 1
          ? jsx(Fragment, { children: children[0] })
          : jsxs(Fragment, { children })
    propNode.cached = result
    propNode.dirty = false
    return result
  }

  function renderElement(target: HostNode): ReactElement {
    const events = target.events
    if (events !== undefined && (target.handlerCache === undefined || target.eventBinding === undefined)) {
      if (hasOwnKeys(events.handlers)) {
        target.handlerCache ??= Object.create(null) as EventHandlerCache
        target.eventBinding ??= makeEventBinding(target.eventsSuspended ? undefined : events)
      }
    }
    const markers = scanPropMarkers(target.props)
    if (target.componentCache === undefined && (markers & PROP_MARKER_COMPONENT) !== 0) {
      target.componentCache = new Map()
    }
    let propOverrides: Record<string, ReactNode> | undefined
    const rawChildren = target.children
    const childCount = rawChildren.length
    let normalChildren: ReadonlyArray<ReactNode>
    if (childCount === 0) {
      normalChildren = EMPTY_CHILDREN
    } else {
      const list: Array<ReactNode> = []
      for (let i = 0; i < childCount; i++) {
        const child = rawChildren[i]!
        if (child.tag === "$prop") {
          const propName = child.props.$propName
          if (typeof propName === "string") {
            propOverrides ??= {}
            propOverrides[propName] = renderPropNode(child)
          }
          continue
        }
        list.push(toReact(child))
      }
      normalChildren = list.length === 0 ? EMPTY_CHILDREN : list
    }
    const attachRef = target.props.$hasRef === true
    // React searches past every later pending sibling for each placement.
    // A fresh group avoids that quadratic search on full replacements. Only
    // intrinsic parents are eligible: React components may inspect children.
    const batch = target.tag !== "$react" && isValidElement<{ children?: ReactNode }>(target.cached)
      ? batchReplacedChildren(target.cached.props.children, normalChildren, target.childBatchKey)
      : undefined
    if (batch !== undefined) target.childBatchKey = batch.key
    return toReactElement(target, batch?.children ?? normalChildren, {
      key: target.id,
      binding: events,
      eventBinding: target.eventBinding,
      onBeforeDispatch: options?.onBeforeDispatch,
      handlerCache: target.handlerCache,
      refCallback: attachRef ? getRefCallback(target) : undefined,
      componentCache: target.componentCache,
      onDirtyBridge,
      propOverrides,
      renderDynamic: (markers & PROP_MARKER_RENDER) !== 0
        ? (view) => renderView(view, {
            getBinding: () => target.events,
            dispatchMessage: getRenderDispatch(target),
            onBeforeDispatch: options?.onBeforeDispatch
          })
        : undefined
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
      next = createElement(getBoundaryComponent(
        name === PlacementShell.definition.name ? PLACEMENT_REACT_NAME : name
      ), {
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
      name, owner, bridgeContext, placements, PlacementShell as unknown as EffectComponentAny
    )
    return target.placementBridge
  }

  const afterCommit: Effect.Effect<void> = commitLatch.await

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
    if (boundary !== undefined) {
      yield* boundary.firstCommit.await
    }
    return Option.fromUndefinedOr(target.refTarget as Node | undefined)
  })

  const runMount = Effect.fnUntraced(function* (
    hostMount: Renderer.HostMount<HostNode>,
    send: (result: unknown) => Effect.Effect<void>,
    changes: Stream.Stream<unknown>
  ): Effect.fn.Return<void> {
    const resolved = yield* resolveRef(hostMount.node)
    if (Option.isNone(resolved)) return
    const issued = hostMount.mount as unknown as InternalIssuedMount
    return yield* issued.run(resolved.value, issued.args, changes, send)
  })

  const host: Renderer.Host<HostNode> = {
    elements: [React.name],
    controlled: options?.controlled ?? EMPTY_CONTROLLED,
    runsMounts: runMount,
    ...(options?.head !== undefined ? { head: options.head } : {}),
    createElement: node,
    createText: (text) => ({
      [HostNodeBrand]: true,
      id: nextId++,
      tag: "$text",
      text,
      attrs: EMPTY_ATTRS,
      props: EMPTY_PROPS,
      children: EMPTY_HOST_CHILDREN,
      dirty: true
    }),
    setText: (target, text) => {
      if (target.text === text) return
      target.text = text
      markDirty(target)
    },
    setAttr: (target, name, value) => {
      if (target.attrs === EMPTY_ATTRS) {
        if (value === undefined) return
        target.attrs = {}
      }
      if (setRecordEntry(target.attrs, name, value)) markDirty(target)
    },
    setProp: (target, name, value) => {
      if (name === "$placementHandle" && value !== target.props[name]) {
        const boundary = target.boundary!
        const output = createElement(getBoundaryComponent(PLACEMENT_REACT_NAME), { boundary })
        ;(value as PlacementHandle | undefined)?.attach({
          subscribe: boundary.store.subscribe,
          getSnapshot: () => output
        })
      }
      if (name === "$placementOwner" && value !== target.props[name]) {
        target.placementBridge = undefined
      }
      if (target.props === EMPTY_PROPS) {
        if (value === undefined) return
        target.props = {}
      }
      if (!setRecordEntry(target.props, name, value)) return
      if (target.boundary !== undefined) {
        target.dirty = true
        markDirty(target.parent)
        return
      }
      markDirty(target)
    },
    insertBefore: (parent, child, ref) => {
      if (child === ref) return
      if (ref === undefined && child.parent === undefined) {
        if (parent.children === EMPTY_HOST_CHILDREN) parent.children = [child]
        else parent.children.push(child)
        child.parent = parent
        if (Boolean(parent.eventsSuspended) !== Boolean(child.eventsSuspended)) {
          setEventsSuspended(child, Boolean(parent.eventsSuspended))
        }
        if (child.events !== undefined || child.eventBinding !== undefined || child.hasEventDescendants) {
          markAncestorsHaveEvents(parent)
        }
        markDirty(parent)
        return
      }
      const currentIndex = child.parent === parent ? parent.children.indexOf(child) : -1
      const targetIndex = ref === undefined ? parent.children.length : parent.children.indexOf(ref)
      if (targetIndex < 0) throw new Error("Reference node is not a child of parent")
      if (currentIndex >= 0 && currentIndex === targetIndex - 1) {
        return
      }
      detach(child)
      if (parent.children === EMPTY_HOST_CHILDREN) parent.children = []
      const insertIndex = currentIndex >= 0 && currentIndex < targetIndex ? targetIndex - 1 : targetIndex
      parent.children.splice(insertIndex, 0, child)
      child.parent = parent
      if (Boolean(parent.eventsSuspended) !== Boolean(child.eventsSuspended)) {
        setEventsSuspended(child, Boolean(parent.eventsSuspended))
      }
      if (child.events !== undefined || child.eventBinding !== undefined || child.hasEventDescendants) {
        markAncestorsHaveEvents(parent)
      }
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
        dispatch,
        options: eventOptions
      }
      markAncestorsHaveEvents(target.parent)
      if (target.eventBinding !== undefined) {
        target.eventBinding.current = target.eventsSuspended ? undefined : target.events
      }
      if (target.handlerCache !== undefined) {
        for (const name in target.handlerCache) {
          if (!(name in handlers)) delete target.handlerCache[name]
        }
      }
      if (!target.dirty && !sameKeys(prevHandlers ?? EMPTY_RECORD, handlers)) {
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
          markBoundaryPending(boundary)
          toNotify.push(boundary)
        }
      }
      const bridgesToNotify = Array.from(dirtyBridges)
      dirtyBridges.clear()
      // Pass 2: notify mounted React boundaries and component bridges once all snapshots are ready.
      for (const boundary of toNotify) {
        boundary.listeners.notify()
      }
      for (const bridge of bridgesToNotify) {
        bridge.source.notify()
      }
    }
  }

  const reactHost: React.HostService = {
    afterCommit,
    resolve: <Node>(target: Node) =>
      isHostNode(target)
        ? Option.fromUndefinedOr(target.refTarget as Node | undefined)
        : Option.some(target),
    resolveRef
  }

  const rawLayer: Layer.Layer<Renderer.Renderer | React.Host> = Layer.mergeAll(
    options?.services ?? Layer.empty,
    Renderer.layer(host),
    Layer.succeed(React.Host, reactHost),
    Layer.succeed(Placements.Service, placements)
  )

  const layer: Layer.Layer<Renderer.Renderer | React.Host> = Layer.effectContext(
    Effect.gen(function* () {
      const outerContext = yield* Effect.context<never>()
      const rendering = yield* buildInCurrentMemoMap(rawLayer)
      attachedContext = Context.merge(outerContext, rendering)
      return rendering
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
        subContainer.boundary!.firstCommit.openUnsafe()
        markBoundarySettled(subContainer.boundary!)
        Effect.runForkWith(ctx)(Scope.close(childScope, Exit.void))
      }
    }
  }

  function mountTarget(target: BridgeTarget, initialProps: unknown): SubtreeHandle {
    if (target.kind === "component") {
      return mountComponent(target.component, initialProps)
    }
    const handle = mountComponent(PlacementShell as unknown as EffectComponentAny, {
      target,
      props: makeSource(initialProps)
    })
    return {
      ...handle,
      setProps: (nextProps) => handle.setProps({ target, props: makeSource(nextProps) })
    }
  }

  function renderServerTarget(target: BridgeTarget, initialProps: unknown): ReactNode {
    const handle = mountTarget(target, initialProps)
    try {
      return handle.boundary.getSnapshot()
    } finally {
      handle.close()
    }
  }

  const bridgeContext: HostBridgeContext = {
    mount: mountTarget,
    renderServer: renderServerTarget
  }

  const rootBoundary = container.boundary!

  // The providers wrap the snapshot, not Root, so Root can subscribe to the
  // root boundary itself while its output still sees the host bridge.
  function RootComponent() {
    const bridged = createElement(
      ReactHostContext.Provider,
      { value: bridgeContext },
      useBoundarySnapshot(rootBoundary)
    )
    const memoMap = attachedContext !== undefined
      ? Context.getOrUndefined(attachedContext, Layer.CurrentMemoMap)
      : undefined
    return memoMap !== undefined
      ? createElement(MemoMapContext.Provider, { value: memoMap }, bridged)
      : bridged
  }
  Object.defineProperty(RootComponent, "name", { value: "EffectUI.Root" })
  RootComponent.displayName = "EffectUI.Root"

  const Root: ComponentType = RootComponent
  return { host, reactHost, rawLayer, layer, container, Root, bridge: bridgeContext, setContext }
}
