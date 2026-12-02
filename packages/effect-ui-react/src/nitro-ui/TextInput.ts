import {
  TextInput as NitroTextInput,
  type TextInputChange,
  type TextInputEdit,
  type TextInputProps as NitroTextInputProps,
  type TextInputRef,
  type TextRange
} from "nitro-ui-renderer"
import type { ComponentType } from "react"
import type * as React from "../React"
import * as Gesture from "./Gesture"

type BaseTextInputProps = Omit<
  NitroTextInputProps,
  "gestureRecognizers" | "onTextChanged" | "onSelectionChanged"
>

export type TextInputProps<Msg = never> = React.ReactProps<BaseTextInputProps> & {
  readonly gestureRecognizers?: ReadonlyArray<Gesture.RecognizerInput<Msg>> | undefined
  /** Message or callback dispatched when native text or marked-text changes. */
  readonly onTextChanged?: React.ReactEventHandler<Msg, [TextInputChange]> | undefined
  /** Message or callback dispatched when native selection or marked-text changes. */
  readonly onSelectionChanged?: React.ReactEventHandler<Msg, [TextInputChange]> | undefined
}

export interface TextInputOptions<Msg = never> {
  readonly props?: TextInputProps<Msg> | undefined
}

export type TextInputElement<Msg, R = never> = React.ReactBuilder<
  BaseTextInputProps,
  Msg,
  R,
  "$react"
>

/**
 * Stateless view function for NitroUI's native `TextInput` (root is the hole).
 * Preserves NitroUI's `defaultValue` and synchronous `onBeforeTextChange` props,
 * bridges `onTextChanged` / `onSelectionChanged` through Effect UI event dispatch,
 * and accepts declarative `Gesture.*` descriptors via `props.gestureRecognizers`.
 */
export function TextInput<Msg>(
  h: {
    readonly el: React.ElHelper<Msg>
    readonly event: React.EventHelper<Msg>
  },
  options?: TextInputOptions<NoInfer<Msg>>
): TextInputElement<Msg> {
  let builder: any = h.el(NitroTextInput as unknown as ComponentType<Record<string, unknown>>)
  if (options?.props !== undefined) {
    const {
      gestureRecognizers,
      onTextChanged,
      onSelectionChanged,
      ...restProps
    } = options.props
    const forwardedProps: Record<string, unknown> = { ...restProps }
    if (onTextChanged !== undefined) {
      forwardedProps.onTextChanged = h.event(onTextChanged as any)
    }
    if (onSelectionChanged !== undefined) {
      forwardedProps.onSelectionChanged = h.event(onSelectionChanged as any)
    }
    if (Object.keys(forwardedProps).length > 0) {
      builder = builder.props(forwardedProps)
    }
    builder = Gesture.applyGestureRecognizers(builder, gestureRecognizers)
  }
  return builder as TextInputElement<Msg>
}

export type { TextInputChange, TextInputEdit, TextInputRef, TextRange }
