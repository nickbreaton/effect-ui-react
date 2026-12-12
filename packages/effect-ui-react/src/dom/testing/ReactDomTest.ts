import type * as Component from "effect/ui/Component"
import type * as Renderer from "effect/ui/Renderer"
import type * as View from "effect/ui/View"
import type * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Scope from "effect/Scope"
import { act } from "react"
import type * as React from "../../React"
import * as ReactDomHost from "../ReactDomHost"

/** Handle to a component mounted in the test document. */
export interface MountedApp<out Model, in Msg, in Props = never> {
  readonly root: Renderer.Root<Model, Msg, Props>
  /** The element the component renders into, attached to `document.body`. */
  readonly container: HTMLElement
  /**
   * Waits for updates already under way to reach the document. Run it after
   * changing the app from outside, as with `root.send`, `root.setProps` or
   * `TestClock.adjust`. It doesn't wait for Commands that take real time.
   */
  readonly settle: Effect.Effect<void>
}

/**
 * Runs `effect` inside React's `act`, so the renders it causes are committed
 * before it returns. React only accepts `act` while this global is set, so it
 * is set just for the call: the caller's test setup keeps its own value.
 */
const inAct = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
  Effect.contextWith((context: Context.Context<R>) =>
    Effect.flatten(Effect.promise(async (signal) => {
      const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean | undefined }
      const previous = environment.IS_REACT_ACT_ENVIRONMENT
      environment.IS_REACT_ACT_ENVIRONMENT = true
      try {
        return await act(() => Effect.runPromiseExitWith(context)(effect, { signal }))
      } finally {
        environment.IS_REACT_ACT_ENVIRONMENT = previous
      }
    }))
  )

/** Yielding lets Effect UI flush, and leaving `act` commits what it flushed. */
const settle = inAct(Effect.yieldNow)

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
    // The mount gets its own Scope so that unmounting also runs inside `act`.
    const scope = yield* Effect.acquireRelease(
      Scope.make(),
      (scope, exit) => inAct(Scope.close(scope, exit))
    )
    const root = yield* inAct(
      ReactDomHost.mountEffect(component, props, container).pipe(Scope.provide(scope))
    )
    return { root, container, settle }
  })
