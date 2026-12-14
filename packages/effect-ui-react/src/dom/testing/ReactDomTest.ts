import type * as Component from "effect/ui/Component"
import type * as View from "effect/ui/View"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as Scope from "effect/Scope"
import type * as Renderer from "effect/ui/Renderer"
import type * as React from "../../React"
import { act } from "../../testing/act"
import * as ReactDomHost from "../ReactDomHost"

/** Handle to a component mounted in the test document. */
export interface MountedApp<out Model, in Msg, in Props = never> {
  readonly root: Renderer.Root<Model, Msg, Props>
  /** The element the component renders into, attached to `document.body`. */
  readonly container: HTMLElement
  /**
   * Waits for updates already under way to be committed. Run it after changing
   * the app from outside, as with `root.send`, `root.setProps` or
   * `TestClock.adjust`. It doesn't wait for Commands that take real time.
   */
  readonly settle: Effect.Effect<void>
}

/** A scoped mount. Plain async tests can use `await using` to own its lifetime. */
export interface Mount<Model, Msg, Props, R> extends Effect.Effect<MountedApp<Model, Msg, Props>, never, R | Scope.Scope> {
  /** Runs a mount that needs no other services. Leaving the block unmounts the app. */
  runPromise(this: Effect.Effect<MountedApp<Model, Msg, Props>, never, Scope.Scope>): Promise<MountedApp<Model, Msg, Props> & AsyncDisposable>
}

/**
 * Mounts `component` with React DOM in a new element in `document.body`, for
 * the life of the current `Scope`. The first render is committed when this
 * returns. Closing the `Scope` unmounts the component and removes the element.
 *
 * Use it with any library that acts on a document, in React's `act` (see
 * `effect-ui-react/testing`).
 *
 * ```ts
 * const app = yield* ReactDomTest.mount(Counter, {})
 * // In a plain async test instead:
 * await using mounted = await ReactDomTest.mount(Counter, {}).runPromise()
 * ```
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
): Mount<Model, Msg, Props, Exclude<R | RP, React.Host>> => {
  const effect = Effect.gen(function*() {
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

  return Object.assign(effect, { runPromise })
}

// A plain async test has no enclosing Effect scope. Transfer ownership to the
// returned handle only after mounting succeeds.
function runPromise<Model, Msg, Props>(
  this: Effect.Effect<MountedApp<Model, Msg, Props>, never, Scope.Scope>
): Promise<MountedApp<Model, Msg, Props> & AsyncDisposable> {
  const scope = Scope.makeUnsafe()
  return Effect.runPromise(this.pipe(
    Scope.provide(scope),
    Effect.onError((cause) => Scope.close(scope, Exit.failCause(cause))),
    Effect.map((app) => ({
      ...app,
      [Symbol.asyncDispose]: () => Effect.runPromise(Scope.close(scope, Exit.void))
    }))
  ))
}

// Yielding lets Effect UI flush, and leaving `act` commits what it flushed.
const settle = Effect.suspend(() => act(() => Effect.yieldNow))
