import {
  View as NitroView,
  type ViewProps as NitroViewProps,
  type ViewRef
} from "nitro-ui-renderer"
import type { RefAttributes } from "react"
import type * as React from "../React"

export type ViewProps = React.ReactProps<NitroViewProps>

export interface ViewOptions {
  readonly props?: ViewProps | undefined
}

export type ViewElement<Msg, R = never> = React.ReactBuilder<
  NitroViewProps & RefAttributes<ViewRef>,
  Msg,
  R,
  "$react"
>

/**
 * Stateless view function for NitroUI's native `View` container (root is the hole).
 * Returns a fluent `ReactBuilder` so callers chain `.props(...)`, `.key(...)`,
 * `.ref(...)`, `.onMount(...)`, and `.children(...)` directly.
 */
export function View<Msg>(
  h: { readonly el: React.ElHelper<Msg> },
  options?: ViewOptions
): ViewElement<Msg> {
  const base = h.el(NitroView)
  return options?.props !== undefined ? base.props(options.props) : base
}

export type { ViewRef }
