import { Renderer } from "@effect/ui"
import { createElement, Fragment, useSyncExternalStore, type ElementType, type ReactNode } from "react"

// These are plain objects. Only React creates real DOM nodes.
export interface HostNode {
  id: number
  tag: string
  text?: string
  attrs: Record<string, string>
  props: Record<string, unknown>
  children: HostNode[]
  parent?: HostNode
  events?: Renderer.Events
}

export function createReactHost() {
  let nextId = 0
  const node = (tag: string): HostNode => ({
    id: nextId++, tag, attrs: {}, props: {}, children: []
  })
  const container = node("$root")
  const listeners = new Set<() => void>()
  let snapshot: ReactNode = null

  function remove(child: HostNode) {
    const parent = child.parent
    if (!parent) return
    parent.children.splice(parent.children.indexOf(child), 1)
    child.parent = undefined
  }

  function toReact(node: HostNode): ReactNode {
    if (node.tag === "$text") return node.text
    const { $component, $props, ...properties } = node.props
    const props: Record<string, unknown> = {
      ...node.attrs, ...properties,
      ...($props as Record<string, unknown> | undefined),
      key: node.id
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
    const binding = node.events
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
    return node.children.length === 0
      ? createElement(type, props)
      : createElement(type, props, ...node.children.map(toReact))
  }

  const host: Renderer.Host<HostNode> = {
    elements: ["html"],
    controlled: new Set(),
    // DOM refs and Effect UI onMount timing are outside this prototype.
    runsMounts: false,
    createElement: node,
    createText: (text) => ({ ...node("$text"), text }),
    setText: (node, text) => { node.text = text },
    setAttr: (node, name, value) => {
      if (value === undefined) delete node.attrs[name]
      else node.attrs[name] = value
    },
    setProp: (node, name, value) => { node.props[name] = value },
    insertBefore: (parent, child, ref) => {
      if (child === ref) return
      remove(child)
      const index = ref === undefined ? parent.children.length : parent.children.indexOf(ref)
      if (index < 0) throw new Error("Reference node is not a child of parent")
      parent.children.splice(index, 0, child)
      child.parent = parent
    },
    remove,
    parentOf: (node) => node.parent,
    nextOf: (node) => {
      const siblings = node.parent?.children
      return siblings?.[siblings.indexOf(node) + 1]
    },
    setEvents: (node, handlers, dispatch, options) => {
      node.events = { handlers, dispatch, options }
    },
    createContainer: () => node("$container"),
    commit: () => {
      // Publish immutable React elements, never the mutable working tree.
      snapshot = createElement(Fragment, null, ...container.children.map(toReact))
      for (const listener of listeners) listener()
    }
  }

  const store = {
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    getSnapshot: () => snapshot
  }

  function Root() {
    return useSyncExternalStore(store.subscribe, store.getSnapshot)
  }

  return { host, container, Root }
}
