import type * as Component from "effect/ui/Component"
import type * as View from "effect/ui/View"
import * as Predicate from "effect/Predicate"
import {
  createContext,
  createElement,
  isValidElement,
  useContext,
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
  readonly [EventSymbol]: {
    readonly handler: unknown
    readonly options?: View.EventOptions | undefined
  }
}

export function isEventMarker(value: unknown): value is EventMarker {
  return Predicate.isObject(value) && EventSymbol in value
}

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

export function isRenderMarker(value: unknown): value is RenderMarker {
  return Predicate.isObject(value) && RenderSymbol in value
}

// Arrays and object literals, never class instances or React objects (including
// forwardRef and memo component types, which may carry circular metadata).
export function isNestedPropsContainer(value: unknown): value is object {
  if (Array.isArray(value)) return true
  if (!Predicate.isObject(value) || "$$typeof" in value || isValidElement(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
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

export function isComponentMarker(value: unknown): value is ComponentMarker {
  return Predicate.isObject(value) && ComponentSymbol in value
}

/** Whether a prop value is, or nests inside arrays and object literals, an `h.component(...)` marker. */
export function containsComponentMarker(value: unknown): boolean {
  return containsComponentMarkerAtDepth(value, 0)
}

function containsComponentMarkerAtDepth(value: unknown, depth: number): boolean {
  if (isComponentMarker(value)) return true
  if (depth >= MAX_NESTED_PROP_DEPTH || !isNestedPropsContainer(value)) return false
  for (const entry of Object.values(value)) {
    if (containsComponentMarkerAtDepth(entry, depth + 1)) return true
  }
  return false
}

export function isEffectComponent(value: unknown): value is EffectComponentAny {
  return (
    typeof value === "function" &&
    "definition" in value &&
    "init" in value &&
    "update" in value &&
    "view" in value
  )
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
  readonly version: () => number
  readonly subscribe: (listener: () => void) => () => void
}

export type RenderSource = Source<(h: any, props: any) => View.Input<any, any>>

export interface DynamicNodeValue {
  readonly node: View.Node<any, any>
  readonly dispatch: (msg: unknown) => void
}

export type DynamicNodeSource = Source<DynamicNodeValue>

export function makeSource<A>(initial: A): Source<A> & { readonly set: (value: A) => void } {
  let value = initial
  let version = 0
  const listeners = new Set<() => void>()
  return {
    current: () => value,
    version: () => version,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    set: (next) => {
      value = next
      version++
      for (const listener of listeners) listener()
    }
  }
}

export interface HostBridgeContext {
  readonly mountComponent: (
    component: EffectComponentAny,
    initialProps: unknown
  ) => SubtreeHandle
  readonly mountRender: (
    render: RenderSource,
    initialProps: unknown
  ) => SubtreeHandle
  readonly mountDynamicNode: (source: DynamicNodeSource) => SubtreeHandle
  readonly renderServerComponent: (
    component: EffectComponentAny,
    initialProps: unknown
  ) => ReactNode
  readonly renderServerRender: (
    render: RenderSource,
    initialProps: unknown
  ) => ReactNode
  readonly renderServerDynamicNode: (source: DynamicNodeSource) => ReactNode
}

export const ReactHostContext = createContext<HostBridgeContext | undefined>(undefined)

function shallowEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (!Predicate.isObject(a) || !Predicate.isObject(b)) return false
  const aRec = a as Record<string, unknown>
  const bRec = b as Record<string, unknown>
  const aKeys = Object.keys(aRec)
  const bKeys = Object.keys(bRec)
  if (aKeys.length !== bKeys.length) return false
  for (const key of aKeys) {
    if (!(key in bRec) || !Object.is(aRec[key], bRec[key])) return false
  }
  return true
}

interface BridgeInstanceBox extends BoundaryStore {
  readonly update: (bridge: HostBridgeContext, props: unknown) => void
  readonly getServerSnapshot: () => ReactNode
}

function createBridgeInstanceBox(
  bridge: HostBridgeContext,
  initialProps: unknown,
  mount: (bridge: HostBridgeContext, props: unknown) => SubtreeHandle,
  renderServer: (bridge: HostBridgeContext, props: unknown) => ReactNode
): BridgeInstanceBox {
  const listeners = new Set<() => void>()
  let mounted: { readonly handle: SubtreeHandle; readonly unsubscribe: () => void } | undefined
  let latestProps = initialProps
  let updatingProps = false
  let serverSnapshot: { readonly props: unknown; readonly value: ReactNode } | undefined

  return {
    update: (nextBridge, props) => {
      bridge = nextBridge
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
    subscribe: (listener) => {
      listeners.add(listener)
      if (mounted === undefined) {
        const handle = mount(bridge, latestProps)
        const unsubscribe = handle.boundary.subscribe(() => {
          if (updatingProps) return
          for (const current of listeners) current()
        })
        mounted = { handle, unsubscribe }
      }
      return () => {
        listeners.delete(listener)
        if (listeners.size === 0 && mounted !== undefined) {
          const current = mounted
          mounted = undefined
          current.unsubscribe()
          current.handle.close()
        }
      }
    },
    getSnapshot: () => mounted?.handle.boundary.getSnapshot() ?? null,
    getServerSnapshot: () => {
      if (serverSnapshot === undefined || !shallowEqual(serverSnapshot.props, latestProps)) {
        serverSnapshot = { props: latestProps, value: renderServer(bridge, latestProps) }
      }
      return serverSnapshot.value
    }
  }
}

/**
 * Creates a React `ComponentType` that mounts an Effect UI component inside
 * the enclosing `ReactHost` context via `useSyncExternalStore` (zero `useEffect`
 * or `useLayoutEffect`), forwarding React props straight through and rendering
 * synchronously on SSR via `getServerSnapshot`.
 */
export function createBridgedEffectComponent(
  component: EffectComponentAny
): ComponentType<any> {
  const name = component.definition.name
  const Bridged = (reactProps: Record<string, unknown>) => {
    const bridge = useContext(ReactHostContext)
    if (bridge === undefined) {
      throw new Error(
        `effect-ui-react: <${name} /> must be rendered inside a ReactHost / ReactDomHost tree.`
      )
    }
    const [box] = useState(() =>
      createBridgeInstanceBox(
        bridge,
        reactProps,
        (currentBridge, props) => currentBridge.mountComponent(component, props),
        (currentBridge, props) =>
          currentBridge.renderServerComponent(component, props)
      )
    )
    box.update(bridge, reactProps)

    return useSyncExternalStore(box.subscribe, box.getSnapshot, box.getServerSnapshot)
  }
  Object.defineProperty(Bridged, "name", { value: name })
  Bridged.displayName = name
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
  latestFn: (h: any, props: any) => View.Input<any, any>
  version: number
  readonly listeners: Set<() => void>
}

export type ComponentBridgeCache = Map<string, ComponentBridgeCacheEntry>

/**
 * Creates a stable host-node cache entry for `h.component((h, props) => ...)`.
 * The `Wrapper` identity stays constant while `entry.latestFn` updates in place.
 */
export function createRenderBridgeEntry(
  initialFn: (h: any, props: any) => View.Input<any, any>
): RenderBridgeCacheEntry {
  const listeners = new Set<() => void>()
  const source: RenderSource = {
    current: () => entry.latestFn,
    version: () => entry.version,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    }
  }

  const RenderBridged = (reactProps: Record<string, unknown>) => {
    const bridge = useContext(ReactHostContext)
    if (bridge === undefined) {
      throw new Error(
        "effect-ui-react: h.component(...) must be rendered inside a ReactHost / ReactDomHost tree."
      )
    }
    const [box] = useState(() =>
      createBridgeInstanceBox(
        bridge,
        reactProps,
        (currentBridge, props) => currentBridge.mountRender(source, props),
        (currentBridge, props) => currentBridge.renderServerRender(source, props)
      )
    )
    box.update(bridge, reactProps)

    return useSyncExternalStore(box.subscribe, box.getSnapshot, box.getServerSnapshot)
  }

  RenderBridged.displayName = "ReactComponentBridge"
  const entry: RenderBridgeCacheEntry = {
    kind: "render",
    Wrapper: RenderBridged,
    latestFn: initialFn,
    version: 0,
    listeners
  }
  return entry
}

export interface DynamicNodeBridgeProps {
  readonly node: View.Node<any, any>
  readonly dispatch: (msg: unknown) => void
}

/**
 * Stable React component used for per-node runtime mounting inside dynamic
 * `h.render((...args) => ...)` and function-as-child callbacks (Effect child
 * components, `onMount`, or nested `h.component` props).
 */
export function DynamicNodeBridge(props: DynamicNodeBridgeProps): ReactNode {
  const bridge = useContext(ReactHostContext)
  if (bridge === undefined) {
    throw new Error(
      "effect-ui-react: dynamic render callbacks with Effect UI child components or onMount require an owning ReactHost / ReactDomHost."
    )
  }
  const [source] = useState(() => makeSource<DynamicNodeValue>({ node: props.node, dispatch: props.dispatch }))
  const [box] = useState(() =>
    createBridgeInstanceBox(
      bridge,
      source,
      (currentBridge) => currentBridge.mountDynamicNode(source),
      (currentBridge) => currentBridge.renderServerDynamicNode(source)
    )
  )
  box.update(bridge, source)
  const prev = source.current()
  if (prev.node !== props.node || prev.dispatch !== props.dispatch) {
    source.set({ node: props.node, dispatch: props.dispatch })
  }

  return useSyncExternalStore(box.subscribe, box.getSnapshot, box.getServerSnapshot)
}
DynamicNodeBridge.displayName = "DynamicNodeBridge"
