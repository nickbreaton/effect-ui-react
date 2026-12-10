import type * as View from "effect/ui/View"
import { useSafeAreaInsets, type EdgeInsets } from "nitro-ui-renderer"
import type { ReactNode } from "react"
import type { ChildRequirements, ElHelper, ReactBuilder } from "effect-ui-react/internal/react-element"

interface SafeAreaInsetBridgeProps {
  readonly children: (insets: EdgeInsets) => ReactNode
}

function SafeAreaInsetBridge(props: SafeAreaInsetBridgeProps): ReactNode {
  return props.children(useSafeAreaInsets())
}
SafeAreaInsetBridge.displayName = "EffectUI.SafeAreaInset"

export type SafeAreaInsetElement<Msg, R = never> = ReactBuilder<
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
  h: { readonly el: ElHelper<Msg> },
  render: (insets: EdgeInsets) => Out
): SafeAreaInsetElement<Msg, ChildRequirements<Out>> {
  return h.el(SafeAreaInsetBridge).children(render) as unknown as SafeAreaInsetElement<
    Msg,
    ChildRequirements<Out>
  >
}
