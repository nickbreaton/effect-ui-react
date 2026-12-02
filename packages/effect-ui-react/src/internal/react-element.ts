import { type Component, Mount, type Renderer, View } from "@effect/ui"
import { Predicate } from "effect"
import {
  isValidElement,
  type ComponentType,
  type ElementType,
  type FunctionComponent,
  type JSX,
  type ReactElement as ReactElementNode,
  type ReactNode,
  type Ref as ReactRef
} from "react"
import {
  ComponentRequirementsSymbol,
  ComponentSymbol,
  RenderSymbol,
  isEffectComponent,
  isRenderMarker,
  type BridgedComponent,
  type ComponentPropMarker
} from "./react-component-bridge"

const EventSymbol = Symbol.for("effect-ui-react/event")

interface EventMarker {
  readonly [EventSymbol]: {
    readonly handler: unknown
    readonly options?: View.EventOptions | undefined
  }
}

function isEventMarker(value: unknown): value is EventMarker {
  return Predicate.isObject(value) && EventSymbol in value
}

export function isEffectRef(value: unknown): value is Renderer.Ref<unknown> {
  return (
    Predicate.isObject(value) &&
    typeof (value as Record<string, unknown>).name === "string" &&
    typeof (value as Record<string, unknown>).key === "string" &&
    typeof (value as Record<string, unknown>).at === "function"
  )
}

export function isRenderCallback(
  value: unknown
): value is (...args: ReadonlyArray<unknown>) => View.Input<unknown, never> {
  return typeof value === "function" && !(value instanceof View.ElementBuilder)
}

function isViewNode(value: unknown): boolean {
  if (!Predicate.isObject(value)) return false
  const tag = (value as Record<string, unknown>)._tag
  return tag === "Element" || tag === "Text" || tag === "Child" || tag === "Outlet"
}

function hasReactElement(value: unknown): boolean {
  if (isValidElement(value)) return true
  if (Array.isArray(value)) return value.some(hasReactElement)
  return false
}

export function isPlainPropsObject(value: unknown): value is Record<string, unknown> {
  return (
    Predicate.isObject(value) &&
    !Array.isArray(value) &&
    !(value instanceof View.ElementBuilder) &&
    !isViewNode(value)
  )
}

export function wrapEventHandler(handler: unknown): View.Handler<any, any> {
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

export type ChildrenCallback<T, Msg> = T extends (...args: infer A) => infer Ret
  ? AcceptsReactElement<Ret> extends true
    ? (...args: A) => View.Input<Msg, unknown>
    : never
  : never

type ChildrenValue<T, Msg, C> =
  | (AcceptsReactElement<T> extends true
      ? C | ReactNode
      : [ChildrenCallback<NonNullable<T>, Msg>] extends [never]
        ? T
        : never)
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

export type RefField<P> = "ref" extends keyof P
  ? undefined extends P["ref"]
    ? { readonly ref?: RefValue<P["ref"]> | undefined }
    : { readonly ref: RefValue<P["ref"]> }
  : {}

export type RefParam<P> = "ref" extends keyof P ? RefValue<NonNullable<P["ref"]>> : never

type OnMountProp<P, Msg, MR = any> = Mount.Issued<
  Msg | Component.Noop,
  MR,
  HostNodeOfProps<P>,
  never
>

type MountField<P, Msg, MR = any> = "onMount" extends keyof P
  ? undefined extends P["onMount"]
    ? { readonly onMount?: P["onMount"] | OnMountProp<P, Msg, MR> | undefined }
    : { readonly onMount: P["onMount"] | OnMountProp<P, Msg, MR> }
  : { readonly onMount?: OnMountProp<P, Msg, MR> | undefined }

type MountRequirements<M> = [NonNullable<M>] extends [never]
  ? never
  : [NonNullable<M>] extends [Mount.Issued<any, infer R, never, never>]
    ? [unknown] extends [R]
      ? never
      : R
    : never

type MountRequirementsFromProps<Props> = "onMount" extends keyof Props
  ? MountRequirements<Props["onMount"]>
  : never

export type DataAttributes = {
  readonly [key: `data-${string}`]: unknown
}

type ChildRequirementsFromProps<Props> = "children" extends keyof Props
  ? Props["children"] extends (...args: ReadonlyArray<any>) => infer Out
    ? ChildRequirements<Out>
    : ChildRequirements<Props["children"]>
  : never

type ExtractRequirement<T> = [NonNullable<T>] extends [
  { readonly [ComponentRequirementsSymbol]?: () => infer R }
]
  ? [unknown] extends [R]
    ? never
    : R
  : never

type NestedRecordRequirements<T> = [NonNullable<T>] extends [Record<string, unknown>]
  ? [NonNullable<T>] extends [ReadonlyArray<any>]
    ? never
    : [NonNullable<T>] extends [(...args: ReadonlyArray<any>) => any]
      ? never
      : { [K in keyof NonNullable<T>]-?: ExtractRequirement<NonNullable<T>[K]> }[keyof NonNullable<T>]
  : never

type PropRequirements<Props> = {
  [K in keyof Props]-?: ExtractRequirement<Props[K]> | NestedRecordRequirements<Props[K]>
}[keyof Props]

type UnionKeys<T> = T extends unknown ? keyof T : never

type RejectExcess<Actual, Expected> = [Exclude<keyof Actual, UnionKeys<Expected>>] extends [never]
  ? unknown
  : { readonly [K in Exclude<keyof Actual, UnionKeys<Expected>>]: never }

type BridgedComponentMember<M> = M extends ComponentType<infer CP>
  ? Exclude<M, FunctionComponent<CP>> | BridgedComponent<CP, any> | ComponentPropMarker<CP, any>
  : M

type BridgedComponentProp<T> =
  IsAny<T> extends true
    ? T
    : IsUnknown<T> extends true
      ? T
      : [Extract<NonNullable<T>, ComponentType<any>>] extends [never]
        ? T
        : T extends unknown
          ? BridgedComponentMember<T>
          : never

type WithBridgedComponents<P> = {
  [K in keyof P]: BridgedComponentProp<P[K]>
}

type IntrinsicReactProps<P, Msg, C, M = undefined> = Omit<P, "children" | "ref"> &
  ChildrenField<P, Msg, C> &
  RefField<P> & {
    readonly key?: string
    readonly onMount?: M
  } & DataAttributes

export type ReactProps<P, Msg, C = View.Input<Msg, unknown>> = P extends unknown
  ? WithBridgedComponents<Omit<P, "children" | "ref" | "onMount">> &
      ChildrenField<P, Msg, C> &
      RefField<P> &
      MountField<P, Msg> & { readonly key?: string }
  : never

export type ChildRequirements<C> = [C] extends [never]
  ? never
  : [unknown] extends [View.Requirements<C>]
    ? never
    : View.Requirements<C>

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

export interface ElementHelper<Msg> {
  <
    P,
    const Props extends ReactProps<NoInfer<P>, Msg> = ReactProps<NoInfer<P>, Msg>
  >(
    component: ComponentType<P>,
    props: Props & RejectExcess<NoInfer<Props>, ReactProps<NoInfer<P>, Msg>>
  ): View.Element<
    Msg,
    ChildRequirementsFromProps<Props> | PropRequirements<Props> | MountRequirementsFromProps<Props>
  >
  <P>(
    component: ComponentType<P> & ({} extends P ? unknown : never)
  ): View.Element<Msg, never>
  <
    K extends keyof JSX.IntrinsicElements,
    const C extends View.Input<Msg, unknown> = never,
    M extends OnMountProp<JSX.IntrinsicElements[NoInfer<K>], Msg> | undefined = undefined
  >(
    type: K,
    props: IntrinsicReactProps<JSX.IntrinsicElements[NoInfer<K>], Msg, C, M>
  ): View.Element<Msg, ChildRequirements<C> | MountRequirements<M>>
  <K extends keyof JSX.IntrinsicElements>(
    type: {} extends Omit<JSX.IntrinsicElements[K], "children" | "ref" | "key"> ? K : never
  ): View.Element<Msg, never>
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

function hasNestedRenderMarkers(value: unknown): boolean {
  if (!isPlainPropsObject(value) || isValidElement(value)) return false
  for (const entry of Object.values(value)) {
    if (isRenderMarker(entry)) return true
  }
  return false
}

/**
 * Applies a React props object (handling `key`, `ref`, `onMount`, `children`,
 * `h.render`, and `h.event` markers) onto an Effect UI `ElementBuilder`.
 */
export function applyReactProps(
  builder: any,
  rawProps: Readonly<Record<string, unknown>>
): any {
  let current = builder
  let plain: Record<string, unknown> | undefined
  let propNodes: Array<View.Input<any, any>> | undefined
  let hasRenderCallback = false

  const flushPlain = () => {
    if (plain !== undefined) {
      current = View.ElementBuilder.prototype.props.call(current, plain)
      plain = undefined
    }
  }

  for (const [name, value] of Object.entries(rawProps)) {
    if (name === "key") {
      flushPlain()
      if (typeof value === "string") current = current.key(value)
      continue
    }
    if (name === "ref") {
      flushPlain()
      if (isEffectRef(value)) {
        current = View.ElementBuilder.prototype.ref.call(current, value)
        current = View.ElementBuilder.prototype.prop.call(current, "$hasRef", true)
      } else if (value !== undefined) {
        current = View.ElementBuilder.prototype.prop.call(current, "ref", value)
      }
      continue
    }
    if (name === "onMount") {
      if (Mount.isMount(value)) {
        flushPlain()
        current = View.ElementBuilder.prototype.onMount.call(current, value as any)
        current = View.ElementBuilder.prototype.prop.call(current, "$hasRef", true)
        continue
      }
      if (value === undefined) {
        continue
      }
    }
    if (name === "children") {
      flushPlain()
      if (isRenderCallback(value)) {
        hasRenderCallback = true
        current = View.ElementBuilder.prototype.prop.call(current, "children", {
          [RenderSymbol]: { kind: "fn", fn: value }
        })
      } else if (isRenderMarker(value)) {
        const spec = value[RenderSymbol]
        if (spec.kind === "fn") {
          hasRenderCallback = true
          current = View.ElementBuilder.prototype.prop.call(current, "children", value)
        } else {
          current = View.withContent(current, [spec.view])
        }
      } else if (hasReactElement(value)) {
        current = View.ElementBuilder.prototype.prop.call(current, "children", value)
      } else if (value !== undefined) {
        current = View.withContent(current, [value as View.Input<any, unknown>])
      }
      continue
    }
    if (isRenderMarker(value)) {
      const spec = value[RenderSymbol]
      if (spec.kind === "view") {
        flushPlain()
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
      plain ??= {}
      plain[name] = value
      continue
    }
    if (isEventMarker(value)) {
      flushPlain()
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
    plain ??= {}
    plain[name] = value
  }

  flushPlain()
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

export function componentProp(target: unknown): unknown {
  if (isEffectComponent(target)) {
    return { [ComponentSymbol]: { kind: "component", component: target } }
  }
  if (typeof target === "function") {
    return { [ComponentSymbol]: { kind: "render", fn: target } }
  }
  throw new Error("h.component expects a React.component or a (h, props) => view function")
}

export function reactElement<
  P,
  Msg = never,
  const Props extends ReactProps<NoInfer<P>, Msg> = ReactProps<NoInfer<P>, Msg>
>(
  component: ComponentType<P>,
  props: Props & RejectExcess<NoInfer<Props>, ReactProps<NoInfer<P>, Msg>>
): View.Element<
  Msg,
  ChildRequirementsFromProps<Props> | PropRequirements<Props> | MountRequirementsFromProps<Props>
>
export function reactElement<P>(
  component: ComponentType<P> & ({} extends P ? unknown : never)
): View.Element<never, never>
export function reactElement<
  K extends keyof JSX.IntrinsicElements,
  Msg = never,
  const C extends View.Input<Msg, unknown> = never,
  M extends OnMountProp<JSX.IntrinsicElements[NoInfer<K>], Msg> | undefined = undefined
>(
  type: K,
  props: IntrinsicReactProps<JSX.IntrinsicElements[NoInfer<K>], Msg, C, M>
): View.Element<Msg, ChildRequirements<C> | MountRequirements<M>>
export function reactElement<K extends keyof JSX.IntrinsicElements>(
  type: {} extends Omit<JSX.IntrinsicElements[K], "children" | "ref" | "key"> ? K : never
): View.Element<never, never>
export function reactElement(
  type: ElementType,
  rawProps?: Record<string, unknown>
): View.Element<any, any> {
  let builder: any =
    typeof type === "string"
      ? new View.ContainerBuilder<any, any, Record<string, unknown>>(type)
      : new View.ContainerBuilder<any, any, Record<string, unknown>>("$react").prop(
          "$component",
          type
        )

  if (rawProps !== undefined) {
    builder = applyReactProps(builder, rawProps)
  }

  return View.build(builder, [])
}
