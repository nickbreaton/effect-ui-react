import { Component, Renderer, View } from "@effect/ui"
import { Context, type Effect, type Option } from "effect"
import {
  createBridgedEffectComponent,
  type BridgedComponent
} from "./internal/react-component-bridge"
import {
  componentProp,
  eventHandler,
  reactElement,
  renderProp,
  type ChildRequirements,
  type ComponentHelper,
  type DataAttributes,
  type ElementHelper,
  type EventHelper,
  type ReactEventHandler,
  type ReactProps,
  type RenderHelper
} from "./internal/react-element"
import { renderView } from "./internal/render-view"

export { renderView }
export type {
  BridgedComponent,
  ChildRequirements,
  ComponentHelper,
  DataAttributes,
  ElementHelper,
  EventHelper,
  ReactEventHandler,
  ReactProps,
  RenderHelper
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

export interface Tags<Msg> {
  readonly element: ElementHelper<Msg>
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
export type H<Msg> = View.WithTags<Msg, unknown, Elements>

export const name = "react" as const

export const vocabulary: View.Vocabulary<Elements> = {
  name,
  tags: {
    element: reactElement,
    event: eventHandler,
    render: renderProp,
    component: componentProp
  } as unknown as View.Vocabulary<Elements>["tags"],
  Elements: undefined
}

const defineBase = Component.withElements<Elements>(vocabulary)

/**
 * Defines a component using the minimal renderer-agnostic React vocabulary
 * (`h.element`, `h.event`, `h.render`, `h.component`), wrapping each view in a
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
          .children(userView(h, model))
    })
  }
  return def
}) as unknown as Component.Define<Elements>
