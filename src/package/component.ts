import { Component, View } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { reactElement, type ReactElement } from "./react-element"

// Reuse all HTML builders without requiring browser-host imperative services.
// DOM commands/refs are intentionally unsupported in this tiny host.
interface Tags<Msg> extends Html.Tags<Msg> {
  readonly react: ReactElement<Msg>
}

export interface Elements extends View.Elements {
  readonly Tags: Tags<this["Msg"]>
  readonly Host: never
}

export const component = Component.withElements<Elements>({
  ...Html.vocabulary,
  // Effect UI installs tags directly on the helper prototype. Its public
  // vocabulary type only describes builders, so the callable extension needs
  // an assertion here; consumers get the typed signature from Elements.Tags.
  tags: { ...Html.tags, react: reactElement } as unknown as View.Vocabulary<Elements>["tags"],
  Elements: undefined
})
