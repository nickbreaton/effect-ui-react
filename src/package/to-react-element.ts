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
  const props: Record<string, unknown> = {}

  for (const [attr, value] of Object.entries(node.attrs)) {
    const target = ATTR_RENAMES[attr] ?? attr
    props[target] = node.tag !== "$react" && BOOLEAN_ATTRS.has(attr) ? true : value
  }

  Object.assign(props, properties, $props as Record<string, unknown> | undefined)
  props.key = key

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

    switch (name) {
      case "click":
        props.onClick = (event: React.MouseEvent) => {
          // Effect UI dispatches to the innermost handler, not every ancestor.
          event.stopPropagation()
          dispatchHtmlEvent(binding!, name, event, {})
        }
        break
      case "input":
        props.onChange = (
          event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
        ) => {
          event.stopPropagation()
          const target = event.currentTarget
          dispatchHtmlEvent(binding!, name, event, {
            value: target.value,
            checked: "checked" in target ? Boolean(target.checked) : false,
            files: "files" in target && target.files ? Array.from(target.files) : []
          })
        }
        break
      case "submit":
        props.onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
          event.stopPropagation()
          const entries: Array<readonly [string, string]> = []
          const fields: Record<string, string> = {}
          for (const [field, value] of new FormData(event.currentTarget).entries()) {
            if (typeof value === "string") {
              entries.push([field, value])
              fields[field] = value
            }
          }
          dispatchHtmlEvent(binding!, name, event, { fields, entries })
        }
        break
      case "keydown":
        props.onKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
          event.stopPropagation()
          const target = event.currentTarget
          const hasSelection = "selectionStart" in target && "selectionEnd" in target
          dispatchHtmlEvent(binding!, name, event, {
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
        break
      default:
        throw new Error(`Unsupported HTML event: ${name}`)
    }
  }

  const type = node.tag === "$react" ? $component as ElementType : node.tag
  // Omit the children argument when absent, preserving children passed in props.
  return children.length === 0
    ? createElement(type, props)
    : createElement(type, props, ...children)
}
