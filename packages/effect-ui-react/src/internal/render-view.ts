import { View } from "@effect/ui"
import { createElement, Fragment, type Key, type ReactElement, type ReactNode } from "react"
import { toReactElement } from "./to-react-element"

/**
 * Convert pure Effect UI view content into a `ReactElement` for render props.
 * A single non-boundary element is returned directly (compatible with
 * `React.cloneElement` / Base UI's `render` prop); empty, text, or multi-node
 * content is wrapped in a `Fragment`.
 * @internal
 */
export function renderView<Msg>(content: View.Input<Msg, never>): ReactElement {
  function renderElement(
    node: Extract<View.Node<Msg, unknown>, { readonly _tag: "Element" }>,
    key: Key | undefined
  ): ReactElement {
    if (Object.keys(node.handlers).length > 0 || (node.owned?.length ?? 0) > 0) {
      throw new Error("renderView cannot bind Effect UI event handlers or headless parts without an owning runtime")
    }
    if (node.refKey !== undefined || node.mount !== undefined) {
      throw new Error("renderView does not support Effect UI refs or onMount work")
    }
    if (node.tag === "$boundary") {
      return createElement(Fragment, key !== undefined ? { key } : null, ...node.children.map(render))
    }
    return toReactElement(node, node.children.map(render), key)
  }

  function render(node: View.Node<Msg, unknown>, index: number): ReactNode {
    if (node._tag === "Text") return node.text
    if (node._tag !== "Element") {
      throw new Error("renderView supports only text and elements, not Effect UI child components or slot outlets")
    }
    return renderElement(node, node.elementKey ?? index)
  }

  const nodes = View.children([content])
  if (nodes.length === 1 && nodes[0]._tag === "Element" && nodes[0].tag !== "$boundary") {
    return renderElement(nodes[0], nodes[0].elementKey)
  }
  return createElement(Fragment, null, ...nodes.map(render))
}
