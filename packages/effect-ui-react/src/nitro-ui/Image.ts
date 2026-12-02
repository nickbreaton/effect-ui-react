import {
  Image as NitroImage,
  type DropShadow,
  type ImageFilterStyle,
  type ImageProps as NitroImageProps,
  type ImageStyleProps,
  type ViewDefinitionMap
} from "nitro-ui-renderer"
import type { RefAttributes } from "react"
import type * as React from "../React"
import * as Gesture from "./Gesture"

export type ImageRef = ViewDefinitionMap["Image"]["view"]

type BaseImageProps = Omit<NitroImageProps, "gestureRecognizers">

export type ImageProps<Msg = never> = React.ReactProps<BaseImageProps> & {
  readonly gestureRecognizers?: ReadonlyArray<Gesture.RecognizerInput<Msg>> | undefined
}

export interface ImageOptions<Msg = never> {
  readonly props?: ImageProps<Msg> | undefined
}

export type ImageElement<Msg, R = never> = React.ReactBuilder<
  BaseImageProps & RefAttributes<ImageRef>,
  Msg,
  R,
  "$react"
>

/**
 * Stateless view function for NitroUI's native `Image` view (root is the hole).
 * Accepts declarative `Gesture.*` descriptors via `props.gestureRecognizers` and
 * returns a fluent `ReactBuilder` for `.props(...)`, `.key(...)`, `.ref(...)`, `.onMount(...)`, etc.
 */
export function Image<Msg>(
  h: { readonly el: React.ElHelper<Msg> },
  options?: ImageOptions<NoInfer<Msg>>
): ImageElement<Msg> {
  let builder: ImageElement<Msg> = h.el(NitroImage) as ImageElement<Msg>
  if (options?.props !== undefined) {
    const { gestureRecognizers, ...restProps } = options.props
    if (Object.keys(restProps).length > 0) {
      builder = builder.props(restProps)
    }
    builder = Gesture.applyGestureRecognizers(builder, gestureRecognizers)
  }
  return builder
}

export type { DropShadow, ImageFilterStyle, ImageStyleProps }
