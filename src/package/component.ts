import { Component, View } from "@effect/ui"
import { Html } from "@effect/ui/html"
import {
  dispatchHandler,
  reactElement,
  renderProp,
  type DispatchHelper,
  type ReactElement,
  type RenderHelper
} from "./react-element"

// Reuse all HTML builders without requiring browser-host imperative services.
// DOM commands/refs are intentionally unsupported in this tiny host.
type Tags<Msg> = Html.Tags<Msg> & {
  readonly react: ReactElement<Msg>
  readonly dispatch: DispatchHelper<Msg>
  readonly render: RenderHelper<Msg>
}

export interface Elements extends View.Elements {
  readonly Tags: Tags<this["Msg"]>
  readonly Host: never
}

const defineBase = Component.withElements<Elements>({
  ...Html.vocabulary,
  // Effect UI installs tags directly on the helper prototype. Its public
  // vocabulary type only describes builders, so the callable extensions need
  // an assertion here; consumers get the typed signatures from Elements.Tags.
  tags: {
    ...Html.tags,
    react: reactElement,
    dispatch: dispatchHandler,
    render: renderProp
  } as unknown as View.Vocabulary<Elements>["tags"],
  Elements: undefined
})

export const component: Component.Define<Elements> = ((
  options: Parameters<Component.Define<Elements>>[0]
) => {
  const def = defineBase(options)
  const makeBase = def.make as (rest: Record<string, unknown>) => unknown
  // Wrap each view-bearing Effect UI component in a virtual $boundary host node
  // so React mounts a named subscription boundary per component instance.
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
