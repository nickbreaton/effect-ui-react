import { type Renderer, View } from "@effect/ui"
import { Predicate } from "effect"
import type { ComponentType, ReactElement as ReactElementNode, ReactNode, Ref as ReactRef } from "react"
import { renderView } from "./render-view"

const DispatchSymbol = Symbol.for("effect-ui-react/dispatch")

interface DispatchMarker {
  readonly [DispatchSymbol]: unknown
}

function isDispatchMarker(value: unknown): value is DispatchMarker {
  return Predicate.isObject(value) && DispatchSymbol in value
}

function isEffectRef(value: unknown): value is Renderer.Ref<unknown> {
  return (
    Predicate.isObject(value) &&
    typeof (value as Record<string, unknown>).name === "string" &&
    typeof (value as Record<string, unknown>).key === "string" &&
    typeof (value as Record<string, unknown>).at === "function"
  )
}

function isRenderCallback(value: unknown): value is (...args: ReadonlyArray<unknown>) => View.Input<unknown, never> {
  return typeof value === "function" && !(value instanceof View.ElementBuilder)
}

type IsAny<T> = 0 extends 1 & T ? true : false
type IsUnknown<T> = IsAny<T> extends true ? false : unknown extends T ? true : false

type AcceptsReactElement<T> =
  IsAny<T> extends true ? false
  : IsUnknown<T> extends true ? false
  : ReactElementNode extends NonNullable<T> ? true : false

type ChildrenCallback<T, Msg> =
  T extends (...args: infer A) => any
    ? (...args: A) => View.Input<Msg, never>
    : never

type ChildrenValue<T, Msg, C> =
  | (AcceptsReactElement<T> extends true ? C : never)
  | ChildrenCallback<NonNullable<T>, Msg>

type ChildrenField<P, Msg, C> = "children" extends keyof P
  ? undefined extends P["children"]
    ? { readonly children?: ChildrenValue<P["children"], Msg, C> | undefined }
    : { readonly children: ChildrenValue<P["children"], Msg, C> }
  : {}

type ExtractRefTarget<R> =
  [NonNullable<R>] extends [ReactRef<infer T>] ? T : never

type RefValue<R> =
  | R
  | (ExtractRefTarget<R> extends never
    ? never
    : Renderer.Ref<any> & { readonly "~Node"?: (_: never) => ExtractRefTarget<R> })

type RefField<P> = "ref" extends keyof P
  ? undefined extends P["ref"]
    ? { readonly ref?: RefValue<P["ref"]> | undefined }
    : { readonly ref: RefValue<P["ref"]> }
  : {}

export type ReactProps<P, Msg, C> = P extends unknown
  ? Omit<P, "children" | "ref"> & ChildrenField<P, Msg, C> & RefField<P> & { readonly key?: string }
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

export type ChildRequirements<C> = [C] extends [never]
  ? never
  : [unknown] extends [View.Requirements<C>]
    ? never
    : View.Requirements<C>

export interface ReactElement<Msg> {
  <P, const C extends View.Input<Msg, unknown> = never>(
    component: ComponentType<P>,
    props: ReactProps<P, Msg, C>
  ): View.Element<Msg, ChildRequirements<C>>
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
  if (isRenderCallback(value)) {
    return (...args: ReadonlyArray<unknown>) => renderView(value(...args))
  }
  return renderView(value as View.Input<unknown, never>)
}

export function reactElement<P, Msg = never, const C extends View.Input<Msg, unknown> = never>(
  component: ComponentType<P>,
  props: ReactProps<P, Msg, C>
): View.Element<Msg, ChildRequirements<C>>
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
      if (name === "ref") {
        if (isEffectRef(value)) {
          builder = builder.ref(value).prop("$hasRef", true)
        } else if (value !== undefined) {
          cleanProps.ref = value
        }
        continue
      }
      if (name === "children") {
        if (isRenderCallback(value)) {
          cleanProps.children = (...args: ReadonlyArray<unknown>) => renderView(value(...args))
        } else if (value !== undefined) {
          builder = builder.children(value as View.Input<any, unknown>)
        }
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
