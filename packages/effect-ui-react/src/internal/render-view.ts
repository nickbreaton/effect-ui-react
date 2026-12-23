import type * as Renderer from "effect/ui/Renderer"
import * as View from "effect/ui/View"
import { createElement, Fragment, type Key, type ReactElement, type ReactNode } from "react"
import { isPlacementOutlet } from "./child-placement"
import { containsComponentMarker, DynamicNodeBridge, type HostBridge } from "./react-component-bridge"
import { toReactElement } from "./to-react-element"

/**
 * Runtime callbacks supplied by an owning `ReactHost` when rendering dynamic
 * `h.render((...args) => view)` or function-as-child callbacks.
 * @internal
 */
export interface RenderViewRuntime {
  readonly getBinding: () => Renderer.Events | undefined
  readonly dispatchMessage: (msg: unknown) => void
  /** Mounts the parts of the content that need the Effect UI runtime. */
  readonly bridge: HostBridge
  readonly onBeforeDispatch?: ((payload: unknown) => void) | undefined
}

const UNSUPPORTED_HANDLER_ERROR =
  "renderView cannot bind Effect UI event handlers or headless parts without an owning runtime"
const UNSUPPORTED_REF_OR_MOUNT_ERROR =
  "renderView does not support Effect UI refs or onMount work"
const DYNAMIC_REF_ERROR =
  "Effect UI refs are not supported inside dynamic render callbacks; attach the ref to the outer element, use static h.render(view), or use onMount."
const UNSUPPORTED_NODE_ERROR =
  "renderView supports only text and elements, not Effect UI child components or slot outlets"

/**
 * Convert Effect UI view content into a `ReactElement` for render props.
 * A single non-boundary element is returned directly (compatible with
 * `React.cloneElement` / Base UI's `render` prop); empty, text, or multi-node
 * content is wrapped in a `Fragment`.
 *
 * When `runtime` is supplied (from an owning `ReactHost`), `h.event(...)`
 * dispatches directly into the parent component while keeping the returned
 * element raw, and Effect child components / `onMount` / `h.component` nodes
 * are bridged per-node via `DynamicNodeBridge`.
 * @internal
 */
export function renderView<Msg>(
  content: View.Input<Msg, any>,
  runtime?: RenderViewRuntime
): ReactElement {
  function bridgeNode(
    node: View.Node<Msg, unknown>,
    key: Key | undefined,
    missingRuntimeMessage = UNSUPPORTED_NODE_ERROR
  ): ReactElement {
    if (runtime === undefined) throw new Error(missingRuntimeMessage)
    return createElement(DynamicNodeBridge, {
      key,
      bridge: runtime.bridge,
      node,
      dispatch: runtime.dispatchMessage
    })
  }

  function renderElement(
    node: Extract<View.Node<Msg, unknown>, { readonly _tag: "Element" }>,
    key: Key | undefined
  ): ReactElement {
    if ((node.owned?.length ?? 0) > 0) throw new Error(UNSUPPORTED_HANDLER_ERROR)
    if (node.refKey !== undefined) {
      throw new Error(runtime !== undefined ? DYNAMIC_REF_ERROR : UNSUPPORTED_REF_OR_MOUNT_ERROR)
    }
    if (node.mount !== undefined) return bridgeNode(node, key, UNSUPPORTED_REF_OR_MOUNT_ERROR)
    if (runtime !== undefined && Object.values(node.props).some(containsComponentMarker)) {
      return bridgeNode(node, key)
    }

    const hasUserHandlers = Object.keys(node.handlers).some((name) => !name.startsWith("$"))
    if (hasUserHandlers && runtime === undefined) throw new Error(UNSUPPORTED_HANDLER_ERROR)

    let propOverrides: Record<string, ReactNode> | undefined
    const normalChildren: Array<View.Node<Msg, unknown>> = []
    for (const child of node.children) {
      if (child._tag === "Element" && child.tag === "$prop") {
        const propName = child.props.$propName
        if (typeof propName === "string") {
          propOverrides ??= {}
          propOverrides[propName] = renderNodes(child.children)
        }
        continue
      }
      normalChildren.push(child)
    }

    if (node.tag === "$boundary") {
      return createElement(
        Fragment,
        key !== undefined ? { key } : null,
        // Placements belong to the outlet of the view that renders this content.
        ...normalChildren.filter((child) => !isPlacementOutlet(child)).map(render)
      )
    }

    const elementBinding: Renderer.Events | undefined =
      hasUserHandlers && runtime !== undefined
        ? {
            handlers: node.handlers,
            options: node.eventOptions,
            dispatch: (event, handler, payload, onMessage) => {
              const parentBinding = runtime.getBinding()
              if (parentBinding === undefined) return false
              return parentBinding.dispatch(
                event,
                handler,
                payload,
                onMessage !== undefined
                  ? () => onMessage(node.eventOptions[event] ?? {})
                  : undefined
              )
            }
          }
        : undefined

    return toReactElement(node, normalChildren.map(render), {
      key,
      binding: elementBinding,
      onBeforeDispatch: runtime?.onBeforeDispatch,
      propOverrides,
      renderDynamic: (nested) => renderView(nested, runtime)
    })
  }

  function render(node: View.Node<Msg, unknown>, index: number): ReactNode {
    switch (node._tag) {
      case "Text":
        return node.text
      case "Child":
        return bridgeNode(node, node.key !== "" ? node.key : index)
      case "Element":
        return renderElement(node, node.elementKey ?? index)
      default:
        throw new Error(UNSUPPORTED_NODE_ERROR)
    }
  }

  function renderNodes(nodes: ReadonlyArray<View.Node<Msg, unknown>>): ReactElement {
    if (nodes.length === 1) {
      const only = nodes[0]!
      if (only._tag === "Element" && only.tag !== "$boundary" && only.tag !== "$prop") {
        return renderElement(only, only.elementKey)
      }
      if (only._tag === "Child" && runtime !== undefined) {
        return bridgeNode(only, only.key !== "" ? only.key : undefined)
      }
    }
    return createElement(Fragment, null, ...nodes.map(render))
  }

  return renderNodes(View.children([content]))
}
