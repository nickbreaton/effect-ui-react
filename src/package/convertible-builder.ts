import { View } from "@effect/ui"
import { Html } from "@effect/ui/html"
import type { ReactNode } from "react"
import { renderView } from "./render-view"

// Keep Effect UI's requirement tracking and tag-specific methods through chains.
export interface ConvertibleContainer<Msg, R = never, E = Record<string, unknown>, N = unknown, T extends string = string>
  extends View.ContainerBuilder<Msg, R, E, N, T> {
  readonly "~With"?: ConvertibleContainer<Msg, R | this["~Add"], E, N, T>
  toReactElement(this: ConvertibleContainer<Msg, never, E, N, T>): ReactNode
}

interface ConvertibleElement<Msg, R, E, N, T extends string> extends Html.Element<Msg, R, E, N, T> {
  readonly "~With"?: ConvertibleElement<Msg, R | this["~Add"], E, N, T>
  toReactElement(this: ConvertibleElement<Msg, never, E, N, T>): ReactNode
}

interface ConvertibleVoid<Msg, R, E, N, T extends string> extends Html.VoidElement<Msg, R, E, N, T> {
  readonly "~With"?: ConvertibleVoid<Msg, R | this["~Add"], E, N, T>
  toReactElement(this: ConvertibleVoid<Msg, never, E, N, T>): ReactNode
}

interface ConvertibleSvg<Msg, R, N, T extends Html.SvgTag> extends Html.SvgElement<Msg, R, N, T> {
  readonly "~With"?: ConvertibleSvg<Msg, R | this["~Add"], N, T>
  toReactElement(this: ConvertibleSvg<Msg, never, N, T>): ReactNode
}

export type ConvertibleHtmlTags<Msg> = {
  readonly [K in Html.ContainerTag]: View.Shorthand<ConvertibleElement<Msg, never, Html.EventsOf<K>, HTMLElementTagNameMap[K], K>>
} & {
  readonly [K in Html.VoidTag]: ConvertibleVoid<Msg, never, Html.EventsOf<K>, HTMLElementTagNameMap[K], K>
} & {
  readonly [K in Html.SvgTag as K extends "text" ? "svgText" : K]: View.Shorthand<ConvertibleSvg<Msg, never, SVGElementTagNameMap[K], K>>
}

const prototypes = new WeakMap<object, object>()

// Clone onto a local prototype: never modify Effect UI's builders or prototypes.
// Upstream chain methods preserve that prototype when copying a builder.
export function withToReact<B extends View.ElementBuilder<any, any, any, any>>(builder: B): B {
  const original = Object.getPrototypeOf(builder)
  let prototype = prototypes.get(original)
  if (!prototype) {
    prototype = Object.create(original, {
      toReactElement: { value(this: View.ElementBuilder<unknown>) { return renderView(this) } }
    }) as object
    prototypes.set(original, prototype)
  }
  const clone = View.withFields(builder, {})
  Object.setPrototypeOf(clone, prototype)
  // Vocabulary container roots are callable; ordinary chained builders aren't.
  return typeof builder === "function"
    ? View.shorthand(clone as unknown as View.ContainerBuilder<unknown>) as unknown as B
    : clone
}

export const htmlTags = Object.fromEntries(
  Object.entries(Html.tags).map(([name, builder]) => [name, withToReact(builder)])
)
