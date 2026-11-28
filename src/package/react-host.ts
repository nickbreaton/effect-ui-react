import { Renderer } from "@effect/ui"
import { toReactElement } from "./to-react-element"
import { createElement, Fragment, useSyncExternalStore, type ReactNode } from "react"
import { createRoot } from "react-dom/client"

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
    return toReactElement(node, node.children.map(toReact), node.id, node.events)
  }

  const host: Renderer.Host<HostNode> = {
    elements: ["html"],
    controlled: new Set(["value", "checked", "selected"]),
    // DOM refs and Effect UI onMount timing are outside this prototype.
    runsMounts: false,
    createElement: node,
    createText: (text) => ({ ...node("$text"), text }),
    setText: (node, text) => { node.text = text },
    setAttr: (node, name, value) => {
      if (value === undefined) delete node.attrs[name]
      else node.attrs[name] = value
    },
    setProp: (node, name, value) => {
      if (value === undefined) delete node.props[name]
      else node.props[name] = value
    },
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

  /** Mount the React subscription root and return its cleanup function. */
  function renderInto(element: Element | DocumentFragment): () => void {
    const root = createRoot(element)
    root.render(createElement(Root))
    return () => root.unmount()
  }

  return { host, container, Root, renderInto }
}
