import type * as Renderer from "effect/ui/Renderer"
import type * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Scope from "effect/Scope"
import { act } from "react"

/** Handle to a mounted component, whatever it renders into. */
export interface MountedApp<out Model, in Msg, in Props = never> {
  readonly root: Renderer.Root<Model, Msg, Props>
  /**
   * Waits for updates already under way to be committed. Run it after changing
   * the app from outside, as with `root.send`, `root.setProps` or
   * `TestClock.adjust`. It doesn't wait for Commands that take real time.
   */
  readonly settle: Effect.Effect<void>
}

/**
 * React only accepts `act` while `IS_REACT_ACT_ENVIRONMENT` is set. Sets it,
 * and returns a function that restores the value of the caller's test setup.
 */
export const setActEnvironment = (): () => void => {
  const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean | undefined }
  const previous = environment.IS_REACT_ACT_ENVIRONMENT
  environment.IS_REACT_ACT_ENVIRONMENT = true
  return () => {
    environment.IS_REACT_ACT_ENVIRONMENT = previous
  }
}

/** Runs `effect` inside React's `act`, so the renders it causes are committed before it returns. */
export const runInAct = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
  Effect.contextWith((context: Context.Context<R>) =>
    Effect.flatten(Effect.promise(async (signal) => {
      const restore = setActEnvironment()
      try {
        return await act(() => Effect.runPromiseExitWith(context)(effect, { signal }))
      } finally {
        restore()
      }
    }))
  )

/** Yielding lets Effect UI flush, and leaving `act` commits what it flushed. */
const settle = runInAct(Effect.yieldNow)

/** Runs a host's `mountEffect` so that both mounting and unmounting happen inside `act`. */
export const mountInAct = <Model, Msg, Props, R>(
  mountEffect: Effect.Effect<Renderer.Root<Model, Msg, Props>, never, R>
): Effect.Effect<MountedApp<Model, Msg, Props>, never, Exclude<R, Scope.Scope> | Scope.Scope> =>
  Effect.gen(function*() {
    const scope = yield* Effect.acquireRelease(
      Scope.make(),
      (scope, exit) => runInAct(Scope.close(scope, exit))
    )
    const root = yield* runInAct(mountEffect.pipe(Scope.provide(scope)))
    return { root, settle }
  })
