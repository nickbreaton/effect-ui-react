import {
  ScrollViewContent as NitroScrollViewContent,
  type ScrollViewContentProps as NitroScrollViewContentProps,
  type ViewDefinitionMap
} from "nitro-ui-renderer"
import type { RefAttributes } from "react"
import type { ElHelper, ReactBuilder, ReactProps } from "effect-ui-react/internal/react-element"
import * as Gesture from "./Gesture"

export type ScrollViewContentRef = ViewDefinitionMap["ScrollViewContent"]["view"]

type BaseScrollViewContentProps = Omit<NitroScrollViewContentProps, "gestureRecognizers">

export type ScrollViewContentProps<Msg = never> = ReactProps<BaseScrollViewContentProps> & {
  readonly gestureRecognizers?: ReadonlyArray<Gesture.RecognizerInput<Msg>> | undefined
}

export interface ScrollViewContentOptions<Msg = never> {
  readonly props?: ScrollViewContentProps<Msg> | undefined
}

export type ScrollViewContentElement<Msg, R = never> = ReactBuilder<
  BaseScrollViewContentProps & RefAttributes<ScrollViewContentRef>,
  Msg,
  R,
  "$react"
>

/**
 * Stateless view function for NitroUI's `ScrollViewContent` inner container (root is the hole).
 * Accepts declarative `Gesture.*` descriptors via `props.gestureRecognizers` and
 * returns a fluent `ReactBuilder` for `.children(...)`, `.props(...)`, `.key(...)`, etc.
 */
export function ScrollViewContent<Msg>(
  h: { readonly el: ElHelper<Msg> },
  options?: ScrollViewContentOptions<NoInfer<Msg>>
): ScrollViewContentElement<Msg> {
  let builder: ScrollViewContentElement<Msg> = h.el(
    NitroScrollViewContent
  ) as ScrollViewContentElement<Msg>
  if (options?.props !== undefined) {
    const { gestureRecognizers, ...restProps } = options.props
    if (Object.keys(restProps).length > 0) {
      builder = builder.props(restProps)
    }
    builder = Gesture.applyGestureRecognizers(builder, gestureRecognizers)
  }
  return builder
}
