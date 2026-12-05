import {
  View as NitroView,
  type ViewProps as NitroViewProps,
  type ViewRef
} from "nitro-ui-renderer"
import type { RefAttributes } from "react"
import type { ElHelper, ReactBuilder, ReactProps } from "effect-ui-react/internal/react-element"
import * as Gesture from "./Gesture"

type BaseViewProps = Omit<NitroViewProps, "gestureRecognizers">

export type ViewProps<Msg = never> = ReactProps<BaseViewProps> & {
  readonly gestureRecognizers?: ReadonlyArray<Gesture.RecognizerInput<Msg>> | undefined
}

export interface ViewOptions<Msg = never> {
  readonly props?: ViewProps<Msg> | undefined
}

export type ViewElement<Msg, R = never> = ReactBuilder<
  BaseViewProps & RefAttributes<ViewRef>,
  Msg,
  R,
  "$react"
>

/**
 * Stateless view function for NitroUI's native `View` container (root is the hole).
 * Accepts declarative `Gesture.*` descriptors via `props.gestureRecognizers` and
 * returns a fluent `ReactBuilder` so callers chain `.props(...)`, `.key(...)`,
 * `.ref(...)`, `.onMount(...)`, and `.children(...)` directly.
 */
export function View<Msg>(
  h: { readonly el: ElHelper<Msg> },
  options?: ViewOptions<NoInfer<Msg>>
): ViewElement<Msg> {
  let builder: ViewElement<Msg> = h.el(NitroView) as ViewElement<Msg>
  if (options?.props !== undefined) {
    const { gestureRecognizers, ...restProps } = options.props
    if (Object.keys(restProps).length > 0) {
      builder = builder.props(restProps)
    }
    builder = Gesture.applyGestureRecognizers(builder, gestureRecognizers)
  }
  return builder
}
