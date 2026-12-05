import { type Component, Mount, type Renderer, View } from "effect/ui"
import { Predicate } from "effect"
import {
  isValidElement,
  type ComponentType,
  type ElementType,
  type FunctionComponent,
  type ReactElement as ReactElementNode,
  type ReactNode,
  type Ref as ReactRef
} from "react"
import type { IntrinsicElements, VoidIntrinsicElements } from "../Intrinsics.js"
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
): value is (...args: ReadonlyArray<unknown>) => View.Input<unknown, unknown> {
  return typeof value === "function" && !(value instanceof View.ElementBuilder)
}

function hasReactElement(value: unknown): boolean {
  if (isValidElement(value)) return true
  if (Array.isArray(value)) return value.some(hasReactElement)
  return false
}

// React elements, text and arrays of them: children React can take as they are.
function isPlainReactChildren(value: unknown): boolean {
  if (isValidElement(value)) return true
  if (Array.isArray(value)) return value.every(isPlainReactChildren)
  return value === null || (typeof value !== "object" && typeof value !== "function")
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

export type DataAttributes = {
  readonly [key: `data-${string}`]: unknown
}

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

export type ReactProps<P> = P extends unknown
  ? Partial<WithBridgedComponents<Omit<P, "children" | "ref" | "key">>>
  : never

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

interface ViewChildren<Msg> {
  children<This, const C extends ReadonlyArray<View.Input<Msg, unknown> | ReactElementNode>>(
    this: This,
    ...inputs: C
  ): View.WithRequirements<This, View.Requirements<C[number]>>
}

interface CallbackChildren<P, Msg> {
  children<This, const Out extends View.Input<Msg, unknown>>(
    this: This,
    render: (...args: ChildrenCallbackArgs<NonNullable<ChildrenPropOf<P>>>) => Out
  ): View.WithRequirements<This, ChildRequirements<Out>>
}

type ChildrenMethods<P, Msg, Tag extends string = string> = Tag extends VoidIntrinsicTag
  ? {}
  : "children" extends UnionKeys<P>
    ? AcceptsReactElement<ChildrenPropOf<P>> extends true
      ? ViewChildren<Msg> & (HasChildrenCallback<ChildrenPropOf<P>> extends true ? CallbackChildren<P, Msg> : {})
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
    K extends UnionKeys<ReactProps<P>> & string,
    const V extends PropValueFor<ReactProps<P>, K>
  >(
    this: This,
    name: K,
    value: V
  ): View.WithRequirements<This, ExtractRequirement<V> | NestedRecordRequirements<V>>
  /** @internal Keeps `ReactElementBuilder` structurally assignable to `View.ElementBuilder`. */
  prop(name: never, value: never): this

  props<This, const Props extends ReactProps<P>>(
    this: This,
    properties: Props & RejectExcess<NoInfer<Props>, ReactProps<P>>
  ): View.WithRequirements<This, PropRequirements<Props>>
  /** @internal Keeps `ReactElementBuilder` structurally assignable to `View.ElementBuilder`. */
  props(properties: never): this

  /**
   * Forwards a raw third-party React props object (such as Base UI's `render(props, state)` bag,
   * which may include `ref` or `children`). Prefer `.props()`, `.ref()`, `.key()`, and `.children()`
   * for direct authoring.
   */
  spread<This>(this: This, properties: object): This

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
  ? ReactBuilder<P & DataAttributes, Msg, never, K>
  : "children" extends UnionKeys<P>
    ? AcceptsReactElement<ChildrenPropOf<P>> extends true
      ? MaybeShorthand<ReactBuilder<P & DataAttributes, Msg, never, K>>
      : ReactBuilder<P & DataAttributes, Msg, never, K>
    : ReactBuilder<P & DataAttributes, Msg, never, K>

export type IntrinsicElementBuilder<K extends string, P, Msg> = ReactBuilder<
  P & DataAttributes,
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
  ): ReactBuilder<IntrinsicElements[K] & DataAttributes, Msg, View.Requirements<C[number]>, K>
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

// Markers can sit anywhere in a prop's object literals and arrays, such as
// `columnDefinitions: [{ cell: h.render((item) => ...) }]`.
function hasNestedRenderMarkers(value: unknown, depth = 0): boolean {
  if (depth >= MAX_NESTED_PROP_DEPTH || !isNestedPropsContainer(value)) return false
  for (const entry of Object.values(value)) {
    if (isRenderMarker(entry) || hasNestedRenderMarkers(entry, depth + 1)) return true
  }
  return false
}

// Event handlers can sit there too, such as
// `items: [{ onDismiss: h.event(...) }]`. Each one is registered under its
// path, and the React element gets a stable callback at that path.
function onNestedEvents(builder: AnyBuilder, value: unknown, path: string, depth = 0): AnyBuilder {
  if (depth >= MAX_NESTED_PROP_DEPTH || !isNestedPropsContainer(value)) return builder
  let current = builder
  for (const [key, entry] of Object.entries(value)) {
    const entryPath = `${path}${PROP_PATH_SEPARATOR}${key}`
    if (isEventMarker(entry)) {
      const { handler, options } = entry[EventSymbol]
      current = View.ElementBuilder.prototype.on.call(current, entryPath, wrapEventHandler(handler), options)
    } else {
      current = onNestedEvents(current, entry, entryPath, depth + 1)
    }
  }
  return current
}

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
      return withRenderCallback(builder, { [RenderSymbol]: { kind: "fn", fn: only } })
    }
    if (isRenderMarker(only)) {
      const spec = only[RenderSymbol]
      return spec.kind === "fn"
        ? withRenderCallback(builder, only)
        : View.withContent(builder, [spec.view])
    }
    if (hasReactElement(only) && isPlainReactChildren(only)) {
      return View.ElementBuilder.prototype.prop.call(builder, "children", only)
    }
  }
  return View.withContent(builder, inputs.map(liftReactElements) as ReadonlyArray<View.Input<any, any>>)
}

// A React element sitting among Effect UI views becomes a node of its own
// (same type, key and props), so the whole list converts as Effect UI content.
function liftReactElements(input: unknown): unknown {
  if (isValidElement(input)) {
    // Any tag a React element carries is one `reactEl` can build, intrinsic or not.
    const builder = reactEl(input.type as ElementType) as AnyBuilder
    return applyReactProps(
      input.key === null ? builder : builder.key(input.key),
      input.props as Readonly<Record<string, unknown>>
    )
  }
  return Array.isArray(input) ? input.map(liftReactElements) : input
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
    if (isRenderMarker(value)) {
      const spec = value[RenderSymbol]
      if (spec.kind === "view") {
        propNodes ??= []
        propNodes.push(
          new View.ContainerBuilder<any, any, Record<string, unknown>>("$prop")
            .key(`$prop:${name}`)
            .prop("$propName", name)
            .children(spec.view)
        )
        continue
      }
      hasRenderCallback = true
      current = View.ElementBuilder.prototype.prop.call(current, name, value)
      continue
    }
    if (isEventMarker(value)) {
      const { handler, options } = value[EventSymbol]
      current = View.ElementBuilder.prototype.on.call(
        current,
        name,
        wrapEventHandler(handler),
        options
      )
      continue
    }
    if (hasNestedRenderMarkers(value)) {
      hasRenderCallback = true
    }
    current = onNestedEvents(current, value, name)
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
  spread: {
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
