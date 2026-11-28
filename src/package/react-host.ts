import { Renderer } from "@effect/ui"
import { Predicate } from "effect"
import { createElement, Fragment, useSyncExternalStore, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import { type EventHandlerCache, toReactElement } from "./to-react-element"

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
  /** @internal */
  dirty: boolean
  /** @internal */
  cached?: ReactNode
  /** @internal */
  handlerCache?: EventHandlerCache
}

function shallowEqualRecords(a: unknown, b: unknown): boolean {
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

function sameKeys(
  a: Readonly<Record<string, unknown>> | undefined,
  b: Readonly<Record<string, unknown>> | undefined
): boolean {
  const aKeys = a === undefined ? [] : Object.keys(a)
  const bKeys = b === undefined ? [] : Object.keys(b)
  if (aKeys.length !== bKeys.length) return false
  for (const key of aKeys) {
    if (b === undefined || !(key in b)) return false
  }
  return true
}

export function createReactHost() {
  let nextId = 0
  const node = (tag: string): HostNode => ({
    id: nextId++,
    tag,
    attrs: {},
    props: {},
    children: [],
    dirty: true
  })
  const container = node("$root")
  const listeners = new Set<() => void>()
  let snapshot: ReactNode = null

  function markDirty(target: HostNode | undefined) {
    let current = target
    while (current !== undefined && !current.dirty) {
      current.dirty = true
      current = current.parent
    }
  }

  function remove(child: HostNode) {
    const parent = child.parent
    if (!parent) return
    parent.children.splice(parent.children.indexOf(child), 1)
    child.parent = undefined
    markDirty(parent)
  }

  function toReact(target: HostNode): ReactNode {
    if (!target.dirty) return target.cached
    let next: ReactNode
    if (target.tag === "$text") {
      next = target.text
    } else {
      const hasHandlers = target.events !== undefined && Object.keys(target.events.handlers).length > 0
      if (hasHandlers && target.handlerCache === undefined) {
        target.handlerCache = new Map()
      }
      next = toReactElement(
        target,
        target.children.map(toReact),
        target.id,
        target.events,
        () => target.events,
        target.handlerCache
      )
    }
    target.cached = next
    target.dirty = false
    return next
  }

  const host: Renderer.Host<HostNode> = {
    elements: ["html"],
    controlled: new Set(["value", "checked", "selected"]),
    // DOM refs and Effect UI onMount timing are outside this prototype.
    runsMounts: false,
    createElement: node,
    createText: (text) => ({ ...node("$text"), text }),
    setText: (target, text) => {
      if (target.text === text) return
      target.text = text
      markDirty(target)
    },
    setAttr: (target, name, value) => {
      if (value === undefined) {
        if (!(name in target.attrs)) return
        delete target.attrs[name]
      } else {
        if (target.attrs[name] === value) return
        target.attrs[name] = value
      }
      markDirty(target)
    },
    setProp: (target, name, value) => {
      if (name === "$props") {
        if (shallowEqualRecords(target.props.$props, value)) return
        target.props.$props = value
        markDirty(target)
        return
      }
      if (value === undefined) {
        if (!(name in target.props)) return
        delete target.props[name]
      } else {
        if (Object.is(target.props[name], value)) return
        target.props[name] = value
      }
      markDirty(target)
    },
    insertBefore: (parent, child, ref) => {
      if (child === ref) return
      const currentIndex = child.parent === parent ? parent.children.indexOf(child) : -1
      const targetIndex = ref === undefined ? parent.children.length : parent.children.indexOf(ref)
      if (targetIndex < 0) throw new Error("Reference node is not a child of parent")
      if (currentIndex >= 0 && (currentIndex === targetIndex - 1 || (ref === undefined && currentIndex === parent.children.length - 1))) {
        return
      }
      remove(child)
      const insertIndex = ref === undefined ? parent.children.length : parent.children.indexOf(ref)
      if (insertIndex < 0) throw new Error("Reference node is not a child of parent")
      parent.children.splice(insertIndex, 0, child)
      child.parent = parent
      markDirty(parent)
    },
    remove,
    parentOf: (target) => target.parent,
    nextOf: (target) => {
      const siblings = target.parent?.children
      return siblings?.[siblings.indexOf(target) + 1]
    },
    setEvents: (target, handlers, dispatch, options) => {
      const prevHandlers = target.events?.handlers
      target.events = { handlers, dispatch, options }
      if (target.handlerCache !== undefined) {
        for (const name of target.handlerCache.keys()) {
          if (!(name in handlers)) target.handlerCache.delete(name)
        }
      }
      // Stable wrappers read `target.events` dynamically, so only a changed set
      // of event names requires rebuilding the cached React element.
      if (!sameKeys(prevHandlers, handlers)) {
        markDirty(target)
      }
    },
    createContainer: () => node("$container"),
    commit: () => {
      if (!container.dirty) return
      container.dirty = false
      // Publish immutable React elements, reusing cached references for clean subtrees.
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
