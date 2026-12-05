import {
  Text as NitroText,
  type TextProps as NitroTextProps,
  type ViewDefinitionMap
} from "nitro-ui-renderer"
import type { RefAttributes } from "react"
import type { ElHelper, ReactBuilder, ReactProps } from "effect-ui-react/internal/react-element"
import * as Gesture from "./Gesture"

export type TextRef = ViewDefinitionMap["Text"]["view"]

type BaseTextProps = Omit<NitroTextProps, "gestureRecognizers">

export type TextProps<Msg = never> = ReactProps<BaseTextProps> & {
  readonly gestureRecognizers?: ReadonlyArray<Gesture.RecognizerInput<Msg>> | undefined
}

export interface TextOptions<Msg = never> {
  readonly props?: TextProps<Msg> | undefined
}

export type TextElement<Msg, R = never> = ReactBuilder<
  BaseTextProps & RefAttributes<TextRef>,
  Msg,
  R,
  "$react"
>

/**
 * Stateless view function for NitroUI's native `Text` label (root is the hole).
 * Accepts declarative `Gesture.*` descriptors via `props.gestureRecognizers` and
 * returns a fluent `ReactBuilder` for `.children(...)`, `.props(...)`, `.key(...)`, etc.
 */
export function Text<Msg>(
  h: { readonly el: ElHelper<Msg> },
  options?: TextOptions<NoInfer<Msg>>
): TextElement<Msg> {
  let builder: TextElement<Msg> = h.el(NitroText) as TextElement<Msg>
  if (options?.props !== undefined) {
    const { gestureRecognizers, ...restProps } = options.props
    if (Object.keys(restProps).length > 0) {
      builder = builder.props(restProps)
    }
    builder = Gesture.applyGestureRecognizers(builder, gestureRecognizers)
  }
  return builder
}
