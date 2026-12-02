import type { View } from "effect/ui"
import { useSafeAreaInsets, type EdgeInsets } from "nitro-ui-renderer"
import type { ReactNode } from "react"
import type * as React from "../React"
import type { ChildRequirements } from "../internal/react-element"

interface SafeAreaInsetBridgeProps {
  readonly children: (insets: EdgeInsets) => ReactNode
}

function SafeAreaInsetBridge(props: SafeAreaInsetBridgeProps): ReactNode {
  return props.children(useSafeAreaInsets())
}

export type SafeAreaInsetElement<Msg, R = never> = React.ReactBuilder<
  SafeAreaInsetBridgeProps,
  Msg,
  R,
  "$react"
>

/**
 * Bridges NitroUI's `useSafeAreaInsets()` hook into an Effect UI view callback:
 * `SafeAreaInset(h, (insets) => ...)`.
 */
export function SafeAreaInset<Msg, const Out extends View.Input<Msg, unknown>>(
  h: { readonly el: React.ElHelper<Msg> },
  render: (insets: EdgeInsets) => Out
): SafeAreaInsetElement<Msg, ChildRequirements<Out>> {
  return h.el(SafeAreaInsetBridge).children(render) as unknown as SafeAreaInsetElement<
    Msg,
    ChildRequirements<Out>
  >
}

export type { EdgeInsets }
