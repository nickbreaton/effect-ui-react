import * as Component from "effect/ui/Component"
import type * as Renderer from "effect/ui/Renderer"
import type * as View from "effect/ui/View"
import * as Equivalence from "effect/Equivalence"
import * as Predicate from "effect/Predicate"
import {
  isValidElement,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type FunctionComponent,
  type ReactNode
} from "react"

export const ComponentSymbol = Symbol.for("effect-ui-react/component")
export const ComponentRequirementsSymbol = Symbol.for("effect-ui-react/component-requirements")
export const RenderSymbol = Symbol.for("effect-ui-react/render")
export const EventSymbol = Symbol.for("effect-ui-react/event")

export interface EventMarker {
  readonly [EventSymbol]: true
  readonly handler: unknown
  readonly options?: View.EventOptions | undefined
}

export const isEventMarker = Predicate.hasProperty(EventSymbol) as Predicate.Refinement<
  unknown,
  EventMarker
>

// Separates the steps of a path to a marker nested in a prop, such as
// `items\0` + `0\0onDismiss`. Top-level prop names never contain it.
export const PROP_PATH_SEPARATOR = "\u0000"

// Markers may be nested through at most five prop containers. Besides bounding
// the work, this keeps circular plain objects from overflowing the stack.
export const MAX_NESTED_PROP_DEPTH = 5

export type RenderSpec =
  | { readonly kind: "view"; readonly view: View.Input<any, any> }
  | {
      readonly kind: "fn"
      readonly fn: (...args: ReadonlyArray<unknown>) => View.Input<any, any>
    }

export interface RenderMarker {
  readonly [RenderSymbol]: RenderSpec
}

export const isRenderMarker = Predicate.hasProperty(RenderSymbol) as Predicate.Refinement<
  unknown,
  RenderMarker
>

// Arrays and object literals, never class instances or React objects (including
// forwardRef and memo component types, which may carry circular metadata).
export function isNestedPropsContainer(value: unknown): value is object {
  if (Array.isArray(value)) return true
  if (!Predicate.isObject(value) || "$$typeof" in value || isValidElement(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

const RENDER_EVENT = "$renderDispatch"

/** Whether an element with these handlers renders dynamic content (`h.render(fn)`). */
export const hasRenderHandler = (handlers: Readonly<Record<string, unknown>>): boolean => RENDER_EVENT in handlers

/**
 * Lets content rendered inside React callbacks send messages through the
 * element that declared the callback. The renderer only accepts handlers it
 * gave the host, and it never sees the ones inside a callback's content, so
 * the element carries this one, whose payload produces the message.
 */
export const withRenderHandler = (
  builder: View.ElementBuilder<any, any, any, any>
): View.ElementBuilder<any, any, any, any> => builder.on(RENDER_EVENT, runRendered)

const runRendered = (produce: () => unknown): unknown => produce()

/** Sends the message `produce` returns through an element's render handler, reported as `event`. */
export function dispatchRendered(
  events: Renderer.Events | undefined,
  event: string,
  produce: () => unknown,
  onMessage?: (() => void) | undefined
): boolean {
  const handler = events?.handlers[RENDER_EVENT]
  return handler === undefined ? false : events!.dispatch(event, handler, produce, onMessage)
}

/**
 * An internal React `FunctionComponent<P>` produced by the host bridge,
 * carrying phantom Effect service requirements `R`.
 */
export type BridgedComponent<P, R = never> = FunctionComponent<P> & {
  readonly [ComponentRequirementsSymbol]?: () => R
}

/**
 * An opaque marker produced by `h.component(...)` and resolved into a stable
 * `ComponentType<P>` on the enclosing `HostNode`.
 */
export interface ComponentPropMarker<P, R = never> {
  readonly [ComponentSymbol]: (props: P) => void
  readonly [ComponentRequirementsSymbol]?: () => R
}

export type EffectComponentAny = Component.Mountable.Members<any, any, any, never>

export type ComponentSpec =
  | {
      readonly kind: "component"
      readonly component: EffectComponentAny
    }
  | {
      readonly kind: "render"
      readonly fn: (h: any, props: any) => View.Input<any, any>
    }

export interface ComponentMarker {
  readonly [ComponentSymbol]: ComponentSpec
}

export const isComponentMarker = Predicate.hasProperty(ComponentSymbol) as Predicate.Refinement<
  unknown,
  ComponentMarker
>

/** Bitmask returned by `scanPropMarkers`. */
export const PROP_MARKER_COMPONENT = 1
export const PROP_MARKER_RENDER = 2

/** Whether a prop value is, or nests inside arrays and object literals, an `h.component(...)` marker. */
export function containsComponentMarker(value: unknown): boolean {
  return (scanMarkerAtDepth(value, 0, PROP_MARKER_COMPONENT) & PROP_MARKER_COMPONENT) !== 0
}

/**
 * Scans a props record for `h.component(...)` and/or `h.render(...)` markers
 * in one zero-allocation pass, skipping primitive prop values immediately.
 */
export function scanPropMarkers(props: Readonly<Record<string, unknown>>): number {
  let found = 0
  for (const name in props) {
    if (name.charCodeAt(0) === 36) continue // "$"
    const value = props[name]
    if (!Predicate.isObjectOrArray(value)) continue
    found |= scanMarkerAtDepth(value, 0, PROP_MARKER_COMPONENT | PROP_MARKER_RENDER)
    if (found === (PROP_MARKER_COMPONENT | PROP_MARKER_RENDER)) return found
  }
  return found
}

function scanMarkerAtDepth(value: unknown, depth: number, target: number): number {
  if (!Predicate.isObjectOrArray(value)) return 0
  if ((target & PROP_MARKER_COMPONENT) !== 0 && isComponentMarker(value)) return PROP_MARKER_COMPONENT
  if ((target & PROP_MARKER_RENDER) !== 0 && isRenderMarker(value)) return PROP_MARKER_RENDER
  if (depth >= MAX_NESTED_PROP_DEPTH || !isNestedPropsContainer(value)) return 0
  let found = 0
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const entry = value[i]
      if (!Predicate.isObjectOrArray(entry)) continue
      found |= scanMarkerAtDepth(entry, depth + 1, target & ~found)
      if (found === target) return found
    }
    return found
  }
  const record = value as Record<string, unknown>
  for (const key in record) {
    if (!Object.hasOwn(record, key)) continue
    const entry = record[key]
    if (!Predicate.isObjectOrArray(entry)) continue
    found |= scanMarkerAtDepth(entry, depth + 1, target & ~found)
    if (found === target) return found
  }
  return found
}

export function isEffectComponent(value: unknown): value is EffectComponentAny {
  return Component.isComponent(value) && Predicate.hasProperty(value, "view")
}

export interface BoundaryStore {
  readonly subscribe: (listener: () => void) => () => void
  readonly getSnapshot: () => ReactNode
}

export interface SubtreeHandle {
  readonly boundary: BoundaryStore
  readonly setProps: (props: unknown) => void
  readonly close: () => void
}

/**
 * A stable handle on a value React recomputes whenever the owning Effect view
 * renders: an `h.component((h, props) => ...)` callback or a dynamic node.
 * Placed shells read `current()` and re-render on `subscribe`, so a new value
 * never goes back through the owner (which would re-render it in a loop).
 */
export interface Source<A> {
  readonly current: () => A
  readonly subscribe: (listener: () => void) => () => void
}

export interface WritableSource<A> extends Source<A> {
  readonly set: (value: A) => void
  readonly stage: (value: A) => boolean
  readonly notify: () => void
}

export type RenderSource = Source<(h: any, props: any) => View.Input<any, any>>

export interface DynamicNodeValue {
  readonly node: View.Node<any, any>
  readonly dispatch: (msg: unknown) => void
}

export type DynamicNodeSource = Source<DynamicNodeValue>

export type BridgeTarget =
  | { readonly kind: "component"; readonly component: EffectComponentAny }
  | { readonly kind: "render"; readonly source: RenderSource }
  | { readonly kind: "node"; readonly source: DynamicNodeSource }

export interface Listeners {
  readonly size: number
  readonly subscribe: (listener: () => void) => () => void
  readonly notify: () => void
}

export function makeListeners(hooks?: {
  readonly onFirst?: () => void
  readonly onEmpty?: () => void
}): Listeners {
  const set = new Set<() => void>()
  return {
    get size() {
      return set.size
    },
    notify: () => {
      for (const listener of set) listener()
    },
    subscribe: (listener) => {
      const wasEmpty = set.size === 0
      set.add(listener)
      if (wasEmpty) hooks?.onFirst?.()
      return () => {
        if (set.delete(listener) && set.size === 0) hooks?.onEmpty?.()
      }
    }
  }
}

export function makeSource<A>(initial: A): WritableSource<A> {
  let value = initial
  const listeners = makeListeners()
  return {
    current: () => value,
    subscribe: listeners.subscribe,
    stage: (next) => {
      if (Object.is(value, next)) return false
      value = next
      return true
    },
    notify: listeners.notify,
    set: (next) => {
      value = next
      listeners.notify()
    }
  }
}

/**
 * Mounts Effect content for React wrappers. Each wrapper keeps the bridge of
 * the view that declared it, so what it shows belongs to that view's
 * component wherever React renders it.
 */
export interface HostBridge {
  readonly mount: (target: BridgeTarget, initialProps: unknown) => SubtreeHandle
  readonly renderServer: (target: BridgeTarget, initialProps: unknown) => ReactNode
}

const shallowRecordEqual = Equivalence.Record(Equivalence.make<unknown>(Object.is))

function shallowEqual(a: unknown, b: unknown): boolean {
  return Object.is(a, b) || (Predicate.isObject(a) && Predicate.isObject(b) && shallowRecordEqual(a, b))
}

interface BridgeInstanceBox extends BoundaryStore {
  readonly update: (props: unknown) => void
  readonly getServerSnapshot: () => ReactNode
}

function createBridgeInstanceBox(
  bridge: HostBridge,
  target: BridgeTarget,
  initialProps: unknown
): BridgeInstanceBox {
  let mounted: { readonly handle: SubtreeHandle; readonly unsubscribe: () => void } | undefined
  let latestProps = initialProps
  let updatingProps = false
  let serverSnapshot: { readonly props: unknown; readonly value: ReactNode } | undefined
  const listeners = makeListeners({
    onFirst: () => {
      if (mounted !== undefined) return
      const handle = bridge.mount(target, latestProps)
      const unsubscribe = handle.boundary.subscribe(() => {
        if (!updatingProps) listeners.notify()
      })
      mounted = { handle, unsubscribe }
    },
    onEmpty: () => {
      if (mounted === undefined) return
      const current = mounted
      mounted = undefined
      current.unsubscribe()
      current.handle.close()
    }
  })

  return {
    update: (props) => {
      if (shallowEqual(latestProps, props)) return
      latestProps = props
      // React is already rendering these props; don't notify it recursively.
      updatingProps = true
      try {
        mounted?.handle.setProps(props)
      } finally {
        updatingProps = false
      }
    },
    subscribe: listeners.subscribe,
    getSnapshot: () => mounted?.handle.boundary.getSnapshot() ?? null,
    getServerSnapshot: () => {
      if (serverSnapshot === undefined || !shallowEqual(serverSnapshot.props, latestProps)) {
        serverSnapshot = { props: latestProps, value: bridge.renderServer(target, latestProps) }
      }
      return serverSnapshot.value
    }
  }
}

function useHostBridge(bridge: HostBridge, target: BridgeTarget, props: unknown): ReactNode {
  const [box] = useState(() => createBridgeInstanceBox(bridge, target, props))
  box.update(props)
  return useSyncExternalStore(box.subscribe, box.getSnapshot, box.getServerSnapshot)
}

/**
 * Creates a React `ComponentType` that mounts an Effect UI component through
 * `bridge` via `useSyncExternalStore` (zero `useEffect` or `useLayoutEffect`),
 * forwarding React props straight through and rendering synchronously on SSR
 * via `getServerSnapshot`.
 */
export function createBridgedEffectComponent(
  component: EffectComponentAny,
  bridge: HostBridge
): ComponentType<any> {
  const name = component.definition.name
  const target: BridgeTarget = { kind: "component", component }
  const Bridged = (reactProps: Record<string, unknown>) => useHostBridge(bridge, target, reactProps)
  Object.defineProperty(Bridged, "name", { value: `EffectUI(${name})` })
  Bridged.displayName = `EffectUI(${name})`
  return Bridged
}

export type ComponentBridgeCacheEntry =
  | {
      readonly kind: "component"
      readonly target: EffectComponentAny
      readonly Wrapper: ComponentType<any>
    }
  | RenderBridgeCacheEntry

export interface RenderBridgeCacheEntry {
  readonly kind: "render"
  readonly Wrapper: ComponentType<any>
  readonly source: WritableSource<(h: any, props: any) => View.Input<any, any>>
}

export type ComponentBridgeCache = Map<string, ComponentBridgeCacheEntry>

/**
 * Creates a stable host-node cache entry for `h.component((h, props) => ...)`.
 * The `Wrapper` identity stays constant while `entry.source` updates in place.
 */
export function createRenderBridgeEntry(
  initialFn: (h: any, props: any) => View.Input<any, any>,
  bridge: HostBridge
): RenderBridgeCacheEntry {
  const source = makeSource(initialFn)
  const target: BridgeTarget = { kind: "render", source }
  const RenderBridged = (reactProps: Record<string, unknown>) => useHostBridge(bridge, target, reactProps)

  RenderBridged.displayName = "EffectUI.Component"
  return {
    kind: "render",
    Wrapper: RenderBridged,
    source
  }
}

export interface DynamicNodeBridgeProps {
  readonly bridge: HostBridge
  readonly node: View.Node<any, any>
  readonly dispatch: (msg: unknown) => void
}

/**
 * Stable React component used for per-node runtime mounting inside dynamic
 * `h.render((...args) => ...)` and function-as-child callbacks (Effect child
 * components, `onMount`, or nested `h.component` props).
 */
export function DynamicNodeBridge(props: DynamicNodeBridgeProps): ReactNode {
  const [source] = useState(() => makeSource<DynamicNodeValue>({ node: props.node, dispatch: props.dispatch }))
  const prev = source.current()
  if (prev.node !== props.node || prev.dispatch !== props.dispatch) {
    source.set({ node: props.node, dispatch: props.dispatch })
  }
  return useHostBridge(props.bridge, { kind: "node", source }, undefined)
}
DynamicNodeBridge.displayName = "EffectUI.Render"
