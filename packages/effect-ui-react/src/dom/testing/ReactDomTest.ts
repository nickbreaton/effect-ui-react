import type * as Component from "effect/ui/Component"
import type * as View from "effect/ui/View"
import * as Effect from "effect/Effect"
import type * as Scope from "effect/Scope"
import { mountInAct, type MountedApp as BaseMountedApp } from "../../internal/testing"
import type * as React from "../../React"
import * as ReactDomHost from "../ReactDomHost"

/** Handle to a component mounted in the test document. */
export interface MountedApp<out Model, in Msg, in Props = never>
  extends BaseMountedApp<Model, Msg, Props>
{
  /** The element the component renders into, attached to `document.body`. */
  readonly container: HTMLElement
}

/**
 * Mounts `component` with React DOM in a new element in `document.body`, for
 * the life of the current `Scope`. The first render is committed when this
 * returns. Closing the `Scope` unmounts the component and removes the element.
 */
export const mount = <
  Name extends string,
  Props,
  Model,
  Msg,
  Events,
  R,
  V extends View.Elements,
  RP = never
>(
  component: Component.Members<Name, Props, Model, Msg, Events, R, V, any> & ReactDomHost.ReactRoot<V>,
  props: Component.PropsInput<Props, never, RP>
): Effect.Effect<
  MountedApp<Model, Msg, Props>,
  never,
  Exclude<R | RP, React.Host> | Scope.Scope
> =>
  Effect.gen(function*() {
    const container = yield* Effect.acquireRelease(
      Effect.sync(() => document.body.appendChild(document.createElement("div"))),
      (element) => Effect.sync(() => element.remove())
    )
    const app = yield* mountInAct(ReactDomHost.mountEffect(component, props, container))
    return { ...app, container }
  })
