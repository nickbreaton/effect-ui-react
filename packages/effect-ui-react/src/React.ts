import { Component, Renderer, View } from "@effect/ui"
import { Context, type Effect, type Option } from "effect"
import type { IntrinsicElements, VoidIntrinsicElements } from "./Intrinsics"
import {
  createBridgedEffectComponent,
  type BridgedComponent
} from "./internal/react-component-bridge"
import {
  componentProp,
  eventHandler,
  reactEl,
  ReactElementBuilder,
  renderProp,
  type ChildRequirements,
  type ComponentHelper,
  type DataAttributes,
  type ElHelper,
  type EventHelper,
  type IntrinsicBuilder,
  type IntrinsicElementBuilder,
  type ReactBuilder,
  type ReactEventHandler,
  type ReactProps,
  type RenderHelper,
  type VoidIntrinsicTag
} from "./internal/react-element"
import { renderView } from "./internal/render-view"
import { wrapHelper } from "./internal/wrap-helper"

export { ReactElementBuilder, renderView }
export type {
  BridgedComponent,
  ChildRequirements,
  ComponentHelper,
  DataAttributes,
  ElHelper,
  EventHelper,
  IntrinsicBuilder,
  IntrinsicElementBuilder,
  IntrinsicElements,
  ReactBuilder,
  ReactEventHandler,
  ReactProps,
  RenderHelper,
  VoidIntrinsicElements,
  VoidIntrinsicTag
}

export interface HostService {
  /** Completes once any pending React commit has finished. */
  readonly afterCommit: Effect.Effect<void>
  /** Unwraps a virtual `HostNode` into its mounted React ref target (DOM node, imperative handle, etc.). */
  readonly resolve: <Node>(node: Node) => Option.Option<Node>
  /**
   * Awaits any pending or initial React commit for `node`'s owning boundary,
   * then unwraps `node` into its mounted React ref target.
   */
  readonly resolveRef: <Node>(node: Node) => Effect.Effect<Option.Option<Node>>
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

/**
 * Wraps a `React.component` as a React `ComponentType` that mounts inside the
 * enclosing `ReactHost` / `ReactDomHost` context. Define once at module scope
 * when passing a component outside a direct prop (e.g. route config arrays).
 */
export function toComponent<
  Name extends string,
  Props,
  Model,
  Msg,
  Events,
  R,
  V extends View.Elements
>(
  component: Component.Members<Name, Props, Model, Msg, Events, R, V, any> &
    ([Renderer.HostOf<V>] extends [Host] ? unknown : never)
): BridgedComponent<Props, R> {
  return createBridgedEffectComponent(component) as BridgedComponent<Props, R>
}

type ReservedHelperKeys =
  | "props"
  | "el"
  | "text"
  | "isRunning"
  | "id"
  | "lazy"
  | "queries"
  | "reads"
  | "slots"
  | "keepAlive"
  | "event"
  | "render"
  | "component"

export type IntrinsicElement<
  K extends keyof IntrinsicElements & string,
  Msg
> = IntrinsicBuilder<K, IntrinsicElements[K], Msg>

export type IntrinsicTags<Msg> = {
  readonly [K in Exclude<keyof IntrinsicElements & string, ReservedHelperKeys>]: IntrinsicElement<
    K,
    Msg
  >
}

export type Tags<Msg> = IntrinsicTags<Msg> & {
  readonly el: ElHelper<Msg>
  readonly event: EventHelper<Msg>
  readonly render: RenderHelper<Msg>
  readonly component: ComponentHelper<Host, H<never>>
}

export interface Elements extends View.Elements {
  readonly Tags: Tags<this["Msg"]>
  readonly Host: Host
}

/**
 * The view helper type for reusable pure React view functions.
 */
export type H<Msg> = Omit<View.Helper<Msg, unknown>, "el"> & Tags<Msg>

export const name = "react" as const

export const vocabulary: View.Vocabulary<Elements> = {
  name,
  // Static helpers installed on the helper prototype; intrinsic JSX tags are
  // resolved lazily by `wrapHelper` inside `React.component`.
  tags: {
    el: reactEl,
    event: eventHandler,
    render: renderProp,
    component: componentProp
  } as unknown as View.Vocabulary<Elements>["tags"],
  Elements: undefined
}

const defineBase = Component.withElements<Elements>(vocabulary)

/**
 * Defines a component using the renderer-agnostic React vocabulary
 * (`h.el`, intrinsic JSX tag shorthands like `h.div`, `h.event`, `h.render`,
 * `h.component`), wrapping `h` with the intrinsic tag `Proxy` and each view
 * in a `$boundary` host node for per-component React subscriptions.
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
