import { Renderer } from "@effect/ui"
import { BrowserHost, Html } from "@effect/ui/html"
import { type Context, Effect, Layer, Option, Predicate } from "effect"
import {
  createElement,
  Fragment,
  useEffect,
  useLayoutEffect,
  useSyncExternalStore,
  type ComponentType,
  type ReactNode
} from "react"
import { createRoot } from "react-dom/client"
import * as React from "./React"
import { type EventHandlerCache, toReactElement } from "./to-react-element"

const useIsomorphicLayoutEffect = typeof document !== "undefined" ? useLayoutEffect : useEffect

interface PendingSelection {
  readonly element: HTMLInputElement | HTMLTextAreaElement
  readonly value: string
  readonly start: number
  readonly end: number
  readonly direction: "forward" | "backward" | "none" | undefined
}

function isComposingEvent(value: unknown): boolean {
  if (!Predicate.isObject(value)) return false
  const rec = value as Record<string, unknown>
  if (rec.isComposing === true) return true
  if (
    Predicate.isObject(rec.nativeEvent) &&
    (rec.nativeEvent as Record<string, unknown>).isComposing === true
  ) {
    return true
  }
  if (Predicate.isObject(rec.event)) {
    return isComposingEvent(rec.event)
  }
  return false
}

function isComposingPayload(payload: unknown): boolean {
  if (Array.isArray(payload)) {
    for (const item of payload) {
      if (isComposingEvent(item)) return true
    }
    return false
  }
  return isComposingEvent(payload)
}

function offsetIn(current: string, next: string, offset: number): number {
  const max = Math.min(current.length, next.length)
  let prefix = 0
  while (prefix < max && current.charCodeAt(prefix) === next.charCodeAt(prefix)) prefix++
  if (offset <= prefix) return offset
  let suffix = 0
  while (
    suffix < max - prefix &&
    current.charCodeAt(current.length - 1 - suffix) === next.charCodeAt(next.length - 1 - suffix)
  ) {
    suffix++
  }
  const fromEnd = current.length - offset
  return fromEnd <= suffix ? next.length - fromEnd : Math.min(offset, next.length - suffix)
}

interface BoundaryStore {
  readonly subscribe: (listener: () => void) => () => void
  readonly getSnapshot: () => ReactNode
}

interface BoundaryState {
  readonly listeners: Set<() => void>
  readonly store: BoundaryStore
  dirty: boolean
  snapshot: ReactNode
}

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
  /** Mounted DOM/component instance captured by React's ref callback, when attached. */
  domNode?: unknown
  /** @internal */
  dirty: boolean
  /** @internal */
  cached?: ReactNode
  /** @internal */
  handlerCache?: EventHandlerCache
  /** @internal */
  boundary?: BoundaryState
  /** @internal */
  refCallback?: (instance: unknown) => void
  /** @internal */
  pendingRefActions?: Array<(instance: unknown) => void>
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
  let pendingSelection: PendingSelection | undefined
  const hostNodes = new WeakSet<HostNode>()
  const dirtyBoundaries = new Set<HostNode>()
  const boundaryComponents = new Map<string, ComponentType<{ readonly store: BoundaryStore }>>()

  function getRefCallback(target: HostNode): (instance: unknown) => void {
    if (target.refCallback === undefined) {
      target.refCallback = (instance: unknown) => {
        if (instance == null) {
          target.domNode = undefined
          return
        }
        target.domNode = instance
        const actions = target.pendingRefActions
        if (actions !== undefined && actions.length > 0) {
          target.pendingRefActions = undefined
          for (const action of actions) {
            action(instance)
          }
        }
      }
    }
    return target.refCallback
  }

  function resolveDomElement(element: Element): Element | undefined {
    if (hostNodes.has(element as unknown as HostNode)) {
      const dom = (element as unknown as HostNode).domNode
      return dom instanceof Element ? dom : undefined
    }
    return element instanceof Element ? element : undefined
  }

  function runOnElement(element: Element, fn: (dom: Element) => void) {
    if (hostNodes.has(element as unknown as HostNode)) {
      const hostNode = element as unknown as HostNode
      if (hostNode.domNode instanceof Element) {
        fn(hostNode.domNode)
        return
      }
      if (hostNode.pendingRefActions === undefined) {
        hostNode.pendingRefActions = []
      }
      hostNode.pendingRefActions.push((instance) => {
        if (instance instanceof Element) fn(instance)
      })
      return
    }
    if (element instanceof Element) fn(element)
  }

  function captureActiveSelection(payload: unknown) {
    if (typeof document === "undefined" || isComposingPayload(payload)) return
    const active = document.activeElement
    if (!(active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement)) return
    try {
      const start = active.selectionStart
      const end = active.selectionEnd
      if (start === null || end === null) return
      pendingSelection = {
        element: active,
        value: active.value,
        start,
        end,
        direction: active.selectionDirection ?? undefined
      }
    } catch {
      // Input types without text selection (e.g. checkbox, file, number).
    }
  }

  function restorePendingSelection() {
    const pending = pendingSelection
    if (pending === undefined) return
    pendingSelection = undefined
    if (
      typeof document === "undefined" ||
      document.activeElement !== pending.element
    ) {
      return
    }
    const shown = pending.element.value
    if (shown !== pending.value && pending.start === pending.end && pending.end === pending.value.length) {
      return
    }
    const start = shown === pending.value ? pending.start : offsetIn(pending.value, shown, pending.start)
    const end = pending.end === pending.start
      ? start
      : shown === pending.value
        ? pending.end
        : offsetIn(pending.value, shown, pending.end)
    try {
      if (
        pending.element.selectionStart !== start ||
        pending.element.selectionEnd !== end
      ) {
        pending.element.setSelectionRange(start, end, pending.direction)
      }
    } catch {
      // Ignore inputs that no longer support selection ranges.
    }
  }

  function useBoundarySnapshot(store: BoundaryStore): ReactNode {
    const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
    // Explicitly approved exception to the AGENTS.md rule against useLayoutEffect /
    // useEffect in the React host: Effect UI flushes asynchronously on a microtask,
    // so React's synchronous restoreControlledState snaps controlled input values
    // back before commit and jumps the caret to the end. Restoring selection here
    // post-commit fixes controlled text inputs across all React components.
    // Any additional violations of the AGENTS.md rule must be confirmed before doing.
    useIsomorphicLayoutEffect(() => {
      restorePendingSelection()
    }, [snapshot])
    return snapshot
  }

  function getBoundaryComponent(name: string): ComponentType<{ readonly store: BoundaryStore }> {
    let Boundary = boundaryComponents.get(name)
    if (Boundary === undefined) {
      const Component = ({ store }: { readonly store: BoundaryStore }) =>
        useBoundarySnapshot(store)
      Object.defineProperty(Component, "name", { value: name })
      Component.displayName = name
      Boundary = Component
      boundaryComponents.set(name, Boundary)
    }
    return Boundary
  }

  function rebuildBoundary(target: HostNode) {
    const boundary = target.boundary
    if (boundary === undefined || !boundary.dirty) return
    boundary.dirty = false
    boundary.snapshot = createElement(Fragment, null, ...target.children.map(toReact))
  }

  function createBoundary(target: HostNode): BoundaryState {
    const listeners = new Set<() => void>()
    const boundary: BoundaryState = {
      listeners,
      dirty: true,
      snapshot: null,
      store: {
        subscribe: (listener) => {
          listeners.add(listener)
          return () => {
            listeners.delete(listener)
          }
        },
        getSnapshot: () => {
          if (boundary.dirty) rebuildBoundary(target)
          return boundary.snapshot
        }
      }
    }
    dirtyBoundaries.add(target)
    return boundary
  }

  const node = (tag: string): HostNode => {
    const created: HostNode = {
      id: nextId++,
      tag,
      attrs: {},
      props: {},
      children: [],
      dirty: true
    }
    hostNodes.add(created)
    if (tag === "$root" || tag === "$boundary") {
      created.boundary = createBoundary(created)
    }
    return created
  }

  const container = node("$root")

  function isConnected(target: HostNode): boolean {
    let current: HostNode | undefined = target
    while (current !== undefined) {
      if (current === container) return true
      current = current.parent
    }
    return false
  }

  function markDirty(target: HostNode | undefined) {
    let current = target
    while (current !== undefined) {
      if (current.boundary !== undefined) {
        if (!current.boundary.dirty) {
          current.boundary.dirty = true
          dirtyBoundaries.add(current)
        }
        return
      }
      if (current.dirty) return
      current.dirty = true
      current = current.parent
    }
  }

  function detach(child: HostNode) {
    const parent = child.parent
    if (!parent) return
    parent.children.splice(parent.children.indexOf(child), 1)
    child.parent = undefined
    markDirty(parent)
  }

  function remove(child: HostNode) {
    child.pendingRefActions = undefined
    detach(child)
  }

  function toReact(target: HostNode): ReactNode {
    if (!target.dirty) return target.cached
    let next: ReactNode
    if (target.tag === "$text") {
      next = target.text
    } else if (target.boundary !== undefined) {
      const name = typeof target.props.$name === "string" ? target.props.$name : "EffectComponent"
      next = createElement(getBoundaryComponent(name), {
        key: target.id,
        store: target.boundary.store
      })
    } else {
      const hasHandlers = target.events !== undefined && Object.keys(target.events.handlers).length > 0
      if (hasHandlers && target.handlerCache === undefined) {
        target.handlerCache = new Map()
      }
      const attachRef = target.tag !== "$react" || target.props.$hasRef === true
      next = toReactElement(
        target,
        target.children.map(toReact),
        target.id,
        target.events,
        () => target.events,
        target.handlerCache,
        attachRef ? getRefCallback(target) : undefined
      )
    }
    target.cached = next
    target.dirty = false
    return next
  }

  const host: Renderer.Host<HostNode> = {
    elements: ["react"],
    controlled: new Set(["value", "checked", "selected"]),
    // Effect UI onMount timing is outside this prototype.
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
      if (target.boundary !== undefined) {
        target.dirty = true
        markDirty(target.parent)
        return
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
      detach(child)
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
      target.events = {
        handlers,
        dispatch: (event, handler, payload, onMessage) => {
          captureActiveSelection(payload)
          return dispatch(event, handler, payload, onMessage)
        },
        options
      }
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
      if (dirtyBoundaries.size === 0) return
      const batch = Array.from(dirtyBoundaries)
      dirtyBoundaries.clear()
      const toNotify: Array<BoundaryState> = []
      // Pass 1: publish immutable snapshots for every connected dirty boundary.
      for (const boundaryNode of batch) {
        if (!isConnected(boundaryNode)) continue
        rebuildBoundary(boundaryNode)
        const boundary = boundaryNode.boundary
        if (boundary !== undefined && boundary.listeners.size > 0) {
          toNotify.push(boundary)
        }
      }
      // Pass 2: notify mounted React boundaries once all snapshots are ready.
      for (const boundary of toNotify) {
        for (const listener of boundary.listeners) listener()
      }
    }
  }

  const emptyRect: Html.Rect = {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    top: 0,
    right: 0,
    bottom: 0,
    left: 0
  }

  const htmlHost: Context.Service.Shape<typeof Html.Host> = {
    focus: (element, options) => {
      pendingSelection = undefined
      runOnElement(element, (dom) => BrowserHost.htmlHost.focus(dom, options))
    },
    blur: (element) => {
      pendingSelection = undefined
      runOnElement(element, (dom) => BrowserHost.htmlHost.blur(dom))
    },
    scrollIntoView: (element, options) =>
      runOnElement(element, (dom) => BrowserHost.htmlHost.scrollIntoView(dom, options)),
    measure: (element) => {
      const dom = resolveDomElement(element)
      return dom !== undefined ? BrowserHost.htmlHost.measure(dom) : emptyRect
    },
    select: (element, options) => {
      pendingSelection = undefined
      runOnElement(element, (dom) => BrowserHost.htmlHost.select(dom, options))
    },
    requestSubmit: (element) => {
      const dom = resolveDomElement(element)
      return dom !== undefined ? BrowserHost.htmlHost.requestSubmit(dom) : false
    },
    showPicker: (element) => {
      const dom = resolveDomElement(element)
      return dom !== undefined ? BrowserHost.htmlHost.showPicker(dom) : false
    }
  }

  const reactHost: React.HostService = {
    afterCommit: Effect.void,
    resolve: <Node>(node: Node) => {
      if (hostNodes.has(node as unknown as HostNode)) {
        const instance = (node as unknown as HostNode).domNode
        return instance !== undefined ? Option.some(instance as Node) : Option.none()
      }
      return Option.some(node)
    }
  }

  const layer = Layer.mergeAll(
    Renderer.layer(host),
    Layer.succeed(React.Host, reactHost),
    Layer.succeed(Html.Host, htmlHost)
  )

  const rootStore = container.boundary!.store

  function Root() {
    return useBoundarySnapshot(rootStore)
  }

  /** Mount the React subscription root and return its cleanup function. */
  function renderInto(element: Element | DocumentFragment): () => void {
    const root = createRoot(element)
    root.render(createElement(Root))
    return () => root.unmount()
  }

  return { host, htmlHost, layer, container, Root, renderInto }
}
