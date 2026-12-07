import type * as Renderer from "effect/ui/Renderer"
import type * as View from "effect/ui/View"
import * as Predicate from "effect/Predicate"
import {
  createElement,
  type ElementType,
  type Key,
  type ReactElement,
  type ReactNode
} from "react"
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
  type RenderBridgeCacheEntry,
  type ComponentMarker,
  type RenderMarker
} from "./react-component-bridge.js"

export type EventHandlerCache = Map<string, (...args: ReadonlyArray<any>) => void>

export interface EventBinding {
  current: Renderer.Events | undefined
  readonly get: () => Renderer.Events | undefined
}

// React may retain the previous props in an alternate fiber after removal.
// Its callbacks should keep a binding cell, not a HostNode and its subtree.
export function makeEventBinding(current: Renderer.Events): EventBinding {
  const binding: EventBinding = { current, get: () => binding.current }
  return binding
}

function hasPreventDefault(value: unknown): value is { preventDefault(): void } {
  return Predicate.isObject(value) && typeof (value as Record<string, unknown>).preventDefault === "function"
}

function makeEventWrapper(
  name: string,
  getBinding: () => Renderer.Events | undefined
): (...args: ReadonlyArray<any>) => void {
  return (...args: ReadonlyArray<unknown>) => {
    const binding = getBinding()
    if (binding === undefined || !(name in binding.handlers)) return
    const first = args[0]
    const options = binding.options[name]
    if (options?.preventDefault === "always" && hasPreventDefault(first)) {
      first.preventDefault()
    }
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

function resolveMarkers(
  value: unknown,
  path: string,
  renderDynamic: ((view: View.Input<any, any>) => ReactElement) | undefined,
  resolveComponent: (path: string, marker: ComponentMarker) => unknown,
  resolveEvent: (path: string) => unknown,
  propOverrides: Readonly<Record<string, ReactNode>> | undefined,
  depth = 0
): unknown {
  if (propOverrides !== undefined && Object.hasOwn(propOverrides, path)) return propOverrides[path]
  if (isRenderMarker(value)) return resolveRenderMarker(value, renderDynamic)
  if (isComponentMarker(value)) return resolveComponent(path, value)
  // Only nested markers reach here: top-level ones became handlers already.
  if (isEventMarker(value)) return resolveEvent(path)
  if (depth >= MAX_NESTED_PROP_DEPTH || !isNestedPropsContainer(value)) return value
  // Copy only the containers on the path to a marker; untouched data keeps
  // its identity.
  let resolved: Record<string, unknown> | Array<unknown> | undefined
  for (const [key, entry] of Object.entries(value)) {
    const next = resolveMarkers(entry, `${path}${PROP_PATH_SEPARATOR}${key}`, renderDynamic, resolveComponent, resolveEvent, propOverrides, depth + 1)
    if (next === entry) continue
    resolved ??= Array.isArray(value) ? [...value] : { ...(value as Record<string, unknown>) }
    ;(resolved as Record<string, unknown>)[key] = next
  }
  return resolved ?? value
}

export interface ElementOptions {
  readonly key?: Key | undefined
  readonly binding?: Renderer.Events | undefined
  readonly getBinding?: (() => Renderer.Events | undefined) | undefined
  readonly handlerCache?: EventHandlerCache | undefined
  readonly refCallback?: ((instance: unknown) => void) | undefined
  readonly componentCache?: ComponentBridgeCache | undefined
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
  {
    key, binding, getBinding, handlerCache, refCallback,
    componentCache, onDirtyBridge, propOverrides, renderDynamic
  }: ElementOptions
): ReactElement {
  const isReactComponent = node.tag === "$react"
  const props: Record<string, unknown> = { ...node.attrs }
  let seenComponentProps: Set<string> | undefined

  // Each `h.component(...)` marker is cached by its path through the props
  // (`Component`, or `config\0components\0Hero\0render` when nested), so the
  // bridged React component keeps its identity across re-renders.
  const resolveComponent = (path: string, marker: ComponentMarker): unknown => {
    if (componentCache === undefined) {
      throw new Error(
        "renderView cannot mount Effect UI h.component(...) props without an owning ReactHost"
      )
    }
    seenComponentProps ??= new Set()
    seenComponentProps.add(path)
    const spec = marker[ComponentSymbol]
    const existing = componentCache.get(path)
    if (spec.kind === "component") {
      if (existing?.kind === "component" && existing.target === spec.component) {
        return existing.Wrapper
      }
      const Wrapper = createBridgedEffectComponent(spec.component)
      componentCache.set(path, { kind: "component", target: spec.component, Wrapper })
      return Wrapper
    }
    if (existing?.kind === "render") {
      if (existing.latestFn !== spec.fn) {
        existing.latestFn = spec.fn
        existing.version++
        onDirtyBridge?.(existing)
      }
      return existing.Wrapper
    }
    const entry = createRenderBridgeEntry(spec.fn)
    componentCache.set(path, entry)
    return entry.Wrapper
  }

  const readBinding = getBinding ?? (() => binding)

  // Handlers are cached by name, or by path when nested in a prop, so React
  // sees the same callback on every render while each call runs the latest
  // handler.
  const handlerFor = (name: string) => {
    let wrapper = handlerCache?.get(name)
    if (wrapper === undefined) {
      wrapper = makeEventWrapper(name, readBinding)
      handlerCache?.set(name, wrapper)
    }
    return wrapper
  }

  for (const [name, value] of Object.entries(node.props)) {
    if (name.startsWith("$")) continue
    props[name] = resolveMarkers(value, name, renderDynamic, resolveComponent, handlerFor, propOverrides)
  }

  if (componentCache !== undefined) {
    for (const name of componentCache.keys()) {
      if (!seenComponentProps?.has(name)) {
        componentCache.delete(name)
      }
    }
  }

  for (const [path, value] of Object.entries(propOverrides ?? {})) {
    if (!path.includes(PROP_PATH_SEPARATOR)) props[path] = value
  }

  if (key !== undefined) {
    props.key = key
  }

  if (refCallback !== undefined && node.props.$hasRef === true) {
    props.ref = refCallback
  }

  for (const name of Object.keys(binding?.handlers ?? {})) {
    if (name.startsWith("$") || name.includes(PROP_PATH_SEPARATOR)) continue
    props[name] = handlerFor(name)
  }

  const type: ElementType = isReactComponent
    ? (node.props.$component as ElementType)
    : (node.tag as ElementType)
  // Omit the children argument when absent, preserving function-as-child or props.children.
  return children.length === 0
    ? createElement(type, props)
    : createElement(type, props, ...children)
}
