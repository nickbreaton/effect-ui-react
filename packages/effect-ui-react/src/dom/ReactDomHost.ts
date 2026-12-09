import type * as Component from "effect/ui/Component"
import * as Renderer from "effect/ui/Renderer"
import type * as View from "effect/ui/View"
import * as BrowserHost from "effect/ui/html/BrowserHost"
import * as Html from "effect/ui/html/Html"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Predicate from "effect/Predicate"
import type * as Scope from "effect/Scope"
import { createElement, type ComponentType } from "react"
import { createRoot, hydrateRoot } from "react-dom/client"
import type * as React from "../React.js"
import * as ReactHost from "../ReactHost.js"

interface PendingSelection {
  readonly element: HTMLInputElement | HTMLTextAreaElement
  readonly value: string
  readonly start: number
  readonly end: number
  readonly direction: "forward" | "backward" | "none" | undefined
}

function isComposingEvent(value: unknown): boolean {
  if (!Predicate.isObject(value)) return false
  return (
    value.isComposing === true ||
    (Predicate.isObject(value.nativeEvent) && value.nativeEvent.isComposing === true) ||
    (Predicate.isObject(value.event) && isComposingEvent(value.event))
  )
}

const isComposingPayload = (payload: unknown): boolean =>
  Array.isArray(payload) ? payload.some(isComposingEvent) : isComposingEvent(payload)

function offsetIn(current: string, next: string, offset: number): number {
  const max = Math.min(current.length, next.length)
  let prefix = 0
  while (prefix < max && current.charCodeAt(prefix) === next.charCodeAt(prefix)) prefix++
  if (offset <= prefix) return offset
  let suffix = 0
  while (
    suffix < max - prefix &&
    current.charCodeAt(current.length - 1 - suffix) === next.charCodeAt(next.length - 1 - suffix)
  ) {
    suffix++
  }
  const fromEnd = current.length - offset
  return fromEnd <= suffix ? next.length - fromEnd : Math.min(offset, next.length - suffix)
}

function createCaretPreserver(doc: Document | undefined) {
  let pending: PendingSelection | undefined

  function capture(payload: unknown) {
    if (doc === undefined || isComposingPayload(payload)) return
    const active = doc.activeElement
    if (!(active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement)) return
    if (active.selectionStart === null || active.selectionEnd === null) return
    pending = {
      element: active,
      value: active.value,
      start: active.selectionStart,
      end: active.selectionEnd,
      direction: active.selectionDirection ?? undefined
    }
  }

  function restore() {
    const saved = pending
    if (saved === undefined) return
    pending = undefined
    const target = saved.element
    if (!target.isConnected || doc?.activeElement !== target) return
    if (target.value === "") return
    const start = offsetIn(saved.value, target.value, saved.start)
    const end = offsetIn(saved.value, target.value, saved.end)
    if (target.selectionStart !== start || target.selectionEnd !== end) {
      target.setSelectionRange(start, end, saved.direction)
    }
  }

  return { capture, restore }
}

/**
 * Passes when a root shows React elements (or is host-neutral), and otherwise
 * names the host its vocabulary needs.
 */
export type ReactRoot<V> = ReactHost.ReactRoot<V>

export interface Options extends ReactHost.Options {
  /** Target document for caret preservation and browser services; defaults to `globalThis.document`. */
  readonly document?: Document | undefined
}

export type MountOptions<V extends View.Elements, RF = never, Events = unknown> = ReactHost.MountOptions<V, RF, Events>

export interface Instance extends ReactHost.Instance {
  /** Mounts the React subscription root into `element` and returns its unmount cleanup function. */
  readonly renderInto: (element: Element | DocumentFragment) => () => void
  /**
   * Hydrates server-rendered markup in `element` with the React subscription
   * root and returns its unmount cleanup function. The tree must already be
   * mounted with the same props the server rendered with.
   */
  readonly hydrateInto: (element: Element | Document) => () => void
}

/**
 * Builds the scoped browser document services (GlobalEvents, AnimationFrames,
 * MediaQueries, Files, Images, Visibility, Connectivity) without leaking
 * `BrowserHost`'s `Renderer` or `Html.Host`.
 */
function browserServicesLayer(doc: Document | undefined): Layer.Layer<never> {
  if (doc === undefined) return Layer.empty
  // INTERNAL EFFECT UI API: Builds `BrowserHost.layer` and omits `Renderer` and
  // `Html.Host` to harvest the unexported browser `documentServices` it bundles
  // outside its declared type. Needed because `effect/ui/html` does not export a
  // standalone document-services layer.
  return Layer.effectContext(
    Effect.map(Layer.build(BrowserHost.layer({ document: doc })), (context) =>
      Context.omit(Renderer.Renderer, Html.Host)(context) as Context.Context<never>
    )
  )
}

/**
 * Creates a DOM-backed React host instance layered over `ReactHost.makeHost`,
 * adding `react-dom/client` mounting, controlled input caret restoration,
 * and scoped browser document services.
 */
export function makeHost(options?: Options): Instance {
  const doc = options?.document ?? (typeof document !== "undefined" ? document : undefined)
  const caret = createCaretPreserver(doc)

  const base = ReactHost.makeHost({
    ...options,
    onBeforeDispatch: (payload) => {
      caret.capture(payload)
      options?.onBeforeDispatch?.(payload)
    },
    onAfterCommit: () => {
      caret.restore()
      options?.onAfterCommit?.()
    }
  })

  const rawLayer = Layer.mergeAll(browserServicesLayer(doc), base.layer)
  const layer = Layer.effectContext(
    Effect.gen(function* () {
      const built = yield* Layer.build(rawLayer)
      base.setContext(Context.merge(yield* Effect.context<never>(), built))
      return built
    })
  )

  function renderInto(element: Element | DocumentFragment): () => void {
    const root = createRoot(element)
    root.render(createElement(base.Root))
    return () => root.unmount()
  }

  function hydrateInto(element: Element | Document): () => void {
    const root = hydrateRoot(element, createElement(base.Root))
    return () => root.unmount()
  }

  return {
    ...base,
    layer,
    renderInto,
    hydrateInto
  }
}

const attachDom = Effect.fnUntraced(function* <
  Name extends string,
  Props,
  Model,
  Msg,
  Events,
  R,
  V extends View.Elements,
  RF = never,
  RP = never
>(
  component: Component.Members<Name, Props, Model, Msg, Events, R, V, any> & ReactRoot<V>,
  props: Component.PropsInput<Props, never, RP>,
  doc: Document | null | undefined,
  attach: (renderer: Instance) => () => void,
  options?: MountOptions<V, RF, Events>
): Effect.fn.Return<
  Renderer.Root<Model, Msg, Props>,
  never,
  Exclude<R | RF | RP, React.Host> | Scope.Scope
> {
  const renderer = makeHost({ document: doc ?? undefined })
  const root = yield* ReactHost.mountEffect(component, props, renderer, options)
  const unmount = attach(renderer)
  yield* Effect.addFinalizer(() => Effect.sync(unmount))
  return root
})

/**
 * Mounts a React Effect UI component tree into `element` for the life of the
 * current `Scope`, returning its `Renderer.Root`.
 */
export function mountEffect<
  Name extends string,
  Props,
  Model,
  Msg,
  Events,
  R,
  V extends View.Elements,
  RF = never,
  RP = never
>(
  component: Component.Members<Name, Props, Model, Msg, Events, R, V, any> & ReactRoot<V>,
  props: Component.PropsInput<Props, never, RP>,
  element: Element | DocumentFragment,
  options?: MountOptions<V, RF, Events>
): Effect.Effect<
  Renderer.Root<Model, Msg, Props>,
  never,
  Exclude<R | RF | RP, React.Host> | Scope.Scope
> {
  return attachDom(
    component,
    props,
    element.ownerDocument,
    (renderer) => renderer.renderInto(element),
    options
  )
}

/**
 * A Layer that mounts a React Effect UI component tree into `element` for as
 * long as the Layer is built.
 */
export function mount<
  Name extends string,
  Props,
  Model,
  Msg,
  Events,
  R,
  V extends View.Elements,
  RF = never,
  RP = never
>(
  component: Component.Members<Name, Props, Model, Msg, Events, R, V, any> & ReactRoot<V>,
  props: Component.PropsInput<Props, never, RP>,
  element: Element | DocumentFragment,
  options?: MountOptions<V, RF, Events>
): Layer.Layer<never, never, Exclude<R | RF | RP, React.Host>> {
  return Layer.effectDiscard(mountEffect(component, props, element, options))
}

/**
 * Turns `component` into a React component an existing React app renders
 * anywhere, inside a `<Suspense>`. Each rendered instance starts its own Effect
 * tree, with browser services and the services `layer` builds, suspends while
 * they build and the tree mounts, and releases everything when React unmounts
 * it. `key` names each instance's tree; see `ReactHost.toReactComponent`. React props
 * become the component's props. Server rendering always shows
 * the nearest `<Suspense>` fallback, and the client renders the tree.
 */
export function toReactComponent<
  Name extends string,
  Props,
  Model,
  Msg,
  Events,
  R,
  V extends View.Elements,
  E,
  RF = never
>(
  component: Component.Members<Name, Props, Model, Msg, Events, R, V, any> & ReactRoot<V>,
  key: (props: ReactHost.EmbeddedProps<Props>) => string,
  layer: Layer.Layer<Exclude<R | RF, React.Host>, E>,
  options?: Omit<ReactHost.ToReactComponentOptions<V, RF, Events>, "makeHost">
): ComponentType<ReactHost.EmbeddedProps<Props>> {
  return ReactHost.toReactComponent(component, key, layer, { ...options, makeHost: () => makeHost() })
}

/** @deprecated Use `toReactComponent` instead. */
export const make = toReactComponent

/**
 * Like `mountEffect`, but hydrates markup that `effect-ui-react/dom/server`
 * rendered into `element` instead of replacing it. Pass the same props the
 * server used so the first client render matches the server HTML.
 */
export function hydrateEffect<
  Name extends string,
  Props,
  Model,
  Msg,
  Events,
  R,
  V extends View.Elements,
  RF = never,
  RP = never
>(
  component: Component.Members<Name, Props, Model, Msg, Events, R, V, any> & ReactRoot<V>,
  props: Component.PropsInput<Props, never, RP>,
  element: Element | Document,
  options?: MountOptions<V, RF, Events>
): Effect.Effect<
  Renderer.Root<Model, Msg, Props>,
  never,
  Exclude<R | RF | RP, React.Host> | Scope.Scope
> {
  return attachDom(
    component,
    props,
    "documentElement" in element ? element : element.ownerDocument,
    (renderer) => renderer.hydrateInto(element),
    options
  )
}

/**
 * A Layer that hydrates server-rendered markup in `element` for as long as the
 * Layer is built. See `hydrateEffect`.
 */
export function hydrate<
  Name extends string,
  Props,
  Model,
  Msg,
  Events,
  R,
  V extends View.Elements,
  RF = never,
  RP = never
>(
  component: Component.Members<Name, Props, Model, Msg, Events, R, V, any> & ReactRoot<V>,
  props: Component.PropsInput<Props, never, RP>,
  element: Element | Document,
  options?: MountOptions<V, RF, Events>
): Layer.Layer<never, never, Exclude<R | RF | RP, React.Host>> {
  return Layer.effectDiscard(hydrateEffect(component, props, element, options))
}
