import type * as Component from "effect/ui/Component"
import * as Mount from "effect/ui/Mount"
import type * as Renderer from "effect/ui/Renderer"
import * as View from "effect/ui/View"
import * as Predicate from "effect/Predicate"
import {
  Fragment,
  isValidElement,
  type ComponentType,
  type ElementType,
  type FunctionComponent,
  type ReactElement as ReactElementNode,
  type ReactNode,
  type Ref as ReactRef
} from "react"
import type { IntrinsicProps, IntrinsicElements, VoidIntrinsicElements } from "../Intrinsics.js"
import {
  ComponentRequirementsSymbol,
  ComponentSymbol,
  EventSymbol,
  MAX_NESTED_PROP_DEPTH,
  PROP_PATH_SEPARATOR,
  RenderSymbol,
  isEffectComponent,
  isEventMarker,
  isNestedPropsContainer,
  isRenderMarker,
  type BridgedComponent,
  type ComponentPropMarker
} from "./react-component-bridge.js"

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
): value is (...args: ReadonlyArray<unknown>) => unknown {
  return typeof value === "function" && !(value instanceof View.ElementBuilder)
}

function isViewContent(value: unknown): value is View.Content<any, any> {
  if (View.isElementBuilder(value)) return true
  if (!Predicate.isObject(value) || !("_tag" in value)) return false
  return value._tag === "Element" || value._tag === "Text" ||
    value._tag === "Child" || value._tag === "Outlet"
}

function hasViewContent(value: unknown): boolean {
  return Array.isArray(value) ? value.some(hasViewContent) : isViewContent(value)
}

function isViewInput(value: unknown): boolean {
  if (Array.isArray(value)) return value.every(isViewInput)
  return typeof value === "string" || value === false || value == null || isViewContent(value)
}

function wrapEventHandler(handler: unknown): View.Handler<any, any> {
  return typeof handler === "function"
    ? (args: unknown) =>
        (handler as (...args: ReadonlyArray<unknown>) => unknown)(
          ...(Array.isArray(args) ? args : [args])
        )
    : () => handler
}

type IsAny<T> = 0 extends 1 & T ? true : false
type IsUnknown<T> = IsAny<T> extends true ? false : unknown extends T ? true : false

export type AcceptsReactElement<T> =
  IsAny<T> extends true
    ? false
    : IsUnknown<T> extends true
      ? false
      : ReactElementNode extends NonNullable<T>
        ? true
        : false

type ChildrenCallbackArgs<T> = T extends (...args: infer A) => infer Ret
  ? AcceptsReactElement<Ret> extends true
    ? A
    : never
  : never

type HasChildrenCallback<T> = [ChildrenCallbackArgs<NonNullable<T>>] extends [never] ? false : true

type ExtractRefTarget<R> = [NonNullable<R>] extends [ReactRef<infer T>] ? T : never

export type HostNodeOfProps<P> = P extends unknown
  ? "ref" extends keyof P
    ? [ExtractRefTarget<P["ref"]>] extends [never]
      ? unknown
      : ExtractRefTarget<P["ref"]>
    : unknown
  : never

type RefValue<R> =
  | R
  | (ExtractRefTarget<R> extends never
      ? never
      : Renderer.Ref<any> & { readonly "~Node"?: (_: never) => ExtractRefTarget<R> })

export type RefParam<P> = P extends unknown
  ? "ref" extends keyof P
    ? RefValue<NonNullable<P["ref"]>>
    : never
  : never

export type ChildRequirements<C> = [C] extends [never]
  ? never
  : [unknown] extends [View.Requirements<C>]
    ? never
    : View.Requirements<C>

type ExtractRequirement<T> = [NonNullable<T>] extends [
  { readonly [ComponentRequirementsSymbol]?: () => infer R }
]
  ? [unknown] extends [R]
    ? never
    : R
  : never

// Remaining recursion depth for walking nested prop data, such as
// a page builder's `config.components.Hero.render` or `columnDefinitions[0].cell` (Cloudscape).
type NestedDepth = [never, 0, 1, 2, 3]

type NestedRecordRequirements<T, D extends number = 4> = [D] extends [never]
  ? never
  : [NonNullable<T>] extends [(...args: ReadonlyArray<any>) => any]
    ? never
    : [NonNullable<T>] extends [ReadonlyArray<infer E>]
      ? ExtractRequirement<E> | NestedRecordRequirements<E, NestedDepth[D]>
      : [NonNullable<T>] extends [Record<string, unknown>]
        ? {
            [K in keyof NonNullable<T>]-?:
              | ExtractRequirement<NonNullable<T>[K]>
              | NestedRecordRequirements<NonNullable<T>[K], NestedDepth[D]>
          }[keyof NonNullable<T>]
        : never

type PropRequirements<Props> = {
  [K in keyof Props]-?: ExtractRequirement<Props[K]> | NestedRecordRequirements<Props[K]>
}[keyof Props]

type UnionKeys<T> = T extends unknown ? keyof T : never

type RejectExcess<Actual, Expected> = [Exclude<keyof Actual, UnionKeys<Expected>>] extends [never]
  ? unknown
  : { readonly [K in Exclude<keyof Actual, UnionKeys<Expected>>]: never }

type BridgedComponentMember<M, D extends number> = M extends ComponentType<infer CP>
  ? Exclude<M, FunctionComponent<CP>> | BridgedComponent<CP, any> | ComponentPropMarker<CP, any>
  : [D] extends [never]
    ? M
    : M extends ReactElementNode | Date | RegExp | Promise<any> | ((...args: ReadonlyArray<any>) => any)
      ? M
      : M extends object
        ? { [K in keyof M]: BridgedComponentProp<M[K], NestedDepth[D]> }
        : M

// Any component-typed slot, top-level or nested in prop objects and arrays,
// also accepts `h.component(...)`.
type BridgedComponentProp<T, D extends number = 4> =
  IsAny<T> extends true
    ? T
    : IsUnknown<T> extends true
      ? T
      : BridgedComponentMember<T, D>

type WithBridgedComponents<P> = {
  [K in keyof P]: BridgedComponentProp<P[K]>
}

type DeclaredReactProps<P> = P extends unknown
  ? Partial<WithBridgedComponents<Omit<P, "children" | "ref" | "key">>>
  : never

type AdditionalIntrinsicProps<Tag extends string> = Tag extends "$react" ? {} : Partial<IntrinsicProps>

export type ReactProps<P, Tag extends string = "$react"> = DeclaredReactProps<P> & AdditionalIntrinsicProps<Tag>

type PropValueFor<Bag, K extends string> = Bag extends unknown
  ? K extends keyof Bag
    ? Bag[K]
    : never
  : never

export type ReactEventHandler<Msg, Args extends ReadonlyArray<any>> =
  | Msg
  | ((...args: Args) => Msg | undefined)

export interface EventHelper<Msg> {
  (msg: Msg, options?: View.EventOptions | undefined): () => void
  <Args extends ReadonlyArray<any>>(
    handler: (...args: Args) => Msg | undefined,
    options?: View.EventOptions | undefined
  ): (...args: Args) => void
}

export type RenderPropValue<R = never> = [R] extends [never]
  ? ReactElementNode
  : ReactElementNode & { readonly [ComponentRequirementsSymbol]?: () => R }

export type RenderCallbackValue<Args extends ReadonlyArray<any>, R = never> = [R] extends [never]
  ? (...args: Args) => ReactElementNode
  : ((...args: Args) => ReactElementNode) & {
      readonly [ComponentRequirementsSymbol]?: () => R
    }

export interface RenderHelper<Msg> {
  <const Out extends View.Input<Msg, unknown>>(view: Out): RenderPropValue<ChildRequirements<Out>>
  <Args extends ReadonlyArray<any>, const Out extends View.Input<Msg, unknown>>(
    fn: (...args: Args) => Out
  ): RenderCallbackValue<Args, ChildRequirements<Out>>
}

export interface ComponentHelper<Host, H> {
  <Name extends string, Props, Model, CompMsg, Events, R, V extends View.Elements>(
    component: Component.Members<Name, Props, Model, CompMsg, Events, R, V, any> &
      ([Renderer.HostOf<V>] extends [Host] ? unknown : never)
  ): ComponentPropMarker<Props, R>
  <P, const Out extends View.Input<never, unknown> = never>(
    render: (h: H, props: P) => Out
  ): ComponentPropMarker<P, ChildRequirements<Out>>
}

export type VoidIntrinsicTag = keyof VoidIntrinsicElements & string

type ChildrenPropOf<P> = P extends unknown ? ("children" extends keyof P ? P["children"] : never) : never

type IterableChild<T> = T extends Iterable<infer C> ? C : never

type ChildInput<T, Msg> =
  | T
  | (AcceptsReactElement<T> extends true ? View.Content<Msg, unknown> : never)
  | (ReactNode extends T
      ? View.Input<Msg, unknown>
      : ReadonlyArray<ReactElementNode> extends NonNullable<T>
        ? ReadonlyArray<IterableChild<T> | View.Content<Msg, unknown>>
        : never)

type StaticChildren<P> = Exclude<ChildrenPropOf<P>, (...args: any[]) => any>

type ChildrenArgs<T, Msg> = ReadonlyArray<ReactElementNode> extends NonNullable<T>
  ? ReadonlyArray<ChildInput<T | IterableChild<T>, Msg>>
  : readonly [ChildInput<T, Msg>]

interface ViewChildren<P, Msg> {
  children<This, const C extends ChildrenArgs<StaticChildren<P>, Msg>>(
    this: This,
    ...inputs: C
  ): View.WithRequirements<This, View.Requirements<C[number]>>
}

type ChildrenCallbackResult<T> = T extends (...args: any[]) => infer Out ? Out : never

interface CallbackChildren<P, Msg> {
  children<This, const Out extends ChildInput<ChildrenCallbackResult<ChildrenPropOf<P>>, Msg>>(
    this: This,
    render: (...args: ChildrenCallbackArgs<NonNullable<ChildrenPropOf<P>>>) => Out
  ): View.WithRequirements<This, ChildRequirements<Out>>
}

type ChildrenMethods<P, Msg, Tag extends string = string> = Tag extends VoidIntrinsicTag
  ? {}
  : "children" extends UnionKeys<P>
    ? AcceptsReactElement<StaticChildren<P>> extends true
      ? ViewChildren<P, Msg> & (HasChildrenCallback<ChildrenPropOf<P>> extends true ? CallbackChildren<P, Msg> : {})
      : HasChildrenCallback<ChildrenPropOf<P>> extends true
        ? CallbackChildren<P, Msg>
        : { children<This>(this: This, value: ChildrenPropOf<P>): This }
    : {}

/**
 * Fluent builder for React elements and components (`h.div`, `h.input`, `h.el(View)`, `h.el("custom-tag")`).
 * Subclasses `View.ElementBuilder` so `.key()`, `.ref()`, `.onMount()`, `.forward()`,
 * `.pipe()`, and `View.Shorthand` work natively across Effect UI.
 */
export class ReactElementBuilder<
  out Msg,
  out R = never,
  in out P = {},
  out Tag extends string = string,
  in out Node = HostNodeOfProps<P>
> extends View.ElementBuilder<Msg, R, any, Node, Tag> {}

// Type-only members live on the merged interface rather than as `declare`
// class fields, which React Native's Babel preset (Flow stripping) rejects.
export interface ReactElementBuilder<
  out Msg,
  out R = never,
  in out P = {},
  out Tag extends string = string,
  in out Node = HostNodeOfProps<P>
> {
  /**
   * Phantom: keeps `ReactBuilder` through `View.WithRequirements`.
   */
  readonly "~With"?: ReactBuilder<P, Msg, R | this["~Add"], Tag, Node>

  prop<
    This,
    K extends UnionKeys<DeclaredReactProps<P>> & string,
    const V extends PropValueFor<DeclaredReactProps<P>, K>
  >(
    this: This,
    name: K,
    value: V
  ): View.WithRequirements<This, ExtractRequirement<V> | NestedRecordRequirements<V>>
  // Keep renderer-added keys separate so declared props retain contextual
  // inference for nested component callbacks.
  prop<
    This,
    K extends keyof AdditionalIntrinsicProps<Tag> & string,
    const V extends PropValueFor<ReactProps<P, Tag>, K>
  >(
    this: This,
    name: K,
    value: V
  ): View.WithRequirements<This, ExtractRequirement<V> | NestedRecordRequirements<V>>
  /** @internal Keeps `ReactElementBuilder` structurally assignable to `View.ElementBuilder`. */
  prop(name: never, value: never): this

  props<This, const Props extends ReactProps<P, Tag>>(
    this: This,
    properties: Props & RejectExcess<NoInfer<Props>, ReactProps<P, Tag>>
  ): View.WithRequirements<This, PropRequirements<Props>>
  /** @internal Keeps `ReactElementBuilder` structurally assignable to `View.ElementBuilder`. */
  props(properties: never): this

  ref(ref: RefParam<P>): this
  /** @internal Keeps `ReactElementBuilder` structurally assignable to `View.ElementBuilder`. */
  ref(ref: never): this

  onMount<This, R2 = never>(
    this: This,
    mount: Mount.Issued<Msg | Component.Noop, R2, Node, never> | undefined
  ): View.WithRequirements<This, R2>
  onMount<This>(
    this: This,
    mount: Mount.Issued<Msg | Component.Noop | View.MountHint, any, Node, never>
  ): never
}

export type ReactBuilder<
  P,
  Msg,
  R = never,
  Tag extends string = string,
  Node = HostNodeOfProps<P>
> = ReactElementBuilder<Msg, R, P, Tag, Node> & ChildrenMethods<P, Msg, Tag>

type MaybeShorthand<B> = B extends {
  readonly children: (...inputs: any) => View.WithRequirements<B, any>
}
  ? View.Shorthand<B>
  : B

export type IntrinsicBuilder<K extends string, P, Msg> = K extends VoidIntrinsicTag
  ? ReactBuilder<P, Msg, never, K>
  : "children" extends UnionKeys<P>
    ? AcceptsReactElement<ChildrenPropOf<P>> extends true
      ? MaybeShorthand<ReactBuilder<P, Msg, never, K>>
      : ReactBuilder<P, Msg, never, K>
    : ReactBuilder<P, Msg, never, K>

export type IntrinsicElementBuilder<K extends string, P, Msg> = ReactBuilder<
  P,
  Msg,
  never,
  K
>

export interface ElHelper<Msg> {
  <P>(component: ComponentType<P>): ReactBuilder<P, Msg, never, "$react">
  <K extends keyof IntrinsicElements & string>(
    tag: K
  ): IntrinsicElementBuilder<K, IntrinsicElements[K], Msg>
  <
    K extends keyof IntrinsicElements & string,
    const C extends readonly [View.Input<Msg, unknown>, ...ReadonlyArray<View.Input<Msg, unknown>>]
  >(
    tag: K,
    ...children: C
  ): ReactBuilder<IntrinsicElements[K], Msg, View.Requirements<C[number]>, K>
  (tag: string): ReactBuilder<
    Record<string, unknown> & { readonly children?: ReactNode },
    Msg,
    never,
    string
  >
  <
    const C extends readonly [View.Input<Msg, unknown>, ...ReadonlyArray<View.Input<Msg, unknown>>]
  >(
    tag: string,
    ...children: C
  ): ReactBuilder<
    Record<string, unknown> & { readonly children?: ReactNode },
    Msg,
    View.Requirements<C[number]>,
    string
  >
}

export function eventHandler<Msg>(
  msg: Msg,
  options?: View.EventOptions | undefined
): () => void
export function eventHandler<Msg, Args extends ReadonlyArray<any>>(
  handler: (...args: Args) => Msg | undefined,
  options?: View.EventOptions | undefined
): (...args: Args) => void
export function eventHandler(
  handler: unknown,
  options?: View.EventOptions | undefined
): (...args: ReadonlyArray<any>) => void {
  return { [EventSymbol]: { handler, options } } as unknown as (...args: ReadonlyArray<any>) => void
}

export function renderProp<Msg, const Out extends View.Input<Msg, unknown>>(
  view: Out
): RenderPropValue<ChildRequirements<Out>>
export function renderProp<
  Msg,
  Args extends ReadonlyArray<any>,
  const Out extends View.Input<Msg, unknown>
>(fn: (...args: Args) => Out): RenderCallbackValue<Args, ChildRequirements<Out>>
export function renderProp(value: unknown): unknown {
  if (isRenderCallback(value)) {
    return { [RenderSymbol]: { kind: "fn", fn: value } }
  }
  return { [RenderSymbol]: { kind: "view", view: value } }
}

const renderDispatchIdentity = (msg: unknown) => msg

type AnyBuilder = View.ElementBuilder<any, any, any, any>

function applyRef(builder: AnyBuilder, ref: unknown): AnyBuilder {
  if (isEffectRef(ref)) {
    return View.ElementBuilder.prototype.prop.call(
      View.ElementBuilder.prototype.ref.call(builder, ref),
      "$hasRef",
      true
    )
  }
  return ref === undefined ? builder : View.ElementBuilder.prototype.prop.call(builder, "ref", ref)
}

function withRenderCallback(
  builder: AnyBuilder,
  marker: unknown
): AnyBuilder {
  return View.ElementBuilder.prototype.on.call(
    View.ElementBuilder.prototype.prop.call(builder, "children", marker),
    "$renderDispatch",
    renderDispatchIdentity
  )
}

// Both `.children(...)` and props bags use the same child normalization.
function applyChildren(
  builder: AnyBuilder,
  inputs: ReadonlyArray<unknown>
): AnyBuilder {
  if (inputs.length === 1) {
    const only = inputs[0]
    if (only === undefined) return builder
    if (isRenderCallback(only)) {
      return withRenderCallback(builder, {
        [RenderSymbol]: {
          kind: "fn",
          fn: (...args: ReadonlyArray<unknown>) =>
            applyChildren(reactEl(Fragment) as AnyBuilder, [only(...args)])
        }
      })
    }
    if (isRenderMarker(only)) {
      const spec = only[RenderSymbol]
      return spec.kind === "fn"
        ? withRenderCallback(builder, only)
        : View.withContent(builder, [spec.view])
    }
    if (!isViewInput(only) && !hasViewContent(only)) {
      return View.ElementBuilder.prototype.prop.call(builder, "children", only)
    }
  }
  return View.withContent(builder, inputs.map(toViewInput) as ReadonlyArray<View.Input<any, any>>)
}

// Keep Effect inputs in the view tree, and carry other values through to React.
function toViewInput(input: unknown): unknown {
  if (Array.isArray(input)) return input.map(toViewInput)
  if (isViewInput(input)) return input
  if (isValidElement(input)) {
    // Any tag a React element carries is one `reactEl` can build, intrinsic or not.
    const builder = reactEl(input.type as ElementType) as AnyBuilder
    return applyReactProps(
      input.key === null ? builder : builder.key(input.key),
      input.props as Readonly<Record<string, unknown>>
    )
  }
  return View.ElementBuilder.prototype.prop.call(
    reactEl(Fragment) as AnyBuilder,
    "children",
    input
  )
}

/**
 * Applies a React props object (handling `key`, `ref`, `onMount`, `children`,
 * `h.render`, and `h.event` markers) onto an Effect UI `ElementBuilder`.
 */
function applyReactProps(
  builder: AnyBuilder,
  rawProps: Readonly<Record<string, unknown>>
): AnyBuilder {
  let current = builder
  let propNodes: Array<View.Input<any, any>> | undefined
  let hasRenderCallback = false

  // Collect static views, callbacks and events in one bounded walk. Static
  // views use host nodes; only callbacks need the dynamic dispatch handler.
  const visitProp = (value: unknown, path: string, depth = 0): void => {
    if (isRenderMarker(value)) {
      const spec = value[RenderSymbol]
      if (spec.kind === "view") {
        propNodes ??= []
        propNodes.push(
          new View.ContainerBuilder<any, any, Record<string, unknown>>("$prop")
            .key(`$prop:${path}`)
            .prop("$propName", path)
            .children(spec.view)
        )
      } else {
        hasRenderCallback = true
      }
      return
    }
    if (isEventMarker(value)) {
      const { handler, options } = value[EventSymbol]
      current = View.ElementBuilder.prototype.on.call(current, path, wrapEventHandler(handler), options)
      return
    }
    if (depth >= MAX_NESTED_PROP_DEPTH || !isNestedPropsContainer(value)) return
    for (const [key, entry] of Object.entries(value)) {
      visitProp(entry, `${path}${PROP_PATH_SEPARATOR}${key}`, depth + 1)
    }
  }

  for (const [name, value] of Object.entries(rawProps)) {
    if (name === "key") {
      if (typeof value === "string") current = current.key(value)
      continue
    }
    if (name === "ref") {
      current = applyRef(current, value)
      continue
    }
    if (name === "onMount") {
      if (Mount.isMount(value)) {
        current = View.ElementBuilder.prototype.onMount.call(current, value as any)
        current = View.ElementBuilder.prototype.prop.call(current, "$hasRef", true)
        continue
      }
      if (value === undefined) {
        continue
      }
    }
    if (name === "children") {
      current = applyChildren(current, [value])
      continue
    }
    visitProp(value, name)
    if (isEventMarker(value) || (isRenderMarker(value) && value[RenderSymbol].kind === "view")) continue
    current = View.ElementBuilder.prototype.prop.call(current, name, value)
  }

  if (hasRenderCallback) {
    current = View.ElementBuilder.prototype.on.call(
      current,
      "$renderDispatch",
      renderDispatchIdentity
    )
  }
  if (propNodes !== undefined) {
    current = View.withContent(current, propNodes)
  }
  return current
}

Object.defineProperties(ReactElementBuilder.prototype, {
  prop: {
    value(this: AnyBuilder, name: string, value: unknown) {
      return applyReactProps(this, { [name]: value })
    },
    writable: true,
    configurable: true
  },
  props: {
    value(this: AnyBuilder, properties: Readonly<Record<string, unknown>>) {
      return applyReactProps(this, properties)
    },
    writable: true,
    configurable: true
  },
  ref: {
    value(this: AnyBuilder, value: unknown) {
      return applyRef(this, value)
    },
    writable: true,
    configurable: true
  },
  onMount: {
    value(this: AnyBuilder, mount: unknown) {
      if (mount === undefined) return this
      return View.ElementBuilder.prototype.prop.call(
        View.ElementBuilder.prototype.onMount.call(this, mount as any),
        "$hasRef",
        true
      )
    },
    writable: true,
    configurable: true
  },
  children: {
    value(this: AnyBuilder, ...inputs: ReadonlyArray<unknown>) {
      return applyChildren(this, inputs)
    },
    writable: true,
    configurable: true
  }
})

export function componentProp(target: unknown): unknown {
  if (isEffectComponent(target)) {
    return { [ComponentSymbol]: { kind: "component", component: target } }
  }
  if (typeof target === "function") {
    return { [ComponentSymbol]: { kind: "render", fn: target } }
  }
  throw new Error("h.component expects a React.component or a (h, props) => view function")
}

/**
 * Creates a cached intrinsic JSX root builder that supports fluent chaining
 * (`h.div.props({ className: "..." }).children(...)`) and callable children
 * shorthand (`h.strong("bold")`, `h.div(child1, child2)`).
 */
export function createIntrinsicRoot(tag: string): unknown {
  const base = new ReactElementBuilder(tag)
  const root = (...inputs: ReadonlyArray<unknown>) => (base as any).children(...inputs)
  Object.setPrototypeOf(root, Object.getPrototypeOf(base))
  return Object.assign(root, base)
}

/**
 * Creates a fluent `ReactElementBuilder` for a React component or tag string
 * (`h.el(View)`, `h.el(Button)`, `h.el("custom-tag")`).
 */
export function reactEl(
  type: ElementType,
  ...children: ReadonlyArray<unknown>
): unknown {
  const builder: any =
    typeof type === "string"
      ? new ReactElementBuilder(type)
      : View.ElementBuilder.prototype.prop.call(
          new ReactElementBuilder("$react"),
          "$component",
          type
        )
  return children.length === 0 ? builder : builder.children(...children)
}
