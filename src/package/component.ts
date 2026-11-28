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

export const component = Component.withElements<Elements>({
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
