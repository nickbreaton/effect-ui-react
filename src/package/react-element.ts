import { View } from "@effect/ui"
import { Predicate } from "effect"
import type { ComponentType, ReactNode } from "react"
import { renderView } from "./render-view"

const DispatchSymbol = Symbol.for("effect-ui-react/dispatch")

interface DispatchMarker {
  readonly [DispatchSymbol]: unknown
}

function isDispatchMarker(value: unknown): value is DispatchMarker {
  return Predicate.isObject(value) && DispatchSymbol in value
}

export type ReactProps<P, Msg, C> = P extends unknown
  ? Omit<P, "children">
    & ("children" extends keyof P ? { readonly children?: C } : {})
    & { readonly key?: string }
  : never

export interface DispatchHelper<Msg> {
  <Args extends ReadonlyArray<any>>(
    handler: ((...args: Args) => Msg | undefined) | Msg
  ): (...args: Args) => void
}

export interface RenderHelper<Msg> {
  <Args extends ReadonlyArray<any>>(
    fn: (...args: Args) => View.Input<Msg, never>
  ): (...args: Args) => ReactNode
  (view: View.Input<Msg, never>): ReactNode
}

export interface ReactElement<Msg> {
  <P, const C extends View.Input<Msg, unknown> = never>(
    component: ComponentType<P>,
    props: ReactProps<P, Msg, C>
  ): View.Element<Msg, View.Requirements<C>>
  <P>(
    component: ComponentType<P> & ({} extends P ? unknown : never)
  ): View.Element<Msg, never>
}

export function dispatchHandler<Msg, Args extends ReadonlyArray<any>>(
  handler: ((...args: Args) => Msg | undefined) | Msg
): (...args: Args) => void {
  return { [DispatchSymbol]: handler } as unknown as (...args: Args) => void
}

export function renderProp<Msg, Args extends ReadonlyArray<any>>(
  fn: (...args: Args) => View.Input<Msg, never>
): (...args: Args) => ReactNode
export function renderProp<Msg>(view: View.Input<Msg, never>): ReactNode
export function renderProp(value: unknown): unknown {
  if (typeof value === "function") {
    return (...args: ReadonlyArray<unknown>) => renderView(value(...args))
  }
  return renderView(value as View.Input<unknown, never>)
}

export function reactElement<P, Msg = never, const C extends View.Input<Msg, unknown> = never>(
  component: ComponentType<P>,
  props: ReactProps<P, Msg, C>
): View.Element<Msg, View.Requirements<C>>
export function reactElement<P>(
  component: ComponentType<P> & ({} extends P ? unknown : never)
): View.Element<never, never>
export function reactElement(component: ComponentType<any>, rawProps?: Record<string, unknown>): unknown {
  let builder = new View.ContainerBuilder<any, any, Record<string, unknown>>("$react")
    .prop("$component", component)

  const cleanProps: Record<string, unknown> = {}

  if (rawProps !== undefined) {
    for (const [name, value] of Object.entries(rawProps)) {
      if (name === "key") {
        if (typeof value === "string") builder = builder.key(value)
        continue
      }
      if (name === "children") {
        if (value !== undefined) builder = builder.children(value as View.Input<any, unknown>)
        continue
      }
      if (isDispatchMarker(value)) {
        const handler = value[DispatchSymbol]
        builder = builder.on(
          name,
          typeof handler === "function"
            ? (args: unknown) => (handler as (...args: ReadonlyArray<unknown>) => unknown)(
                ...(Array.isArray(args) ? args : [args])
              )
            : () => handler
        )
        continue
      }
      cleanProps[name] = value
    }
  }

  return builder.prop("$props", cleanProps)
}
