import { type Renderer, View } from "effect/ui"
import { createElement, Fragment, type Key, type ReactElement, type ReactNode } from "react"
import { isPlacementRegistry } from "./child-placement"
import { DynamicNodeBridge, isComponentMarker } from "./react-component-bridge"
import { toReactElement } from "./to-react-element"

/**
 * Runtime callbacks supplied by an owning `ReactHost` when rendering dynamic
 * `h.render((...args) => view)` or function-as-child callbacks.
 * @internal
 */
export interface RenderViewRuntime {
  readonly getBinding: () => Renderer.Events | undefined
  readonly dispatchMessage: (msg: unknown) => void
}

function hasComponentProps(props: Readonly<Record<string, unknown>>): boolean {
  for (const value of Object.values(props)) {
    if (isComponentMarker(value)) return true
  }
  return false
}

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
  function renderElement(
    node: Extract<View.Node<Msg, unknown>, { readonly _tag: "Element" }>,
    key: Key | undefined
  ): ReactElement {
    if ((node.owned?.length ?? 0) > 0) {
      throw new Error(
        "renderView cannot bind Effect UI event handlers or headless parts without an owning runtime"
      )
    }
    if (node.refKey !== undefined) {
      if (runtime !== undefined) {
        throw new Error(
          "Effect UI refs are not supported inside dynamic render callbacks; attach the ref to the outer element, use static h.render(view), or use onMount."
        )
      }
      throw new Error("renderView does not support Effect UI refs or onMount work")
    }
    if (node.mount !== undefined) {
      if (runtime === undefined) {
        throw new Error("renderView does not support Effect UI refs or onMount work")
      }
      return createElement(
        DynamicNodeBridge,
        key !== undefined
          ? { key, node, dispatch: runtime.dispatchMessage }
          : { node, dispatch: runtime.dispatchMessage }
      )
    }
    if (runtime !== undefined && hasComponentProps(node.props)) {
      return createElement(
        DynamicNodeBridge,
        key !== undefined
          ? { key, node, dispatch: runtime.dispatchMessage }
          : { node, dispatch: runtime.dispatchMessage }
      )
    }

    const userHandlerNames = Object.keys(node.handlers).filter((name) => !name.startsWith("$"))
    if (userHandlerNames.length > 0 && runtime === undefined) {
      throw new Error(
        "renderView cannot bind Effect UI event handlers or headless parts without an owning runtime"
      )
    }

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
        ...normalChildren.map(render)
      )
    }

    const elementBinding: Renderer.Events | undefined =
      userHandlerNames.length > 0 && runtime !== undefined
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

    return toReactElement(
      node,
      normalChildren.map(render),
      key,
      elementBinding,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      propOverrides,
      (nested) => renderView(nested, runtime)
    )
  }

  function render(node: View.Node<Msg, unknown>, index: number): ReactNode {
    if (node._tag === "Text") return node.text
    if (node._tag === "Child") {
      if (isPlacementRegistry(node)) return renderNodes(View.children([node.slots?.content]))
      if (runtime === undefined) {
        throw new Error(
          "renderView supports only text and elements, not Effect UI child components or slot outlets"
        )
      }
      return createElement(DynamicNodeBridge, {
        key: node.key !== "" ? node.key : index,
        node,
        dispatch: runtime.dispatchMessage
      })
    }
    if (node._tag !== "Element") {
      throw new Error(
        "renderView supports only text and elements, not Effect UI child components or slot outlets"
      )
    }
    return renderElement(node, node.elementKey ?? index)
  }

  function renderNodes(nodes: ReadonlyArray<View.Node<Msg, unknown>>): ReactElement {
    if (nodes.length === 1) {
      const only = nodes[0]
      if (only._tag === "Element" && only.tag !== "$boundary" && only.tag !== "$prop") {
        return renderElement(only, only.elementKey)
      }
      if (only._tag === "Child" && runtime !== undefined) {
        return createElement(
          DynamicNodeBridge,
          only.key !== ""
            ? { key: only.key, node: only, dispatch: runtime.dispatchMessage }
            : { node: only, dispatch: runtime.dispatchMessage }
        )
      }
    }
    return createElement(Fragment, null, ...nodes.map(render))
  }

  return renderNodes(View.children([content]))
}
