import type * as Component from "effect/ui/Component"
import type * as Renderer from "effect/ui/Renderer"
import type * as View from "effect/ui/View"
import type * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import type * as Scope from "effect/Scope"
import type { ComponentType } from "react"
import type * as React from "./React.js"
import {
  makeInternalHost,
  makeToReactComponent,
  mountWithRenderEffect,
  Provider,
  type EmbeddedProps,
  type MountOptions,
  type ProviderProps,
  type ReactRoot,
  type Render,
  type ToReactComponentOptions
} from "./internal/host.js"

export { Provider }

export type {
  EmbeddedProps,
  MountOptions,
  ProviderProps,
  ReactRoot,
  Render,
  ToReactComponentOptions
}

/**
 * Mounts a component tree for the life of the current `Scope`, hands its root
 * React element to `render`, and registers any returned cleanup function on the
 * `Scope`. Returns the mounted `Renderer.Root`.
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
  render: Render,
  options?: MountOptions<V, RF, Events>
): Effect.Effect<
  Renderer.Root<Model, Msg, Props>,
  never,
  Exclude<R | RF | RP, React.Host> | Scope.Scope
> {
  return mountWithRenderEffect(component, props, () => makeInternalHost(), render, options)
}

/**
 * A Layer that mounts a component tree for as long as the Layer is built,
 * handing its root React element to `render` and calling any returned cleanup
 * function when the Layer closes.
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
  render: Render,
  options?: MountOptions<V, RF, Events>
): Layer.Layer<never, never, Exclude<R | RF | RP, React.Host>> {
  return Layer.effectDiscard(mountEffect(component, props, render, options))
}

/**
 * Turns `component` into a React component a React host or existing React app
 * renders directly (inside a `<Suspense>` when `layer` is asynchronous).
 *
 * `key` names an instance's tree, from its props or not (`() => "sidebar"`).
 * Give instances rendered at the same time different keys. A render that
 * suspends before React first commits the instance loses its state, so its
 * retries find the tree they started by this key. It is also the root's key,
 * and an instance keeps the key it first rendered with; change React's `key`
 * to start a new tree.
 *
 * Each rendered instance starts its own Effect tree with the services `layer`
 * builds, suspends while they build and the tree mounts, and releases
 * everything when React unmounts it. Rendered in a transition, the transition
 * waits for the tree. React props become the component's props, and new props
 * reach the running tree without remounting it. A failed mount throws to the
 * nearest error boundary.
 *
 * Server rendering always shows the nearest `<Suspense>` fallback, and the
 * client renders the tree.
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
  key: (props: EmbeddedProps<Props>) => string,
  layer: Layer.Layer<Exclude<R | RF, React.Host>, E>,
  options?: ToReactComponentOptions<V, RF, Events>
): ComponentType<EmbeddedProps<Props>> {
  return makeToReactComponent(component, key, layer, options, () => makeInternalHost())
}
