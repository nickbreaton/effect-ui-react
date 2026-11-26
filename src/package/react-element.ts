import { View } from "@effect/ui"
import type { ComponentProps, ElementType } from "react"
import { withToReact, type ConvertibleContainer } from "./convertible-builder"

type Arguments<F> = NonNullable<F> extends (...args: infer A) => unknown ? A : never

type CallbackKeys<P> = P extends unknown ? {
  [K in keyof P]-?: NonNullable<P[K]> extends (...args: infer _A) => unknown ? K : never
}[keyof P] : never

type CallbackArguments<P> = {
  [K in CallbackKeys<P>]: P extends unknown
    ? K extends keyof P ? Arguments<P[K]> : never
    : never
}

// Keep each props-union branch that accepts the supplied props. For example,
// mode="single" excludes range/multiple branches without naming either here.
type MatchingProps<All, Given> = All extends unknown
  ? Given extends All ? All : never
  : never

type PropKeys<P> = P extends unknown ? keyof P : never
type CheckedProps<C extends ElementType, P> = P &
  Record<Exclude<keyof P, PropKeys<ComponentProps<C>>>, never>

export interface ReactElement<Msg> {
  <C extends ElementType, const P extends ComponentProps<C>>(
    component: C,
    props: CheckedProps<C, P>
  ): ConvertibleContainer<Msg, never, CallbackArguments<MatchingProps<ComponentProps<C>, P>>>
  <C extends ElementType>(
    component: C,
    ...args: {} extends ComponentProps<C> ? [] : [props: never]
  ): ConvertibleContainer<Msg, never, CallbackArguments<MatchingProps<ComponentProps<C>, {}>>>
}

export function reactElement<C extends ElementType, const P extends ComponentProps<C>>(
  component: C,
  props: CheckedProps<C, P>
): ConvertibleContainer<never, never, CallbackArguments<MatchingProps<ComponentProps<C>, P>>>
export function reactElement<C extends ElementType>(
  component: C,
  ...args: {} extends ComponentProps<C> ? [] : [props: never]
): ConvertibleContainer<never, never, CallbackArguments<MatchingProps<ComponentProps<C>, {}>>>
export function reactElement(component: ElementType, props?: object): unknown {
  return withToReact(new View.ContainerBuilder<never>("$react"))
    .prop("$component", component)
    .prop("$props", props ?? {})
}
