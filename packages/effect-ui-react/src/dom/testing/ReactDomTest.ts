import type * as Component from "effect/ui/Component"
import type * as View from "effect/ui/View"
import * as Effect from "effect/Effect"
import * as Scope from "effect/Scope"
import type * as Renderer from "effect/ui/Renderer"
import type * as React from "../../React"
import { act } from "../../testing/act"
import * as ReactDomHost from "../ReactDomHost"

export interface MountedApp<out Model, in Msg, in Props = never> {
  readonly root: Renderer.Root<Model, Msg, Props>
  readonly container: HTMLElement
  readonly settle: Effect.Effect<void>
}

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
      Effect.sync(() => {
        if (typeof document === "undefined") {
          throw new Error("ReactDomTest needs a DOM. With Vitest, start the file with `// @vitest-environment happy-dom`.")
        }
        return document.body.appendChild(document.createElement("div"))
      }),
      (element) => Effect.sync(() => element.remove())
    )
    // Unmounts in `act` too, which a finalizer of the test's own scope wouldn't.
    const scope = yield* Effect.acquireRelease(
      Scope.make(),
      (scope, exit) => act(() => Scope.close(scope, exit))
    )
    const root = yield* act(() => ReactDomHost.mountEffect(component, props, container).pipe(Scope.provide(scope)))
    return { root, container, settle }
  })

// Yielding lets Effect UI flush, and leaving `act` commits what it flushed.
const settle = act(() => Effect.yieldNow)
