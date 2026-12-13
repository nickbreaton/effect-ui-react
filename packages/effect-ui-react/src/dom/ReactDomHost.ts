import type * as Component from "effect/ui/Component"
import type * as Renderer from "effect/ui/Renderer"
import type * as View from "effect/ui/View"
import type * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import type * as Scope from "effect/Scope"
import { createElement, StrictMode, type ComponentType } from "react"
import { createRoot, hydrateRoot } from "react-dom/client"
import type * as React from "../React"
import type * as ReactHost from "../ReactHost"
import {
  makeToReactComponent,
  mountWithRenderEffect
} from "../internal/host"
import { makeDomHost } from "./internal/domHost"

/**
 * Passes when a root shows React elements (or is host-neutral), and otherwise
 * names the host its vocabulary needs.
 */
export type ReactRoot<V> = ReactHost.ReactRoot<V>

export type MountOptions<V extends View.Elements, RF = never, Events = unknown> = ReactHost.MountOptions<V, RF, Events>

export interface ToReactComponentOptions<V extends View.Elements, RF = never, Events = unknown, Props = never>
  extends ReactHost.ToReactComponentOptions<V, RF, Events, Props>
{
  /** Target document for caret preservation and browser services; defaults to `globalThis.document`. */
  readonly document?: Document | undefined
}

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
  return mountWithRenderEffect(
    component,
    props,
    () => makeDomHost(element.ownerDocument ?? undefined),
    (rootElement) => {
      const root = createRoot(element)
      root.render(createElement(StrictMode, null, rootElement))
      return () => root.unmount()
    },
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
 * it. Pass a stable `options.key` for concurrent instances of the same returned
 * component. React props become the component's props. Server rendering shows the nearest
 * `<Suspense>` fallback, and the client renders the tree.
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
  layer: Layer.Layer<Exclude<R | RF, React.Host>, E>,
  options?: ToReactComponentOptions<V, RF, Events, NoInfer<Props>>
): ComponentType<ReactHost.EmbeddedProps<Props>> {
  return makeToReactComponent(component, layer, options, () => makeDomHost(options?.document))
}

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
  return mountWithRenderEffect(
    component,
    props,
    () => makeDomHost(("documentElement" in element ? element : element.ownerDocument) ?? undefined),
    (rootElement) => {
      const root = hydrateRoot(element, createElement(StrictMode, null, rootElement))
      return () => root.unmount()
    },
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
