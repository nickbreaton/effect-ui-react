import { View } from "@effect/ui"
import { createElement, Fragment, type ReactNode } from "react"
import { toReactElement } from "./to-react-element"

/**
 * Convert pure Effect UI view content into React content for a render callback.
 * This does not mount an Effect UI component or create an owning runtime.
 * @internal
 */
export function renderView<Msg>(content: View.Input<Msg, never>): ReactNode {
  function render(node: View.Node<Msg, unknown>, index: number): ReactNode {
    if (node._tag === "Text") return node.text
    if (node._tag !== "Element") {
      throw new Error("renderView supports only text and elements, not Effect UI child components or slot outlets")
    }
    if (Object.keys(node.handlers).length > 0 || (node.owned?.length ?? 0) > 0) {
      throw new Error("renderView cannot bind Effect UI event handlers or headless parts without an owning runtime")
    }
    if (node.refKey !== undefined || node.mount !== undefined) {
      throw new Error("renderView does not support Effect UI refs or onMount work")
    }
    if (node.tag === "$boundary") {
      return createElement(Fragment, { key: node.elementKey ?? index }, ...node.children.map(render))
    }
    return toReactElement(node, node.children.map(render), node.elementKey ?? index)
  }

  return createElement(Fragment, null, ...View.children([content]).map(render))
}
