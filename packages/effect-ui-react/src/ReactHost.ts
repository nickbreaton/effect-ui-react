import type * as Component from "effect/ui/Component"
import type * as Renderer from "effect/ui/Renderer"
import type * as View from "effect/ui/View"
import type * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import type * as Scope from "effect/Scope"
import type { ComponentType } from "react"
import type * as React from "./React.js"
import {
  getInternalHost,
  makeInternalHost,
  makeToReactComponent,
  mountInternalEffect,
  RootTypeId,
  type EmbeddedProps,
  type MountOptions,
  type ReactRoot,
  type Root,
  type RootOptions,
  type RootProps,
  type ToReactComponentOptions
} from "./internal/host.js"

export {
  RootTypeId,
  type EmbeddedProps,
  type MountOptions,
  type ReactRoot,
  type Root,
  type RootOptions,
  type RootProps,
  type ToReactComponentOptions
}

/**
 * Creates a renderer-agnostic React root component to pass to a React renderer
 * (such as Expo, Raycast, or NitroUI) and mount an Effect UI component tree into
 * with `mount` or `mountEffect`.
 */
export function makeRoot(options?: RootOptions): Root {
  return makeInternalHost(options).Root
}

/** Mounts a component tree into `root` for the life of the current `Scope`, returning its `Renderer.Root`. */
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
  root: Root,
  options?: MountOptions<V, RF, Events>
): Effect.Effect<
  Renderer.Root<Model, Msg, Props>,
  never,
  Exclude<R | RF | RP, React.Host> | Scope.Scope
> {
  return mountInternalEffect(component, props, getInternalHost(root), options)
}

/** A Layer that mounts a component tree into `root` for as long as the Layer is built. */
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
  root: Root,
  options?: MountOptions<V, RF, Events>
): Layer.Layer<never, never, Exclude<R | RF | RP, React.Host>> {
  return Layer.effectDiscard(mountEffect(component, props, root, options))
}

/**
 * Turns `component` into a React component an existing React app renders
 * anywhere, inside a `<Suspense>`.
 *
 * `options.key` names an instance's tree, from its props or not (`() => "sidebar"`).
 * Give instances rendered at the same time different keys. A render that
 * suspends before React first commits the instance loses its state, so its
 * retries find the tree they started by this key. It is also the root's key,
 * and an instance keeps the key it first rendered with; change React's `key`
 * to start a new tree.
 *
 * Each rendered instance starts its own Effect tree with the services
 * `options.layer` builds (optional when the component has no requirements),
 * suspends while they build and the tree mounts, and releases everything when
 * React unmounts it. Rendered in a transition, the transition waits for the
 * tree. React props become the component's props, and new props reach the
 * running tree without remounting it. A failed mount throws to the nearest
 * error boundary.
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
  E = never,
  RF = never
>(
  component: Component.Members<Name, Props, Model, Msg, Events, R, V, any> & ReactRoot<V>,
  options: ToReactComponentOptions<Props, V, R, E, RF, Events>
): ComponentType<EmbeddedProps<Props>> {
  return makeToReactComponent(component, options, () => makeInternalHost())
}
