import type { Component, View } from "effect/ui"
import { Predicate } from "effect"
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
export const RENDER_FN_TARGET = Symbol.for("effect-ui-react/render-fn")
export const ComponentRequirementsSymbol = Symbol.for("effect-ui-react/component-requirements")
export const RenderSymbol = Symbol.for("effect-ui-react/render")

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

// Arrays and object literals, never class instances or React elements, so
// prop data such as Dates or library objects is left alone.
export function isNestedPropsContainer(value: unknown): value is object {
  if (Array.isArray(value)) return true
  if (!Predicate.isObject(value) || isValidElement(value)) return false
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
  if (isComponentMarker(value)) return true
  if (!isNestedPropsContainer(value)) return false
  for (const entry of Object.values(value)) {
    if (containsComponentMarker(entry)) return true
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

interface BridgeInstanceBox {
  bridge: HostBridgeContext
  handle: SubtreeHandle | undefined
  latestProps: unknown
  updatingProps: boolean
  hasServerSnapshot: boolean
  serverSnapshotProps: unknown
  serverSnapshot: ReactNode
  readonly listeners: Set<() => void>
  unsubscribeBoundary: (() => void) | undefined
  readonly subscribe: (listener: () => void) => () => void
  readonly getSnapshot: () => ReactNode
  readonly getServerSnapshot: () => ReactNode
}

function createBridgeInstanceBox(
  bridge: HostBridgeContext,
  initialProps: unknown,
  mount: (
    bridge: HostBridgeContext,
    props: unknown
  ) => SubtreeHandle,
  renderServer: (
    bridge: HostBridgeContext,
    props: unknown
  ) => ReactNode
): BridgeInstanceBox {
  const listeners = new Set<() => void>()
  const box: BridgeInstanceBox = {
    bridge,
    handle: undefined,
    latestProps: initialProps,
    updatingProps: false,
    hasServerSnapshot: false,
    serverSnapshotProps: undefined,
    serverSnapshot: null,
    listeners,
    unsubscribeBoundary: undefined,
    subscribe: (listener) => {
      listeners.add(listener)
      if (box.handle === undefined) {
        const handle = mount(box.bridge, box.latestProps)
        box.handle = handle
        box.unsubscribeBoundary = handle.boundary.subscribe(() => {
          if (box.updatingProps) return
          for (const current of listeners) current()
        })
      }
      return () => {
        listeners.delete(listener)
        if (listeners.size === 0 && box.handle !== undefined) {
          box.unsubscribeBoundary?.()
          box.unsubscribeBoundary = undefined
          const current = box.handle
          box.handle = undefined
          current.close()
        }
      }
    },
    getSnapshot: () => (box.handle !== undefined ? box.handle.boundary.getSnapshot() : null),
    getServerSnapshot: () => {
      if (
        !box.hasServerSnapshot ||
        !shallowEqual(box.serverSnapshotProps, box.latestProps)
      ) {
        box.serverSnapshotProps = box.latestProps
        box.serverSnapshot = renderServer(box.bridge, box.latestProps)
        box.hasServerSnapshot = true
      }
      return box.serverSnapshot
    }
  }
  return box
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
  const name = component.definition?.name ?? "EffectComponent"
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
    box.bridge = bridge
    if (!shallowEqual(box.latestProps, reactProps)) {
      box.latestProps = reactProps
      box.updatingProps = true
      try {
        box.handle?.setProps(reactProps)
      } finally {
        box.updatingProps = false
      }
    }

    return useSyncExternalStore(box.subscribe, box.getSnapshot, box.getServerSnapshot)
  }
  Object.defineProperty(Bridged, "name", { value: name })
  Bridged.displayName = name
  return Bridged
}

export interface ComponentBridgeCacheEntry {
  readonly target: unknown
  readonly Wrapper: ComponentType<any>
  latestFn?: (h: any, props: any) => View.Input<any, any>
  version: number
  readonly listeners?: Set<() => void>
}

export type ComponentBridgeCache = Map<string, ComponentBridgeCacheEntry>

/**
 * Creates a stable host-node cache entry for `h.component((h, props) => ...)`.
 * The `Wrapper` identity stays constant while `entry.latestFn` updates in place.
 */
export function createRenderBridgeEntry(
  initialFn: (h: any, props: any) => View.Input<any, any>
): ComponentBridgeCacheEntry {
  const listeners = new Set<() => void>()
  const entry: ComponentBridgeCacheEntry = {
    target: RENDER_FN_TARGET,
    Wrapper: null as unknown as ComponentType<any>,
    latestFn: initialFn,
    version: 0,
    listeners
  }

  const source: RenderSource = {
    current: () => entry.latestFn!,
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
    const nextProps = { render: source, reactProps }
    const [box] = useState(() =>
      createBridgeInstanceBox(
        bridge,
        nextProps,
        (currentBridge, props) => {
          const input = props as { readonly render: RenderSource; readonly reactProps: unknown }
          return currentBridge.mountRender(input.render, input.reactProps)
        },
        (currentBridge, props) => {
          const input = props as { readonly render: RenderSource; readonly reactProps: unknown }
          return currentBridge.renderServerRender(input.render, input.reactProps)
        }
      )
    )
    box.bridge = bridge
    const prev = box.latestProps as { readonly reactProps: unknown }
    if (!shallowEqual(prev.reactProps, reactProps)) {
      box.latestProps = nextProps
      box.updatingProps = true
      try {
        box.handle?.setProps(nextProps)
      } finally {
        box.updatingProps = false
      }
    }

    return useSyncExternalStore(box.subscribe, box.getSnapshot, box.getServerSnapshot)
  }

  RenderBridged.displayName = "ReactComponentBridge"
  ;(entry as { Wrapper: ComponentType<any> }).Wrapper = RenderBridged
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
  box.bridge = bridge
  const prev = source.current()
  if (prev.node !== props.node || prev.dispatch !== props.dispatch) {
    source.set({ node: props.node, dispatch: props.dispatch })
  }

  return useSyncExternalStore(box.subscribe, box.getSnapshot, box.getServerSnapshot)
}
DynamicNodeBridge.displayName = "DynamicNodeBridge"
