import type * as Component from "effect/ui/Component"
import * as Mount from "effect/ui/Mount"
import type * as Renderer from "effect/ui/Renderer"
import * as View from "effect/ui/View"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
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
import type { IntrinsicProps, IntrinsicElements, VoidIntrinsicElements } from "../Intrinsics"
import {
  ComponentRequirementsSymbol,
  ComponentSymbol,
  EventSymbol,
  MAX_NESTED_PROP_DEPTH,
  PROP_PATH_SEPARATOR,
  RenderSymbol,
  isComponentMarker,
  isEffectComponent,
  isEventMarker,
  isNestedPropsContainer,
  isRenderMarker,
  withRenderHandler,
  type BridgedComponent,
  type ComponentPropMarker
} from "./react-component-bridge"

const isEffectRef = (value: unknown): value is Renderer.Ref<unknown> =>
  Predicate.isObject(value) &&
  Predicate.isString(value.name) &&
  Predicate.isString(value.key) &&
  Predicate.isFunction(value.at)

function isRenderCallback(
  value: unknown
): value is (...args: ReadonlyArray<unknown>) => unknown {
  return Predicate.isFunction(value) && !View.isElementBuilder(value)
}

function isViewNode(value: unknown): value is View.Node<any, any> {
  if (!Predicate.isObject(value)) return false
  const tag = value._tag
  return tag === "Element" || tag === "Text" || tag === "Child" || tag === "Outlet"
}

function isViewContent(value: unknown): value is View.Content<any, any> {
  return View.isElementBuilder(value) || isViewNode(value)
}

const ARRAY_ALL_VALID = 1
const ARRAY_HAS_VIEW = 2

function inspectArrayChildren(items: ReadonlyArray<unknown>): number {
  let flags = ARRAY_ALL_VALID
  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    if (Predicate.isString(item) || item === false || Predicate.isNullish(item)) {
      continue
    }
    if (isViewContent(item)) {
      flags |= ARRAY_HAS_VIEW
      continue
    }
    if (Array.isArray(item)) {
      const nested = inspectArrayChildren(item)
      if ((nested & ARRAY_ALL_VALID) === 0) flags &= ~ARRAY_ALL_VALID
      if ((nested & ARRAY_HAS_VIEW) !== 0) flags |= ARRAY_HAS_VIEW
      continue
    }
    flags &= ~ARRAY_ALL_VALID
  }
  return flags
}

function isSimpleViewInput(value: unknown): boolean {
  return (
    Predicate.isString(value) ||
    value === false ||
    Predicate.isNullish(value) ||
    isViewContent(value)
  )
}

function wrapEventHandler(handler: unknown): View.Handler<any, any> {
  return Predicate.isFunction(handler)
    ? (args: unknown) =>
        (handler as (...args: ReadonlyArray<unknown>) => unknown)(
          ...(Array.isArray(args) ? args : [args])
        )
    : handler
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

// What a component's `ref` prop hands out, or `never` when it takes no ref.
type RefTargetOf<P> = P extends unknown
  ? "ref" extends keyof P
    ? ExtractRefTarget<P["ref"]>
    : never
  : never

// An Effect UI ref, or `never` when the component takes no ref: `any` would
// otherwise match, whatever the target.
type EffectRefOf<P, N> = P extends unknown
  ? "ref" extends keyof P
    ? [NonNullable<P["ref"]>] extends [ReactRef<any>] ? Renderer.Ref<N> : never
    : never
  : never

type ReactRefOf<P> = P extends unknown
  ? "ref" extends keyof P
    ? NonNullable<P["ref"]>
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

/** A string no caller has, named for the type error it shows. */
type UsePropsInstead = string & { readonly "~UsePropsInstead": never }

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

  // Inherited setters that bypass React's typed props: their parameters make
  // every call a type error. `attr` can't take `never` like the others, because
  // `View.WithRequirements` and `View.Part` read the builder's chain type by
  // matching `attr` against `(...args: any) => infer Chain`.
  /**
   * @example
   * ```ts
   * h.div.attr("id", "label") // type error
   * h.div.prop("id", "label")
   * ```
   *
   * @deprecated Not supported by `effect-ui-react`. Use `.prop()` instead.
   */
  attr(name: UsePropsInstead, value: UsePropsInstead): this
  /**
   * @example
   * ```ts
   * h.label.attrs({ id: "name", for: "field" }) // type error
   * h.label.props({ id: "name", htmlFor: "field" })
   * ```
   *
   * @deprecated Not supported by `effect-ui-react`. Use `.props()` instead.
   */
  attrs(attributes: never): this
  /**
   * @example
   * ```ts
   * h.button.on("click", Message.Saved()) // type error
   * h.button.prop("onClick", h.event(Message.Saved()))
   * ```
   *
   * @deprecated Not supported by `effect-ui-react`. Use `.prop()` with `h.event` instead, or `React.event` in `parts`.
   */
  on(event: never, handler: never, options?: never): this

  /** @internal Keeps `ReactElementBuilder` structurally assignable to `View.ElementBuilder`. */
  ref(ref: never): this
  // `N` may be more specific than the declared target: libraries often type
  // `ref` as `Ref<HTMLElement>` whatever element they render. Last, since
  // TypeScript reports a mismatch against the last overload.
  ref<N extends RefTargetOf<P>>(ref: ReactRefOf<P> | EffectRefOf<P, N>): this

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
  return { [EventSymbol]: true, handler, options } as unknown as (...args: ReadonlyArray<any>) => void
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

type AnyBuilder = View.ElementBuilder<any, any, any, any>

const baseProto = View.ElementBuilder.prototype
const emptyElementProps = new View.ElementBuilder("").elementProps

function applyRef(builder: AnyBuilder, ref: unknown): AnyBuilder {
  if (isEffectRef(ref)) {
    return baseProto.prop.call(baseProto.ref.call(builder, ref), "$hasRef", true)
  }
  return ref === undefined ? builder : baseProto.prop.call(builder, "ref", ref)
}

function applyOnMount(builder: AnyBuilder, mount: unknown): AnyBuilder {
  if (mount === undefined) return builder
  return baseProto.prop.call(baseProto.onMount.call(builder, mount as any), "$hasRef", true)
}

// Tells the view's boundary that React may mount an Effect component from here.
const applyHasComponent = (builder: AnyBuilder): AnyBuilder => baseProto.prop.call(builder, "$hasComponent", true)

const withRenderCallback = (builder: AnyBuilder, marker: unknown): AnyBuilder =>
  withRenderHandler(baseProto.prop.call(builder, "children", marker))

// Both `.children(...)` and props bags use the same child normalization.
function applyChildren(
  builder: AnyBuilder,
  inputs: ReadonlyArray<unknown>
): AnyBuilder {
  const count = inputs.length
  if (count === 1) {
    const only = inputs[0]
    if (only === undefined) return builder
    if (isSimpleViewInput(only)) {
      return View.withContent(builder, inputs as ReadonlyArray<View.Input<any, any>>)
    }
    if (Array.isArray(only)) {
      const flags = inspectArrayChildren(only)
      if ((flags & ARRAY_ALL_VALID) !== 0) {
        return View.withContent(builder, inputs as ReadonlyArray<View.Input<any, any>>)
      }
      if ((flags & ARRAY_HAS_VIEW) === 0) {
        return baseProto.prop.call(builder, "children", only)
      }
      return View.withContent(builder, [toViewInput(only) as View.Input<any, any>])
    }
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
    return baseProto.prop.call(builder, "children", only)
  }
  let converted: Array<unknown> | undefined
  for (let i = 0; i < count; i++) {
    const item = inputs[i]
    if (isSimpleViewInput(item)) {
      if (converted !== undefined) converted[i] = item
      continue
    }
    if (Array.isArray(item) && (inspectArrayChildren(item) & ARRAY_ALL_VALID) !== 0) {
      if (converted !== undefined) converted[i] = item
      continue
    }
    if (converted === undefined) {
      converted = inputs.slice()
    }
    converted[i] = toViewInput(item)
  }
  return View.withContent(builder, (converted ?? inputs) as ReadonlyArray<View.Input<any, any>>)
}

// Keep Effect inputs in the view tree, and carry other values through to React.
function toViewInput(input: unknown): unknown {
  if (isSimpleViewInput(input)) return input
  if (Array.isArray(input)) {
    if ((inspectArrayChildren(input) & ARRAY_ALL_VALID) !== 0) return input
    const out = new Array<unknown>(input.length)
    for (let i = 0; i < input.length; i++) out[i] = toViewInput(input[i])
    return out
  }
  if (isValidElement(input)) {
    // Any tag a React element carries is one `reactEl` can build, intrinsic or not.
    const builder = reactEl(input.type as ElementType) as AnyBuilder
    return applyReactProps(
      input.key === null ? builder : builder.key(input.key),
      input.props as Readonly<Record<string, unknown>>
    )
  }
  return baseProto.prop.call(reactEl(Fragment) as AnyBuilder, "children", input)
}

function makePropNode(path: string, view: View.Input<any, any>): View.Input<any, any> {
  return new View.ContainerBuilder<any, any, Record<string, unknown>>("$prop")
    .key(`$prop:${path}`)
    .prop("$propName", path)
    .children(view)
}

interface NestedPropCollector {
  current: AnyBuilder
  propNodes: Array<View.Input<any, any>> | undefined
  hasRenderCallback: boolean
  hasComponent: boolean
}

const makeCollector = (current: AnyBuilder): NestedPropCollector => ({
  current,
  propNodes: undefined,
  hasRenderCallback: false,
  hasComponent: false
})

function applyCollected(collector: NestedPropCollector): AnyBuilder {
  let current = collector.current
  if (collector.hasRenderCallback) current = withRenderHandler(current)
  if (collector.hasComponent) current = applyHasComponent(current)
  return collector.propNodes === undefined ? current : View.withContent(current, collector.propNodes)
}

function collectNestedPropMarkers(
  collector: NestedPropCollector,
  value: unknown,
  path: string,
  depth: number
): void {
  if (!Predicate.isObjectOrArray(value)) return
  if (isRenderMarker(value)) {
    const spec = value[RenderSymbol]
    if (spec.kind === "view") {
      ;(collector.propNodes ??= []).push(makePropNode(path, spec.view))
    } else {
      collector.hasRenderCallback = true
    }
    return
  }
  if (isEventMarker(value)) {
    collector.current = baseProto.on.call(
      collector.current,
      path,
      wrapEventHandler(value.handler),
      value.options
    )
    return
  }
  if (isComponentMarker(value)) {
    collector.hasComponent = true
    return
  }
  if (depth >= MAX_NESTED_PROP_DEPTH || !isNestedPropsContainer(value)) return
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      collectNestedPropMarkers(collector, value[i], `${path}${PROP_PATH_SEPARATOR}${i}`, depth + 1)
    }
    return
  }
  const record = value as Record<string, unknown>
  for (const key in record) {
    if (Object.hasOwn(record, key)) {
      collectNestedPropMarkers(collector, record[key], `${path}${PROP_PATH_SEPARATOR}${key}`, depth + 1)
    }
  }
}

/**
 * Applies a single React prop without allocating a temporary props bag.
 */
function applyReactProp(builder: AnyBuilder, name: string, value: unknown): AnyBuilder {
  switch (name) {
    case "key":
      return Predicate.isString(value) ? builder.key(value) : builder
    case "ref":
      return applyRef(builder, value)
    case "onMount":
      if (value === undefined || Mount.isMount(value)) {
        return applyOnMount(builder, value)
      }
      break
    case "children":
      return applyChildren(builder, [value])
  }
  if (!Predicate.isObjectOrArray(value)) {
    return baseProto.prop.call(builder, name, value)
  }
  if (isEventMarker(value)) {
    return baseProto.on.call(builder, name, wrapEventHandler(value.handler), value.options)
  }
  if (isRenderMarker(value)) {
    const spec = value[RenderSymbol]
    if (spec.kind === "view") {
      return View.withContent(builder, [makePropNode(name, spec.view)])
    }
    return withRenderHandler(baseProto.prop.call(builder, name, value))
  }
  if (isComponentMarker(value)) {
    return applyHasComponent(baseProto.prop.call(builder, name, value))
  }
  if (!isNestedPropsContainer(value)) {
    return baseProto.prop.call(builder, name, value)
  }
  const collector = makeCollector(builder)
  collectNestedPropMarkers(collector, value, name, 0)
  collector.current = baseProto.prop.call(collector.current, name, value)
  return applyCollected(collector)
}

/**
 * Applies a React props object (handling `key`, `ref`, `onMount`, `children`,
 * `h.render`, and `h.event` markers) onto an Effect UI `ElementBuilder`.
 */
function applyReactProps(
  builder: AnyBuilder,
  rawProps: Readonly<Record<string, unknown>>
): AnyBuilder {
  const collector = makeCollector(builder)
  let nextProps: Record<string, unknown> | undefined

  const flushProps = () => {
    if (nextProps === undefined) return
    collector.current = View.withFields(collector.current, { elementProps: nextProps })
    nextProps = undefined
  }

  for (const name in rawProps) {
    if (!Object.hasOwn(rawProps, name)) continue
    const value = rawProps[name]
    switch (name) {
      case "key":
        if (Predicate.isString(value)) collector.current = collector.current.key(value)
        continue
      case "ref":
        flushProps()
        collector.current = applyRef(collector.current, value)
        continue
      case "onMount":
        if (value === undefined || Mount.isMount(value)) {
          flushProps()
          collector.current = applyOnMount(collector.current, value)
          continue
        }
        break
      case "children":
        flushProps()
        collector.current = applyChildren(collector.current, [value])
        continue
    }
    if (Predicate.isObjectOrArray(value)) {
      if (isEventMarker(value)) {
        collector.current = baseProto.on.call(
          collector.current,
          name,
          wrapEventHandler(value.handler),
          value.options
        )
        continue
      }
      if (isRenderMarker(value)) {
        const spec = value[RenderSymbol]
        if (spec.kind === "view") {
          ;(collector.propNodes ??= []).push(makePropNode(name, spec.view))
          continue
        }
        collector.hasRenderCallback = true
      } else if (isComponentMarker(value)) {
        collector.hasComponent = true
      } else if (isNestedPropsContainer(value)) {
        collectNestedPropMarkers(collector, value, name, 0)
      }
    }
    nextProps ??= collector.current.elementProps === emptyElementProps
      ? {}
      : { ...collector.current.elementProps }
    Record.assignProperty(nextProps, name, value)
  }

  flushProps()
  return applyCollected(collector)
}

Object.defineProperties(ReactElementBuilder.prototype, {
  prop: {
    value(this: AnyBuilder, name: string, value: unknown) {
      return applyReactProp(this, name, value)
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
      return applyOnMount(this, mount)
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
export const createIntrinsicRoot = (tag: string): unknown =>
  View.shorthand(new ReactElementBuilder(tag) as any)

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
      : baseProto.prop.call(new ReactElementBuilder("$react"), "$component", type)
  return children.length === 0 ? builder : builder.children(...children)
}
