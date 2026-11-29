import { type Renderer, View } from "@effect/ui"
import { Predicate } from "effect"
import type {
  ComponentType,
  ElementType,
  ReactElement as ReactElementNode,
  ReactNode,
  Ref as ReactRef
} from "react"
import { renderView } from "./render-view"

function isEffectRef(value: unknown): value is Renderer.Ref<unknown> {
  return (
    Predicate.isObject(value) &&
    typeof (value as Record<string, unknown>).name === "string" &&
    typeof (value as Record<string, unknown>).key === "string" &&
    typeof (value as Record<string, unknown>).at === "function"
  )
}

function isRenderCallback(
  value: unknown
): value is (...args: ReadonlyArray<unknown>) => View.Input<unknown, never> {
  return typeof value === "function" && !(value instanceof View.ElementBuilder)
}

function isViewNode(value: unknown): boolean {
  if (!Predicate.isObject(value)) return false
  const tag = (value as Record<string, unknown>)._tag
  return tag === "Element" || tag === "Text" || tag === "Child" || tag === "Outlet"
}

export function isPlainPropsObject(value: unknown): value is Record<string, unknown> {
  return (
    Predicate.isObject(value) &&
    !Array.isArray(value) &&
    !(value instanceof View.ElementBuilder) &&
    !isViewNode(value)
  )
}

function wrapEventHandler(handler: unknown): View.Handler<any, any> {
  return typeof handler === "function"
    ? (args: unknown) =>
        (handler as (...args: ReadonlyArray<unknown>) => unknown)(
          ...(Array.isArray(args) ? args : [args])
        )
    : () => handler
}

function toRenderPropValue(value: unknown): unknown {
  if (isRenderCallback(value)) {
    return (...args: ReadonlyArray<unknown>) => renderView(value(...args))
  }
  return renderView(value as View.Input<unknown, never>)
}

type IsAny<T> = 0 extends 1 & T ? true : false
type IsUnknown<T> = IsAny<T> extends true ? false : unknown extends T ? true : false

type AcceptsReactElement<T> =
  IsAny<T> extends true
    ? false
    : IsUnknown<T> extends true
      ? false
      : ReactElementNode extends NonNullable<T>
        ? true
        : false

type ChildrenCallback<T, Msg> = T extends (...args: infer A) => infer Ret
  ? AcceptsReactElement<Ret> extends true
    ? (...args: A) => View.Input<Msg, never>
    : never
  : never

type ChildrenValue<T, Msg, C> =
  | (AcceptsReactElement<T> extends true ? C : never)
  | ChildrenCallback<NonNullable<T>, Msg>

type ChildrenField<P, Msg, C> = "children" extends keyof P
  ? undefined extends P["children"]
    ? { readonly children?: ChildrenValue<P["children"], Msg, C> | undefined }
    : { readonly children: ChildrenValue<P["children"], Msg, C> }
  : {}

type ExtractRefTarget<R> = [NonNullable<R>] extends [ReactRef<infer T>] ? T : never

export type HostNodeOfProps<P> = "ref" extends keyof P
  ? [ExtractRefTarget<P["ref"]>] extends [never]
    ? unknown
    : ExtractRefTarget<P["ref"]>
  : unknown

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

export type RefParam<P> = "ref" extends keyof P ? RefValue<NonNullable<P["ref"]>> : never

export type DataAttributes = {
  readonly [key: `data-${string}`]: unknown
}

/**
 * True when `T` (excluding `null | undefined`) is a void-returning callback
 * function eligible for `.dispatch(prop, handler)`.
 */
type IsDispatchCallback<T> =
  IsAny<T> extends true
    ? false
    : IsUnknown<T> extends true
      ? false
      : NonNullable<T> extends (...args: ReadonlyArray<any>) => infer Ret
        ? IsAny<Ret> extends true
          ? false
          : [Ret] extends [void]
            ? true
            : false
        : false

/**
 * Maps every void-returning callback prop of `P` (using its exact React prop
 * name, e.g. `"onClick"`, `"onCheckedChange"`, `"afterClose"`) to its parameter
 * tuple.
 */
export type DispatchArgsMap<P> = {
  [K in Exclude<keyof P, "children" | "ref" | "key"> as IsDispatchCallback<P[K]> extends true
    ? K
    : never]-?: NonNullable<P[K]> extends (...args: infer Args) => any ? Args : never
}

export type ReactEventHandler<Msg, Args extends ReadonlyArray<any>> =
  | Msg
  | ((...args: Args) => Msg | undefined)

type RenderPropValue<T, Msg> =
  | (AcceptsReactElement<T> extends true ? View.Input<Msg, never> : never)
  | ChildrenCallback<NonNullable<T>, Msg>

/**
 * Maps every non-`children` ReactNode or render-prop callback in `P` (e.g.
 * `"icon"`, `"renderThumb"`, `"render"`) to the Effect UI view or callback
 * accepted by `.render(prop, value)`.
 */
export type RenderPropsMap<P, Msg> = {
  [K in Exclude<keyof P, "children" | "ref" | "key"> as [
    RenderPropValue<P[K], Msg>
  ] extends [never]
    ? never
    : K]-?: RenderPropValue<P[K], Msg>
}

type DispatchKeys<P> = keyof DispatchArgsMap<P> & keyof P
type RenderKeys<P> = keyof RenderPropsMap<P, any> & keyof P
type ElementPropKeys<P> = Exclude<keyof P, "children" | "ref" | "key" | DispatchKeys<P>>
type ComponentPropKeys<P> = Exclude<
  keyof P,
  "children" | "ref" | "key" | DispatchKeys<P> | RenderKeys<P>
>

export type ReactPropKey<P> = ElementPropKeys<P> & string
export type ReactComponentPropKey<P> = ComponentPropKeys<P> & string

export type ReactPropsBag<P> = P extends unknown
  ? Partial<Pick<P, ElementPropKeys<P>>> & RefField<P> & { readonly key?: string } & DataAttributes
  : never

export type ReactComponentPropsBag<P> = P extends unknown
  ? Partial<Pick<P, ComponentPropKeys<P>>> & RefField<P> & { readonly key?: string } & DataAttributes
  : never

type InitialComponentProps<P> = Omit<
  P,
  "children" | "ref" | "key" | DispatchKeys<P> | RenderKeys<P>
>

export type ReactProps<P, Msg, C> = P extends unknown
  ? InitialComponentProps<P> & ChildrenField<P, Msg, C> & RefField<P> & { readonly key?: string }
  : never

type ChildrenPropOf<P> = "children" extends keyof P ? P["children"] : never

export type ChildrenMethods<P, Msg> = "children" extends keyof P
  ? AcceptsReactElement<ChildrenPropOf<P>> extends true
    ? [ChildrenCallback<NonNullable<ChildrenPropOf<P>>, Msg>] extends [never]
      ? {
          children<This, const C extends ReadonlyArray<View.Input<Msg, unknown>>>(
            this: This,
            ...inputs: C
          ): View.WithRequirements<This, View.Requirements<C[number]>>
        }
      : {
          children<This, const C extends ReadonlyArray<View.Input<Msg, unknown>>>(
            this: This,
            ...inputs: C
          ): View.WithRequirements<This, View.Requirements<C[number]>>
          children<This>(
            this: This,
            render: ChildrenCallback<NonNullable<ChildrenPropOf<P>>, Msg>
          ): View.WithRequirements<This, never>
        }
    : [ChildrenCallback<NonNullable<ChildrenPropOf<P>>, Msg>] extends [never]
      ? {}
      : {
          children<This>(
            this: This,
            render: ChildrenCallback<NonNullable<ChildrenPropOf<P>>, Msg>
          ): View.WithRequirements<This, never>
        }
  : {}

/**
 * Builder for React intrinsic JSX elements (`h.div`, `h.input`, `h.mesh`, ...).
 * Subclasses `View.ElementBuilder` so `.key()`, `.pipe()`, `.onMount()`,
 * `.forward()`, `View.Shorthand`, and `View.Part` work natively.
 */
export class ReactElementBuilder<
  out Msg,
  out R = never,
  in out P = {},
  out Tag extends string = string,
  in out Node = HostNodeOfProps<P>
> extends View.ElementBuilder<Msg, R, any, Node, Tag> {
  /**
   * Phantom: keeps `ReactBuilder` through `View.WithRequirements`.
   */
  declare readonly "~With"?: ReactBuilder<P, Msg, R | this["~Add"], Tag, Node>
}

export interface ReactElementBuilder<
  out Msg,
  out R = never,
  in out P = {},
  out Tag extends string = string,
  in out Node = HostNodeOfProps<P>
> {
  dispatch<K extends keyof DispatchArgsMap<P> & string>(
    prop: K,
    handler: ReactEventHandler<Msg, DispatchArgsMap<P>[K]>,
    options?: View.EventOptions | undefined
  ): this
  prop<K extends string>(name: K & ReactPropKey<P>, value: P[K & ReactPropKey<P>]): this
  prop(name: `data-${string}`, value: unknown): this
  props<A extends ReactPropsBag<P>>(
    properties: A & Record<Exclude<keyof A, keyof ReactPropsBag<P> | `data-${string}`>, never>
  ): this
  /** @internal Keeps `ReactElementBuilder` structurally assignable to `View.ElementBuilder`. */
  props(properties: never): this
  ref(ref: RefParam<P>): this
  /** @internal Keeps `ReactElementBuilder` structurally assignable to `View.ElementBuilder`. */
  ref(ref: never): this
}

/**
 * Builder for custom React components (`h.react(Component, props?)`).
 * Extends `ReactElementBuilder` with component-level `.render(prop, viewOrFn)`
 * for ReactNode props and render-prop callbacks.
 */
export class ReactComponentBuilder<
  out Msg,
  out R = never,
  in out P = {},
  in out Node = HostNodeOfProps<P>
> extends ReactElementBuilder<Msg, R, P, "$react", Node> {
  /**
   * Phantom: keeps `ReactComponent` through `View.WithRequirements`.
   */
  declare readonly "~With"?: ReactComponent<P, Msg, R | this["~Add"], Node>
}

export interface ReactComponentBuilder<
  out Msg,
  out R = never,
  in out P = {},
  in out Node = HostNodeOfProps<P>
> {
  prop<K extends string>(name: K & ReactComponentPropKey<P>, value: P[K & ReactComponentPropKey<P>]): this
  prop(name: `data-${string}`, value: unknown): this
  props<A extends ReactComponentPropsBag<P>>(
    properties: A &
      Record<Exclude<keyof A, keyof ReactComponentPropsBag<P> | `data-${string}`>, never>
  ): this
  /** @internal Keeps `ReactComponentBuilder` structurally assignable to `ReactElementBuilder`. */
  props(properties: never): this
  render<K extends keyof RenderPropsMap<P, Msg> & string>(
    prop: K,
    value: RenderPropsMap<P, Msg>[K]
  ): this
}

Object.defineProperties(ReactElementBuilder.prototype, {
  dispatch: {
    value(
      this: View.ElementBuilder<any, any, any, any, any>,
      prop: string,
      handler: unknown,
      options?: View.EventOptions
    ) {
      return View.ElementBuilder.prototype.on.call(this, prop, wrapEventHandler(handler), options)
    },
    writable: true,
    configurable: true
  },
  prop: {
    value(this: any, name: string, value: unknown) {
      if (name === "key") {
        return typeof value === "string" ? this.key(value) : this
      }
      if (name === "ref") {
        return this.ref(value)
      }
      if (name === "children") {
        if (isRenderCallback(value)) {
          return View.ElementBuilder.prototype.prop.call(
            this,
            "children",
            (...args: ReadonlyArray<unknown>) => renderView(value(...args))
          )
        }
        return value === undefined ? this : this.children(value)
      }
      return View.ElementBuilder.prototype.prop.call(this, name, value)
    },
    writable: true,
    configurable: true
  },
  props: {
    value(this: any, properties: Readonly<Record<string, unknown>>) {
      let builder: any = this
      let plain: Record<string, unknown> | undefined
      for (const [name, value] of Object.entries(properties)) {
        if (name === "key" || name === "ref" || name === "children") {
          if (plain !== undefined) {
            builder = View.ElementBuilder.prototype.props.call(builder, plain)
            plain = undefined
          }
          builder = builder.prop(name, value)
        } else {
          plain ??= {}
          plain[name] = value
        }
      }
      if (plain !== undefined) {
        builder = View.ElementBuilder.prototype.props.call(builder, plain)
      }
      return builder
    },
    writable: true,
    configurable: true
  },
  ref: {
    value(this: any, value: unknown) {
      if (isEffectRef(value)) {
        return View.ElementBuilder.prototype.ref.call(this, value).prop("$hasRef", true)
      }
      if (value !== undefined) {
        return View.ElementBuilder.prototype.prop.call(this, "ref", value)
      }
      return this
    },
    writable: true,
    configurable: true
  },
  children: {
    value(this: any, ...inputs: ReadonlyArray<unknown>) {
      if (inputs.length === 1 && isRenderCallback(inputs[0])) {
        const render = inputs[0]
        return View.ElementBuilder.prototype.prop.call(
          this,
          "children",
          (...args: ReadonlyArray<unknown>) => renderView(render(...args))
        )
      }
      return View.withContent(this, inputs as ReadonlyArray<View.Input<any, any>>)
    },
    writable: true,
    configurable: true
  }
})

Object.defineProperties(ReactComponentBuilder.prototype, {
  render: {
    value(this: View.ElementBuilder<any, any, any, any, any>, prop: string, value: unknown) {
      return View.ElementBuilder.prototype.prop.call(this, prop, toRenderPropValue(value))
    },
    writable: true,
    configurable: true
  }
})

export type ReactBuilder<
  P,
  Msg,
  R = never,
  Tag extends string = string,
  Node = HostNodeOfProps<P>
> = ReactElementBuilder<Msg, R, P, Tag, Node> & ChildrenMethods<P, Msg>

export type ReactComponent<
  P,
  Msg,
  R = never,
  Node = HostNodeOfProps<P>
> = ReactComponentBuilder<Msg, R, P, Node> & ChildrenMethods<P, Msg>

type MaybeShorthand<B> = B extends {
  readonly children: (...inputs: any) => View.WithRequirements<B, any>
}
  ? View.Shorthand<B>
  : B

export type IntrinsicBuilder<K extends string, P, Msg> =
  {} extends InitialComponentProps<P>
    ? "children" extends keyof P
      ? AcceptsReactElement<ChildrenPropOf<P>> extends true
        ? MaybeShorthand<ReactBuilder<P, Msg, never, K>>
        : ReactBuilder<P, Msg, never, K>
      : ReactBuilder<P, Msg, never, K>
    : <const C extends View.Input<Msg, unknown> = never>(
        props: ReactProps<P, Msg, C> & DataAttributes
      ) => ReactBuilder<P, Msg, ChildRequirements<C>, K>

export type ChildRequirements<C> = [C] extends [never]
  ? never
  : [unknown] extends [View.Requirements<C>]
    ? never
    : View.Requirements<C>

type HasRequiredInitialProps<P> =
  {} extends InitialComponentProps<P>
    ? "children" extends keyof P
      ? undefined extends P["children"]
        ? false
        : true
      : false
    : true

export interface ReactElement<Msg> {
  <P, const C extends View.Input<Msg, unknown> = never>(
    component: ComponentType<P>,
    props: ReactProps<P, Msg, C>
  ): ReactComponent<P, Msg, ChildRequirements<C>>
  <P>(
    component: ComponentType<P> & (HasRequiredInitialProps<P> extends false ? unknown : never)
  ): ReactComponent<P, Msg, never>
}

/**
 * Creates a cached intrinsic JSX root builder that supports fluent chaining
 * (`h.div.prop("className", "...").children(...)`), callable children shorthand
 * (`h.strong("bold")`), and required-props calls (`h["x-foo"]({ id: "1" })`).
 */
export function createIntrinsicRoot(tag: string): unknown {
  const base = new ReactElementBuilder(tag)
  const root = (...args: ReadonlyArray<unknown>) => {
    if (args.length === 1 && isPlainPropsObject(args[0])) {
      return base.props(args[0] as any)
    }
    return (base as any).children(...args)
  }
  Object.setPrototypeOf(root, Object.getPrototypeOf(base))
  return Object.assign(root, base)
}

export function reactElement<P, Msg = never, const C extends View.Input<Msg, unknown> = never>(
  component: ComponentType<P>,
  props: ReactProps<P, Msg, C>
): ReactComponent<P, Msg, ChildRequirements<C>>
export function reactElement<P>(
  component: ComponentType<P> & (HasRequiredInitialProps<P> extends false ? unknown : never)
): ReactComponent<P, never, never>
export function reactElement(component: ElementType, rawProps?: Record<string, unknown>): unknown {
  let builder: any = new ReactComponentBuilder("$react").prop("$component" as any, component as any)
  if (rawProps !== undefined) {
    builder = builder.props(rawProps)
  }
  return builder
}
