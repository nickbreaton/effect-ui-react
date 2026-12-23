import type * as Renderer from "effect/ui/Renderer"
import type * as View from "effect/ui/View"
import * as Predicate from "effect/Predicate"
import {
  type ElementType,
  type Key,
  type ReactElement,
  type ReactNode
} from "react"
import { jsx, jsxs } from "react/jsx-runtime"
import {
  ComponentSymbol,
  createBridgedEffectComponent,
  createRenderBridgeEntry,
  isComponentMarker,
  isEventMarker,
  isNestedPropsContainer,
  MAX_NESTED_PROP_DEPTH,
  PROP_PATH_SEPARATOR,
  isRenderMarker,
  RenderSymbol,
  type ComponentBridgeCache,
  type HostBridge,
  type RenderBridgeCacheEntry,
  type ComponentMarker,
  type RenderMarker
} from "./react-component-bridge"

export type EventHandlerCache = Record<string, (...args: ReadonlyArray<any>) => void>

export interface EventBinding {
  current: Renderer.Events | undefined
}

// React may retain the previous props in an alternate fiber after removal.
// Its callbacks should keep a binding cell, not a HostNode and its subtree.
export function makeEventBinding(current: Renderer.Events | undefined): EventBinding {
  return { current }
}

const hasPreventDefault = (value: unknown): value is { preventDefault(): void } =>
  Predicate.isObject(value) && Predicate.isFunction(value.preventDefault)

function makeEventWrapper(
  name: string,
  source: EventBinding | (() => Renderer.Events | undefined),
  onBeforeDispatch?: ((payload: unknown) => void) | undefined
): (...args: ReadonlyArray<any>) => void {
  return (...args: ReadonlyArray<unknown>) => {
    const binding = Predicate.isFunction(source) ? source() : source.current
    if (binding === undefined || !(name in binding.handlers)) return
    const first = args[0]
    const options = binding.options[name]
    if (options?.preventDefault === "always" && hasPreventDefault(first)) {
      first.preventDefault()
    }
    onBeforeDispatch?.(args)
    binding.dispatch(
      name,
      binding.handlers[name],
      args,
      hasPreventDefault(first)
        ? (resultOptions) => {
            if (resultOptions.preventDefault) first.preventDefault()
          }
        : undefined
    )
  }
}

function resolveRenderMarker(
  marker: RenderMarker,
  renderDynamic: ((view: View.Input<any, any>) => ReactElement) | undefined
): unknown {
  if (renderDynamic === undefined) {
    throw new Error("renderView cannot resolve h.render(...) markers without a render helper")
  }
  const spec = marker[RenderSymbol]
  return spec.kind === "fn"
    ? (...args: ReadonlyArray<unknown>) => renderDynamic(spec.fn(...args))
    : renderDynamic(spec.view)
}

function getEventHandler(
  name: string,
  handlerCache: EventHandlerCache | undefined,
  eventBinding: EventBinding | undefined,
  getBinding: (() => Renderer.Events | undefined) | undefined,
  binding: Renderer.Events | undefined,
  onBeforeDispatch: ((payload: unknown) => void) | undefined
): (...args: ReadonlyArray<any>) => void {
  let wrapper = handlerCache?.[name]
  if (wrapper === undefined) {
    wrapper = makeEventWrapper(name, eventBinding ?? getBinding ?? (() => binding), onBeforeDispatch)
    if (handlerCache !== undefined) handlerCache[name] = wrapper
  }
  return wrapper
}

function resolveComponentEntry(
  path: string,
  marker: ComponentMarker,
  { componentCache, getBridge, onDirtyBridge }: ElementOptions
): unknown {
  if (componentCache === undefined || getBridge === undefined) {
    throw new Error(
      "renderView cannot mount Effect UI h.component(...) props without an owning ReactHost"
    )
  }
  const spec = marker[ComponentSymbol]
  const existing = componentCache.get(path)
  if (spec.kind === "component") {
    if (existing?.kind === "component" && existing.target === spec.component) {
      return existing.Wrapper
    }
    const Wrapper = createBridgedEffectComponent(spec.component, getBridge())
    componentCache.set(path, { kind: "component", target: spec.component, Wrapper })
    return Wrapper
  }
  if (existing?.kind === "render") {
    if (existing.source.stage(spec.fn)) {
      onDirtyBridge?.(existing)
    }
    return existing.Wrapper
  }
  const entry = createRenderBridgeEntry(spec.fn, getBridge())
  componentCache.set(path, entry)
  return entry.Wrapper
}

interface MarkerContext {
  readonly options: ElementOptions
  seenComponentProps: Set<string> | undefined
}

function resolveMarkers(
  value: unknown,
  path: string,
  ctx: MarkerContext,
  depth = 0
): unknown {
  const { options } = ctx
  const propOverrides = options.propOverrides
  if (propOverrides !== undefined && Object.hasOwn(propOverrides, path)) return propOverrides[path]
  if (!Predicate.isObjectOrArray(value)) return value
  if (isRenderMarker(value)) return resolveRenderMarker(value, options.renderDynamic)
  if (isComponentMarker(value)) {
    const resolved = resolveComponentEntry(path, value, options)
    ;(ctx.seenComponentProps ??= new Set()).add(path)
    return resolved
  }
  // Only nested markers reach here: top-level ones became handlers already.
  if (isEventMarker(value)) {
    return getEventHandler(
      path,
      options.handlerCache,
      options.eventBinding,
      options.getBinding,
      options.binding,
      options.onBeforeDispatch
    )
  }
  if (depth >= MAX_NESTED_PROP_DEPTH || !isNestedPropsContainer(value)) return value
  // Copy only the containers on the path to a marker; untouched data keeps
  // its identity.
  if (Array.isArray(value)) {
    let resolved: Array<unknown> | undefined
    for (let i = 0; i < value.length; i++) {
      const entry = value[i]
      if (propOverrides === undefined && !Predicate.isObjectOrArray(entry)) continue
      const next = resolveMarkers(entry, `${path}${PROP_PATH_SEPARATOR}${i}`, ctx, depth + 1)
      if (next === entry) continue
      resolved ??= value.slice()
      resolved[i] = next
    }
    return resolved ?? value
  }
  let resolved: Record<string, unknown> | undefined
  const record = value as Record<string, unknown>
  for (const key in record) {
    if (!Object.hasOwn(record, key)) continue
    const entry = record[key]
    if (propOverrides === undefined && !Predicate.isObjectOrArray(entry)) continue
    const next = resolveMarkers(entry, `${path}${PROP_PATH_SEPARATOR}${key}`, ctx, depth + 1)
    if (next === entry) continue
    resolved ??= { ...record }
    resolved[key] = next
  }
  return resolved ?? value
}

export interface ElementOptions {
  readonly key?: Key | undefined
  readonly binding?: Renderer.Events | undefined
  readonly eventBinding?: EventBinding | undefined
  readonly getBinding?: (() => Renderer.Events | undefined) | undefined
  readonly onBeforeDispatch?: ((payload: unknown) => void) | undefined
  readonly handlerCache?: EventHandlerCache | undefined
  readonly refCallback?: ((instance: unknown) => void) | undefined
  readonly componentCache?: ComponentBridgeCache | undefined
  /** The bridge for new `h.component(...)` wrappers; required with `componentCache`. */
  readonly getBridge?: (() => HostBridge) | undefined
  readonly onDirtyBridge?: ((entry: RenderBridgeCacheEntry) => void) | undefined
  readonly propOverrides?: Readonly<Record<string, ReactNode>> | undefined
  readonly renderDynamic?: ((view: View.Input<any, any>) => ReactElement) | undefined
}

// Shared by the host tree and pure view conversion.
export function toReactElement(
  node: {
    readonly tag: string
    readonly attrs: Readonly<Record<string, string>>
    readonly props: Readonly<Record<string, unknown>>
  },
  children: ReadonlyArray<ReactNode>,
  options: ElementOptions
): ReactElement {
  const {
    key, binding, eventBinding, getBinding, onBeforeDispatch, handlerCache, refCallback,
    componentCache, propOverrides
  } = options
  const isReactComponent = node.tag === "$react"
  const props: Record<string, unknown> = {}
  let effectiveKey: Key | undefined = key

  for (const name in node.attrs) {
    if (name === "key") {
      effectiveKey ??= node.attrs[name]
      continue
    }
    props[name] = node.attrs[name]
  }

  let markerCtx: MarkerContext | undefined
  for (const name in node.props) {
    if (name.charCodeAt(0) === 36) continue // "$"
    const value = node.props[name]
    if (name === "key") {
      effectiveKey ??= value as Key | undefined
      continue
    }
    if (!Predicate.isObjectOrArray(value)) {
      props[name] = value
    } else {
      markerCtx ??= { options, seenComponentProps: undefined }
      props[name] = resolveMarkers(value, name, markerCtx)
    }
  }

  if (componentCache !== undefined) {
    const seen = markerCtx?.seenComponentProps
    for (const name of componentCache.keys()) {
      if (!seen?.has(name)) {
        componentCache.delete(name)
      }
    }
  }

  if (propOverrides !== undefined) {
    for (const path in propOverrides) {
      if (!path.includes(PROP_PATH_SEPARATOR)) props[path] = propOverrides[path]
    }
  }

  if (refCallback !== undefined && node.props.$hasRef === true) {
    props.ref = refCallback
  }

  if (binding !== undefined) {
    const handlers = binding.handlers
    for (const name in handlers) {
      if (name.charCodeAt(0) === 36 || name.includes(PROP_PATH_SEPARATOR)) continue
      props[name] = getEventHandler(name, handlerCache, eventBinding, getBinding, binding, onBeforeDispatch)
    }
  }

  const type: ElementType = isReactComponent
    ? (node.props.$component as ElementType)
    : (node.tag as ElementType)
  // Omit props.children when absent, preserving function-as-child or explicit props.children.
  const count = children.length
  if (count === 0) return jsx(type, props, effectiveKey)
  if (count === 1) {
    props.children = children[0]
    return jsx(type, props, effectiveKey)
  }
  props.children = children
  return jsxs(type, props, effectiveKey)
}
