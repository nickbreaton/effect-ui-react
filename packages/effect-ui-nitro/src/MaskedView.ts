import type { View as UiView } from "effect/ui"
import {
  MaskedView as NitroMaskedView,
  type MaskedViewProps as NitroMaskedViewProps,
  type ViewDefinitionMap
} from "nitro-ui-renderer"
import type { ComponentType, RefAttributes } from "react"
import { isRenderMarker } from "effect-ui-react/internal/react-component-bridge"
import type { ChildRequirements, ElHelper, ReactBuilder, ReactProps, RenderHelper } from "effect-ui-react/internal/react-element"
import * as Gesture from "./Gesture"

export type MaskedViewRef = ViewDefinitionMap["MaskedView"]["view"]

type BaseMaskedViewProps = Omit<NitroMaskedViewProps, "gestureRecognizers" | "maskElement">

export type MaskedViewProps<
  Msg = never,
  Mask extends UiView.Input<Msg, unknown> = UiView.Input<Msg, unknown>
> = ReactProps<BaseMaskedViewProps> & {
  /** Effect UI view whose alpha controls content visibility. */
  readonly maskElement: Mask
  readonly gestureRecognizers?: ReadonlyArray<Gesture.RecognizerInput<Msg>> | undefined
}

export interface MaskedViewOptions<
  Msg = never,
  Mask extends UiView.Input<Msg, unknown> = UiView.Input<Msg, unknown>
> {
  readonly props: MaskedViewProps<Msg, Mask>
}

export type MaskedViewElement<Msg, R = never> = ReactBuilder<
  BaseMaskedViewProps & RefAttributes<MaskedViewRef>,
  Msg,
  R,
  "$react"
>

/**
 * Stateless view function for NitroUI's native `MaskedView` (root is the hole).
 * Bridges `props.maskElement` via Effect UI's render runtime, accepts declarative
 * `Gesture.*` descriptors via `props.gestureRecognizers`, and returns a fluent
 * `ReactBuilder` for `.children(...)`, `.props(...)`, `.key(...)`, `.ref(...)`, etc.
 */
export function MaskedView<
  Msg,
  const Mask extends UiView.Input<NoInfer<Msg>, unknown> = never
>(
  h: {
    readonly el: ElHelper<Msg>
    readonly render: RenderHelper<Msg>
  },
  options: MaskedViewOptions<NoInfer<Msg>, Mask>
): MaskedViewElement<Msg, ChildRequirements<Mask>> {
  const { maskElement, gestureRecognizers, ...restProps } = options.props
  let builder: any = h
    .el(NitroMaskedView as unknown as ComponentType<Record<string, unknown>>)
    .props({
      ...restProps,
      maskElement: isRenderMarker(maskElement) ? maskElement : h.render(maskElement)
    })
  builder = Gesture.applyGestureRecognizers(builder, gestureRecognizers)
  return builder as MaskedViewElement<Msg, ChildRequirements<Mask>>
}
