import { Component, Renderer, View } from "@effect/ui"
import { Context, type Effect, type Option } from "effect"
import type { JSX } from "react"
import { wrapHelper } from "./internal/wrap-helper"
import {
  dispatchHandler,
  reactElement,
  renderProp,
  type ChildRequirements,
  type DispatchHelper,
  type ReactElement,
  type ReactProps,
  type RenderHelper
} from "./react-element"
import { renderView } from "./render-view"

export { renderView }
export type { DispatchHelper, ReactElement, ReactProps, RenderHelper }

export interface HostService {
  /** Completes once any pending React commit has finished. */
  readonly afterCommit: Effect.Effect<void>
  /** Unwraps a virtual `HostNode` into its mounted React ref target (DOM node, imperative handle, etc.). */
  readonly resolve: <Node>(node: Node) => Option.Option<Node>
}

/**
 * The renderer-agnostic React host marker service. Registered in `@effect/ui/Command`
 * `FrameworkServices` so commands using it add no requirements to components.
 */
export class Host extends Context.Service<Host, HostService>()(
  "effect-ui-react/React/Host"
) {}

declare module "@effect/ui/Command" {
  interface FrameworkServices {
    readonly ReactHost: Host
  }
}

/**
 * Declares a renderer-agnostic React ref (for intrinsic elements or `useImperativeHandle`).
 */
export const ref = <Node = unknown>(name: string): Renderer.Ref<Node> =>
  Renderer.ref<Node>(name)

type ReservedHelperKeys =
  | "props"
  | "el"
  | "isRunning"
  | "id"
  | "lazy"
  | "queries"
  | "reads"
  | "slots"
  | "keepAlive"
  | "react"
  | "dispatch"
  | "render"

export type DataAttributes = {
  readonly [key: `data-${string}`]: unknown
}

export type IntrinsicElement<K extends keyof JSX.IntrinsicElements, Msg> =
  {} extends Omit<JSX.IntrinsicElements[K], "children" | "ref">
    ? {
        <const C extends View.Input<Msg, unknown> = never>(
          props: ReactProps<JSX.IntrinsicElements[K], Msg, C> & DataAttributes
        ): View.Element<Msg, ChildRequirements<C>>
        (): View.Element<Msg, never>
      }
    : <const C extends View.Input<Msg, unknown> = never>(
        props: ReactProps<JSX.IntrinsicElements[K], Msg, C> & DataAttributes
      ) => View.Element<Msg, ChildRequirements<C>>

export type IntrinsicTags<Msg> = {
  readonly [K in Exclude<keyof JSX.IntrinsicElements, ReservedHelperKeys>]: IntrinsicElement<K, Msg>
}

export type Tags<Msg> = IntrinsicTags<Msg> & {
  readonly react: ReactElement<Msg>
  readonly dispatch: DispatchHelper<Msg>
  readonly render: RenderHelper<Msg>
}

export interface Elements extends View.Elements {
  readonly Tags: Tags<this["Msg"]>
  readonly Host: Host
}

/**
 * The view helper type for reusable pure React view functions.
 */
export type H<Msg> = View.WithTags<Msg, unknown, Elements>

export const name = "react" as const

export const vocabulary: View.Vocabulary<Elements> = {
  name,
  // Static helpers installed on the helper prototype; intrinsic JSX tags are
  // resolved lazily by `wrapHelper` inside `React.component`.
  tags: {
    react: reactElement,
    dispatch: dispatchHandler,
    render: renderProp
  } as unknown as View.Vocabulary<Elements>["tags"],
  Elements: undefined
}

const defineBase = Component.withElements<Elements>(vocabulary)

/**
 * Defines a component using the renderer-agnostic React vocabulary.
 * Wraps `h` with the intrinsic JSX tag `Proxy` and wraps each view in a
 * `$boundary` host node for per-component React subscriptions.
 */
export const component: Component.Define<Elements> = ((
  options: Parameters<Component.Define<Elements>>[0]
) => {
  const def = defineBase(options)
  const makeBase = def.make as (rest: Record<string, unknown>) => unknown
  ;(def as { make: unknown }).make = (rest: Record<string, unknown>) => {
    if (typeof rest.view !== "function") {
      return makeBase(rest)
    }
    const userView = rest.view as (h: unknown, model: unknown) => View.Input<unknown, unknown>
    return makeBase({
      ...rest,
      view: (h: unknown, model: unknown) =>
        new View.ContainerBuilder<any, any, Record<string, unknown>>("$boundary")
          .prop("$name", def.name)
          .children(userView(wrapHelper(h as object), model))
    })
  }
  return def
}) as unknown as Component.Define<Elements>
