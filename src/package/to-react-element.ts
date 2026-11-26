import type { Renderer } from "@effect/ui"
import { createElement, type ElementType, type Key, type ReactNode } from "react"

// Shared by the host tree and pure view conversion.
export function toReactElement(
  node: {
    readonly tag: string
    readonly attrs: Readonly<Record<string, string>>
    readonly props: Readonly<Record<string, unknown>>
  },
  children: ReadonlyArray<ReactNode>,
  key: Key,
  binding?: Renderer.Events
): ReactNode {
  const { $component, $props, ...properties } = node.props
  const props: Record<string, unknown> = {
    ...node.attrs, ...properties,
    ...($props as Record<string, unknown> | undefined),
    key
  }
  if ("class" in props) {
    props.className = props.class
    delete props.class
  }
  if ("for" in props) {
    props.htmlFor = props.for
    delete props.for
  }
  // Component event names are callback prop names; dispatch all their arguments.
  // Callbacks needing return values should be passed directly through props.
  for (const name of Object.keys(binding?.handlers ?? {})) {
    if (node.tag === "$react") {
      props[name] = (...args: unknown[]) => {
        binding!.dispatch(name, binding!.handlers[name], args)
      }
      continue
    }
    if (name !== "click") throw new Error(`Unsupported HTML event: ${name}`)
    props.onClick = (event: React.MouseEvent) => {
      // Effect UI dispatches to the innermost handler, not every ancestor.
      event.stopPropagation()
      const options = binding!.options[name]
      if (options?.preventDefault === "always") event.preventDefault()
      binding!.dispatch(name, binding!.handlers[name], {}, (options) => {
        if (options.preventDefault) event.preventDefault()
      })
    }
  }
  const type = node.tag === "$react" ? $component as ElementType : node.tag
  // Omit the children argument when absent, preserving children passed in props.
  return children.length === 0
    ? createElement(type, props)
    : createElement(type, props, ...children)
}
