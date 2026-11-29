import type { Renderer } from "@effect/ui"
import { createElement, type ElementType, type Key, type ReactNode } from "react"

const BOOLEAN_ATTRS = new Set([
  "autofocus",
  "checked",
  "disabled",
  "hidden",
  "multiple",
  "open",
  "readonly",
  "required",
  "selected"
])

const ATTR_RENAMES: Readonly<Record<string, string>> = {
  autocomplete: "autoComplete",
  autofocus: "autoFocus",
  class: "className",
  for: "htmlFor",
  readonly: "readOnly",
  tabindex: "tabIndex"
}

export type EventHandlerCache = Map<string, (...args: ReadonlyArray<any>) => void>

function dispatchHtmlEvent(
  binding: Renderer.Events,
  name: string,
  event: { preventDefault(): void },
  payload: unknown
) {
  const options = binding.options[name]
  if (options?.preventDefault === "always") event.preventDefault()
  binding.dispatch(name, binding.handlers[name], payload, (resultOptions) => {
    if (resultOptions.preventDefault) event.preventDefault()
  })
}

function makeEventWrapper(
  isReactNode: boolean,
  name: string,
  getBinding: () => Renderer.Events | undefined
): (...args: ReadonlyArray<any>) => void {
  if (isReactNode) {
    return (...args: ReadonlyArray<unknown>) => {
      const binding = getBinding()
      if (binding !== undefined && name in binding.handlers) {
        binding.dispatch(name, binding.handlers[name], args)
      }
    }
  }

  switch (name) {
    case "click":
      return (event: React.MouseEvent) => {
        const binding = getBinding()
        if (binding === undefined || !(name in binding.handlers)) return
        // Effect UI dispatches to the innermost handler, not every ancestor.
        event.stopPropagation()
        dispatchHtmlEvent(binding, name, event, {})
      }
    case "input":
      return (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        const binding = getBinding()
        if (binding === undefined || !(name in binding.handlers)) return
        event.stopPropagation()
        const target = event.currentTarget
        dispatchHtmlEvent(binding, name, event, {
          value: target.value,
          checked: "checked" in target ? Boolean(target.checked) : false,
          files: "files" in target && target.files ? Array.from(target.files) : []
        })
      }
    case "submit":
      return (event: React.FormEvent<HTMLFormElement>) => {
        const binding = getBinding()
        if (binding === undefined || !(name in binding.handlers)) return
        event.stopPropagation()
        const entries: Array<readonly [string, string]> = []
        const fields: Record<string, string> = {}
        for (const [field, value] of new FormData(event.currentTarget).entries()) {
          if (typeof value === "string") {
            entries.push([field, value])
            fields[field] = value
          }
        }
        dispatchHtmlEvent(binding, name, event, { fields, entries })
      }
    case "keydown":
      return (event: React.KeyboardEvent<HTMLElement>) => {
        const binding = getBinding()
        if (binding === undefined || !(name in binding.handlers)) return
        event.stopPropagation()
        const target = event.currentTarget
        const hasSelection = "selectionStart" in target && "selectionEnd" in target
        dispatchHtmlEvent(binding, name, event, {
          key: event.key,
          shift: event.shiftKey,
          ctrl: event.ctrlKey,
          alt: event.altKey,
          meta: event.metaKey,
          composing: event.nativeEvent.isComposing,
          repeat: event.repeat,
          editable: target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target.isContentEditable,
          start: hasSelection ? (target as HTMLInputElement).selectionStart : null,
          end: hasSelection ? (target as HTMLInputElement).selectionEnd : null
        })
      }
    default:
      throw new Error(`Unsupported HTML event: ${name}`)
  }
}

function htmlEventPropName(name: string): string {
  switch (name) {
    case "click":
      return "onClick"
    case "input":
      return "onChange"
    case "submit":
      return "onSubmit"
    case "keydown":
      return "onKeyDown"
    default:
      throw new Error(`Unsupported HTML event: ${name}`)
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
  key: Key,
  binding?: Renderer.Events,
  getBinding?: () => Renderer.Events | undefined,
  handlerCache?: EventHandlerCache,
  refCallback?: (instance: unknown) => void
): ReactNode {
  const isReactNode = node.tag === "$react"
  const { $component, $props, $hasRef, ...properties } = node.props
  const props: Record<string, unknown> = {}

  for (const [attr, value] of Object.entries(node.attrs)) {
    const target = ATTR_RENAMES[attr] ?? attr
    props[target] = !isReactNode && BOOLEAN_ATTRS.has(attr) ? true : value
  }

  Object.assign(props, properties, $props as Record<string, unknown> | undefined)
  props.key = key
  if (refCallback !== undefined && (!isReactNode || $hasRef === true)) {
    props.ref = refCallback
  }

  if ("class" in props) {
    props.className = props.class
    delete props.class
  }
  if ("for" in props) {
    props.htmlFor = props.for
    delete props.for
  }

  const readBinding = getBinding ?? (() => binding)
  const handlerNames = Object.keys(binding?.handlers ?? {})

  for (const name of handlerNames) {
    const propName = isReactNode ? name : htmlEventPropName(name)
    let wrapper = handlerCache?.get(name)
    if (wrapper === undefined) {
      wrapper = makeEventWrapper(isReactNode, name, readBinding)
      handlerCache?.set(name, wrapper)
    }
    props[propName] = wrapper
  }

  const type = isReactNode ? $component as ElementType : node.tag
  // Omit the children argument when absent, preserving children passed in props.
  return children.length === 0
    ? createElement(type, props)
    : createElement(type, props, ...children)
}
