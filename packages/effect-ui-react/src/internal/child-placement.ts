import { Component, View } from "effect/ui"
import { Schema } from "effect"
import { createElement, useContext, useMemo, type ReactNode } from "react"
import { wrapHelper } from "./wrap-helper"
import { reactEl, eventHandler, renderProp, componentProp } from "./react-element"
import {
  ReactHostContext,
  type BoundaryStore,
  type EffectComponentAny,
  type HostBridgeContext,
  type SubtreeHandle
} from "./react-component-bridge"

export interface PlacementHandle extends SubtreeHandle {
  readonly attach: (store: BoundaryStore | undefined) => void
}

interface Entry {
  readonly id: number
  readonly component: EffectComponentAny
  readonly props: unknown
  readonly handle: PlacementHandle
}

type Request = { readonly id: number; readonly entry?: Entry }

function PlacementProvider(props: {
  readonly onRegister: (request: Request) => void
  readonly children?: ReactNode
}) {
  const parent = useContext(ReactHostContext)
  const bridge = useMemo((): HostBridgeContext | undefined => {
    if (parent === undefined) return undefined
    let nextId = 0
    const mount = (component: EffectComponentAny, initialProps: unknown): PlacementHandle => {
      const id = nextId++
      let store: BoundaryStore | undefined
      let unsubscribe: (() => void) | undefined
      let closed = false
      const listeners = new Set<() => void>()
      const publish = () => {
        for (const listener of listeners) listener()
      }
      const handle: PlacementHandle = {
        attach: (next) => {
          unsubscribe?.()
          store = next
          unsubscribe = store?.subscribe(publish)
        },
        boundary: {
          subscribe: (listener) => {
            listeners.add(listener)
            return () => { listeners.delete(listener) }
          },
          getSnapshot: () => store?.getSnapshot() ?? null
        },
        setProps: (next) => {
          if (!closed) props.onRegister({ id, entry: { id, component, props: next, handle } })
        },
        close: () => {
          if (closed) return
          closed = true
          unsubscribe?.()
          store = undefined
          props.onRegister({ id })
        }
      }
      handle.setProps(initialProps)
      return handle
    }
    return {
      mountComponent: mount,
      mountRender: (render, reactProps) => mount(RenderPlacement as unknown as EffectComponentAny, { render, reactProps }),
      mountDynamicNode: (node, dispatch) => mount(NodePlacement as EffectComponentAny, { node, dispatch }),
      // Preserve the server snapshot path: server rendering never subscribes to
      // placements, and its temporary roots must close before returning markup.
      renderServerComponent: parent.renderServerComponent,
      renderServerRender: parent.renderServerRender,
      renderServerDynamicNode: parent.renderServerDynamicNode
    }
  }, [parent, props.onRegister])
  return createElement(ReactHostContext.Provider, { value: bridge }, props.children)
}

const RenderPlacement = Component.define({
  name: "ReactRenderPlacement",
  props: Schema.Struct({ render: Schema.Any, reactProps: Schema.Any }),
  model: Schema.Null,
  message: Schema.Any
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const helper = wrapHelper(Object.assign(Object.create(h), {
      el: reactEl,
      event: eventHandler,
      render: renderProp,
      component: componentProp
    }))
    return placeChildren(h.props.render(helper, h.props.reactProps))
  }
})

const NodePlacement = Component.define({
  name: "ReactNodePlacement",
  props: Schema.Struct({ node: Schema.Any, dispatch: Schema.Any }),
  model: Schema.Null,
  message: Schema.Any
}).make({
  init: () => null,
  update: ($, message) => {
    $.props.dispatch(message)
    return $.model
  },
  view: (h) => placeChildren(h.props.node)
})

const Registry = Component.define({
  name: "ReactChildPlacements",
  model: Schema.Array(Schema.Any),
  message: Schema.Any,
  slots: ["content"]
}).make({
  init: () => [],
  update: ($, request: Request) => {
    const entries = $.model as Array<Entry>
    if (request.entry === undefined) return entries.filter((entry) => entry.id !== request.id)
    const index = entries.findIndex((entry) => entry.id === request.id)
    if (index === -1) return [...entries, request.entry]
    return entries.map((entry, at) => at === index ? request.entry : entry)
  },
  view: (h, entries) => new View.ContainerBuilder<any, any, Record<string, unknown>>("$react")
    .prop("$component", PlacementProvider)
    .on("onRegister", ([request]: ReadonlyArray<Request>) => request)
    .children(
      h.slots.content,
      ...entries.map((entry: Entry) => new View.ContainerBuilder<any, any, Record<string, unknown>>("$placement")
        .key(String(entry.id))
        .prop("$placementHandle", entry.handle)
        .children((entry.component as any)(h, { key: String(entry.id), props: entry.props })))
    )
})

/**
 * Keep React-created children in their originating Effect tree. Slots retain
 * the original markup's event owner; registered children inherit the registry's
 * environment. Headless views and slots need their own registration boundary.
 */
export function placeChildren(content: View.Input<any, any>): View.Content<any, any> {
  const visit = (node: View.Node<any, any>): View.Node<any, any> => {
    if (node._tag === "Child") return {
      ...node,
      view: node.view === undefined ? undefined : (parts: unknown) => placeChildren(node.view!(parts)),
      slots: node.slots === undefined ? undefined : Object.fromEntries(
        Object.entries(node.slots).map(([key, value]) => [key, placeChildren(value)])
      )
    }
    if (node._tag !== "Element") return node
    return { ...node, children: node.children.map(visit) }
  }
  const nodes = View.children([content]).map(visit)
  return {
    _tag: "Child",
    component: Registry,
    key: "",
    props: {},
    onEmit: () => undefined,
    fallback: undefined,
    onFailure: undefined,
    view: undefined,
    slots: { content: nodes }
  }
}

export function isPlacementRegistry(node: View.Child<any, any>): boolean {
  return node.component === Registry
}
