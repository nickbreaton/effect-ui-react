import type { Renderer, View } from "effect/ui"
import { Predicate } from "effect"
import {
  createElement,
  isValidElement,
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
  isNestedPropsContainer,
  isRenderMarker,
  RENDER_FN_TARGET,
  RenderSymbol,
  type ComponentBridgeCache,
  type ComponentBridgeCacheEntry
} from "./react-component-bridge"

export type EventHandlerCache = Map<string, (...args: ReadonlyArray<any>) => void>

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
  marker: ReturnType<typeof Object> & { readonly [RenderSymbol]: any },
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

function resolveNestedRenderMarkers(
  value: unknown,
  renderDynamic: ((view: View.Input<any, any>) => ReactElement) | undefined
): unknown {
  if (!isNestedPropsContainer(value)) return value
  // Copy only the containers on the path to a marker; untouched data keeps
  // its identity.
  let resolved: Record<string, unknown> | Array<unknown> | undefined
  for (const [key, entry] of Object.entries(value)) {
    const next = isRenderMarker(entry)
      ? resolveRenderMarker(entry, renderDynamic)
      : resolveNestedRenderMarkers(entry, renderDynamic)
    if (next === entry) continue
    resolved ??= Array.isArray(value) ? [...value] : { ...(value as Record<string, unknown>) }
    ;(resolved as Record<string, unknown>)[key] = next
  }
  return resolved ?? value
}

// Shared by the host tree and pure view conversion.
export function toReactElement(
  node: {
    readonly tag: string
    readonly attrs: Readonly<Record<string, string>>
    readonly props: Readonly<Record<string, unknown>>
  },
  children: ReadonlyArray<ReactNode>,
  key: Key | undefined,
  binding?: Renderer.Events,
  getBinding?: () => Renderer.Events | undefined,
  handlerCache?: EventHandlerCache,
  refCallback?: (instance: unknown) => void,
  componentCache?: ComponentBridgeCache,
  onDirtyBridge?: (entry: ComponentBridgeCacheEntry) => void,
  propOverrides?: Readonly<Record<string, ReactNode>>,
  renderDynamic?: (view: View.Input<any, any>) => ReactElement
): ReactElement {
  const isReactComponent = node.tag === "$react"
  const props: Record<string, unknown> = { ...node.attrs }
  let seenComponentProps: Set<string> | undefined

  for (const [name, value] of Object.entries(node.props)) {
    if (name.startsWith("$")) continue
    if (isRenderMarker(value)) {
      props[name] = resolveRenderMarker(value, renderDynamic)
      continue
    }
    if (isComponentMarker(value)) {
      if (componentCache === undefined) {
        throw new Error(
          "renderView cannot mount Effect UI h.component(...) props without an owning ReactHost"
        )
      }
      seenComponentProps ??= new Set()
      seenComponentProps.add(name)
      const spec = value[ComponentSymbol]
      const existing = componentCache.get(name)
      if (spec.kind === "component") {
        if (existing !== undefined && existing.target === spec.component) {
          props[name] = existing.Wrapper
        } else {
          const Wrapper = createBridgedEffectComponent(spec.component)
          componentCache.set(name, { target: spec.component, Wrapper, version: 0 })
          props[name] = Wrapper
        }
      } else {
        if (existing !== undefined && existing.target === RENDER_FN_TARGET) {
          if (existing.latestFn !== spec.fn) {
            existing.latestFn = spec.fn
            existing.version++
            onDirtyBridge?.(existing)
          }
          props[name] = existing.Wrapper
        } else {
          const entry = createRenderBridgeEntry(spec.fn)
          componentCache.set(name, entry)
          props[name] = entry.Wrapper
        }
      }
      continue
    }
    props[name] = resolveNestedRenderMarkers(value, renderDynamic)
  }

  if (componentCache !== undefined && componentCache.size > 0) {
    for (const name of componentCache.keys()) {
      if (seenComponentProps === undefined || !seenComponentProps.has(name)) {
        componentCache.delete(name)
      }
    }
  }

  if (propOverrides !== undefined) {
    for (const [name, value] of Object.entries(propOverrides)) {
      props[name] = value
    }
  }

  if (key !== undefined) {
    props.key = key
  }

  if (refCallback !== undefined && node.props.$hasRef === true) {
    props.ref = refCallback
  }

  const readBinding = getBinding ?? (() => binding)
  const handlerNames = Object.keys(binding?.handlers ?? {})

  for (const name of handlerNames) {
    if (name.startsWith("$")) continue
    let wrapper = handlerCache?.get(name)
    if (wrapper === undefined) {
      wrapper = makeEventWrapper(name, readBinding)
      handlerCache?.set(name, wrapper)
    }
    props[name] = wrapper
  }

  const type: ElementType = isReactComponent
    ? (node.props.$component as ElementType)
    : (node.tag as ElementType)
  // Omit the children argument when absent, preserving function-as-child or props.children.
  return children.length === 0
    ? createElement(type, props)
    : createElement(type, props, ...children)
}
