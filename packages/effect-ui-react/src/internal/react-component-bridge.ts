import type { Component, View } from "effect/ui"
import { Predicate, type Schema } from "effect"
import {
  createContext,
  createElement,
  useContext,
  useMemo,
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

/**
 * A real React `FunctionComponent<P>` produced by `React.toComponent(...)`,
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

export function isEffectComponent(value: unknown): value is EffectComponentAny {
  return (
    typeof value === "function" &&
    "definition" in value &&
    "init" in value &&
    "update" in value &&
    "view" in value
  )
}

/**
 * Runtime identity of an Effect UI shared-state owner (`Component.sharedKey`
 * or an owner component's `definition`).
 */
export interface SharedKeyLike {
  readonly name: string
  readonly sharesSchema?: Schema.Codec<any, any> | undefined
  readonly receives?: Schema.Codec<any, any> | undefined
}

export interface SharedRelayEntry {
  readonly key: SharedKeyLike
  readonly value: unknown
  readonly send: (message: unknown) => void
}

export type SharedRelayMap = ReadonlyMap<SharedKeyLike, SharedRelayEntry>

export interface BoundaryStore {
  readonly subscribe: (listener: () => void) => () => void
  readonly getSnapshot: () => ReactNode
}

export interface SubtreeHandle {
  readonly boundary: BoundaryStore
  readonly setProps: (props: unknown, shared?: SharedRelayMap) => void
  readonly close: () => void
}

export interface HostBridgeContext {
  readonly shared?: SharedRelayMap | undefined
  readonly mountComponent: (
    component: EffectComponentAny,
    initialProps: unknown,
    initialShared?: SharedRelayMap
  ) => SubtreeHandle
  readonly mountRender: (
    render: (h: any, props: any) => View.Input<any, any>,
    initialProps: unknown,
    initialShared?: SharedRelayMap
  ) => SubtreeHandle
  readonly mountDynamicNode: (
    node: View.Node<any, any>,
    dispatch: (msg: unknown) => void,
    initialShared?: SharedRelayMap
  ) => SubtreeHandle
  readonly renderServerComponent: (
    component: EffectComponentAny,
    initialProps: unknown,
    initialShared?: SharedRelayMap
  ) => ReactNode
  readonly renderServerRender: (
    render: (h: any, props: any) => View.Input<any, any>,
    initialProps: unknown,
    initialShared?: SharedRelayMap
  ) => ReactNode
  readonly renderServerDynamicNode: (
    node: View.Node<any, any>,
    dispatch: (msg: unknown) => void,
    initialShared?: SharedRelayMap
  ) => ReactNode
}

export const ReactHostContext = createContext<HostBridgeContext | undefined>(undefined)

export interface SharedRelayProviderProps {
  readonly sharedKey: SharedKeyLike
  readonly value: unknown
  readonly onSend: (message: unknown) => void
  readonly children?: ReactNode
}

/**
 * Publishes an Effect UI `shares` owner's live value and upward `send` bridge
 * into `ReactHostContext` so bridged subtrees (`h.component`,
 * `React.toComponent`, dynamic render callbacks) below it inherit that owner.
 * @internal
 */
export function SharedRelayProvider(props: SharedRelayProviderProps): ReactNode {
  const parent = useContext(ReactHostContext)
  const nextBridge = useMemo(() => {
    if (parent === undefined) return undefined
    const nextShared = new Map<SharedKeyLike, SharedRelayEntry>(parent.shared)
    nextShared.set(props.sharedKey, {
      key: props.sharedKey,
      value: props.value,
      send: props.onSend
    })
    return {
      ...parent,
      shared: nextShared
    }
  }, [parent, props.sharedKey, props.value, props.onSend])

  if (nextBridge === undefined) return props.children ?? null
  return createElement(ReactHostContext.Provider, { value: nextBridge }, props.children)
}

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

function sameShared(a: SharedRelayMap | undefined, b: SharedRelayMap | undefined): boolean {
  if (a === b) return true
  if (a === undefined || b === undefined || a.size !== b.size) return false
  for (const [key, entryA] of a) {
    const entryB = b.get(key)
    if (entryB === undefined) return false
    if (!Object.is(entryA.value, entryB.value) || entryA.send !== entryB.send) return false
  }
  return true
}

interface BridgeInstanceBox {
  bridge: HostBridgeContext
  handle: SubtreeHandle | undefined
  latestProps: unknown
  latestShared: SharedRelayMap | undefined
  updatingProps: boolean
  hasServerSnapshot: boolean
  serverSnapshotProps: unknown
  serverSnapshotShared: SharedRelayMap | undefined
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
  initialShared: SharedRelayMap | undefined,
  mount: (
    bridge: HostBridgeContext,
    props: unknown,
    shared: SharedRelayMap | undefined
  ) => SubtreeHandle,
  renderServer: (
    bridge: HostBridgeContext,
    props: unknown,
    shared: SharedRelayMap | undefined
  ) => ReactNode
): BridgeInstanceBox {
  const listeners = new Set<() => void>()
  const box: BridgeInstanceBox = {
    bridge,
    handle: undefined,
    latestProps: initialProps,
    latestShared: initialShared,
    updatingProps: false,
    hasServerSnapshot: false,
    serverSnapshotProps: undefined,
    serverSnapshotShared: undefined,
    serverSnapshot: null,
    listeners,
    unsubscribeBoundary: undefined,
    subscribe: (listener) => {
      listeners.add(listener)
      if (box.handle === undefined) {
        const handle = mount(box.bridge, box.latestProps, box.latestShared)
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
        !shallowEqual(box.serverSnapshotProps, box.latestProps) ||
        !sameShared(box.serverSnapshotShared, box.latestShared)
      ) {
        box.serverSnapshotProps = box.latestProps
        box.serverSnapshotShared = box.latestShared
        box.serverSnapshot = renderServer(box.bridge, box.latestProps, box.latestShared)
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
        bridge.shared,
        (currentBridge, props, shared) => currentBridge.mountComponent(component, props, shared),
        (currentBridge, props, shared) =>
          currentBridge.renderServerComponent(component, props, shared)
      )
    )
    box.bridge = bridge
    if (
      !shallowEqual(box.latestProps, reactProps) ||
      !sameShared(box.latestShared, bridge.shared)
    ) {
      box.latestProps = reactProps
      box.latestShared = bridge.shared
      box.updatingProps = true
      try {
        box.handle?.setProps(reactProps, bridge.shared)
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

  const subscribeVersion = (listener: () => void) => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }
  const getVersion = () => entry.version

  const RenderBridged = (reactProps: Record<string, unknown>) => {
    const bridge = useContext(ReactHostContext)
    if (bridge === undefined) {
      throw new Error(
        "effect-ui-react: h.component(...) must be rendered inside a ReactHost / ReactDomHost tree."
      )
    }
    useSyncExternalStore(subscribeVersion, getVersion, getVersion)
    const latestFn = entry.latestFn!
    const nextProps = { render: latestFn, reactProps }
    const [box] = useState(() =>
      createBridgeInstanceBox(
        bridge,
        nextProps,
        bridge.shared,
        (currentBridge, props, shared) => {
          const input = props as {
            readonly render: (h: any, props: any) => View.Input<any, any>
            readonly reactProps: unknown
          }
          return currentBridge.mountRender(input.render, input.reactProps, shared)
        },
        (currentBridge, props, shared) => {
          const input = props as {
            readonly render: (h: any, props: any) => View.Input<any, any>
            readonly reactProps: unknown
          }
          return currentBridge.renderServerRender(input.render, input.reactProps, shared)
        }
      )
    )
    box.bridge = bridge
    const prev = box.latestProps as {
      readonly render: unknown
      readonly reactProps: unknown
    }
    if (
      prev.render !== latestFn ||
      !shallowEqual(prev.reactProps, reactProps) ||
      !sameShared(box.latestShared, bridge.shared)
    ) {
      box.latestProps = nextProps
      box.latestShared = bridge.shared
      box.updatingProps = true
      try {
        box.handle?.setProps(nextProps, bridge.shared)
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
  const [box] = useState(() =>
    createBridgeInstanceBox(
      bridge,
      props,
      bridge.shared,
      (currentBridge, next, shared) => {
        const input = next as DynamicNodeBridgeProps
        return currentBridge.mountDynamicNode(input.node, input.dispatch, shared)
      },
      (currentBridge, next, shared) => {
        const input = next as DynamicNodeBridgeProps
        return currentBridge.renderServerDynamicNode(input.node, input.dispatch, shared)
      }
    )
  )
  box.bridge = bridge
  const prev = box.latestProps as DynamicNodeBridgeProps
  if (
    prev.node !== props.node ||
    prev.dispatch !== props.dispatch ||
    !sameShared(box.latestShared, bridge.shared)
  ) {
    box.latestProps = props
    box.latestShared = bridge.shared
    box.updatingProps = true
    try {
      box.handle?.setProps(props, bridge.shared)
    } finally {
      box.updatingProps = false
    }
  }

  return useSyncExternalStore(box.subscribe, box.getSnapshot, box.getServerSnapshot)
}
DynamicNodeBridge.displayName = "DynamicNodeBridge"
