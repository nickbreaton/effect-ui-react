import {
  ScrollView as NitroScrollView,
  type ContentInsetAdjustmentBehavior,
  type ScrollViewProps as NitroScrollViewProps,
  type ViewDefinitionMap
} from "nitro-ui-renderer"
import type { RefAttributes } from "react"
import type * as React from "../React"
import * as Gesture from "./Gesture"

export type ScrollViewRef = ViewDefinitionMap["ScrollView"]["view"]

type BaseScrollViewProps = Omit<NitroScrollViewProps, "gestureRecognizers">

export type ScrollViewProps<Msg = never> = React.ReactProps<BaseScrollViewProps> & {
  readonly gestureRecognizers?: ReadonlyArray<Gesture.RecognizerInput<Msg>> | undefined
}

export interface ScrollViewOptions<Msg = never> {
  readonly props?: ScrollViewProps<Msg> | undefined
}

export type ScrollViewElement<Msg, R = never> = React.ReactBuilder<
  BaseScrollViewProps & RefAttributes<ScrollViewRef>,
  Msg,
  R,
  "$react"
>

/**
 * Stateless view function for NitroUI's native `ScrollView` (root is the hole).
 * Accepts declarative `Gesture.*` descriptors via `props.gestureRecognizers` and
 * returns a fluent `ReactBuilder` for `.children(...)`, `.props(...)`, `.key(...)`, etc.
 */
export function ScrollView<Msg>(
  h: { readonly el: React.ElHelper<Msg> },
  options?: ScrollViewOptions<NoInfer<Msg>>
): ScrollViewElement<Msg> {
  let builder: ScrollViewElement<Msg> = h.el(NitroScrollView) as ScrollViewElement<Msg>
  if (options?.props !== undefined) {
    const { gestureRecognizers, ...restProps } = options.props
    if (Object.keys(restProps).length > 0) {
      builder = builder.props(restProps)
    }
    builder = Gesture.applyGestureRecognizers(builder, gestureRecognizers)
  }
  return builder
}

export type { ContentInsetAdjustmentBehavior }
