import type { Renderer } from "@effect/ui"
import { Predicate } from "effect"
import { createElement, type ElementType, type Key, type ReactElement, type ReactNode } from "react"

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
  refCallback?: (instance: unknown) => void
): ReactElement {
  const isReactComponent = node.tag === "$react"
  const props: Record<string, unknown> = { ...node.attrs }

  for (const [name, value] of Object.entries(node.props)) {
    if (name.startsWith("$")) continue
    props[name] = value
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
