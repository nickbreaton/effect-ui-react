import type * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import { act as reactAct } from "react"

/**
 * React's `act`, which also accepts a callback returning an Effect. The
 * renders the callback causes are committed by the time it is done:
 *
 * ```ts
 * yield* act(() => root.render(element))
 * yield* act(() => saveWithPromise())
 * yield* act(() => saveWithEffect())
 * ```
 *
 * Each run calls the callback inside React's act and waits for its updates.
 * Thrown errors and Promise rejections become defects. Returned Effects
 * retain their services and typed failures.
 */
export function act<A = never, E = never, R = never>(callback: () => Effect.Effect<A, E, R>): Effect.Effect<A, E, R>
export function act<A>(callback: () => PromiseLike<A>): Effect.Effect<A>
export function act<A>(callback: () => A): Effect.Effect<A>
export function act(callback: () => unknown): Effect.Effect<unknown, unknown, unknown> {
  return Effect.contextWith((context: Context.Context<unknown>) =>
    Effect.flatten(Effect.promise(async (signal) => {
      const restore = setActEnvironment()
      try {
        return await reactAct(async () => {
          const result = callback()
          return Effect.isEffect(result)
            ? Effect.runPromiseExitWith(context)(result, { signal })
            : Exit.succeed(await result)
        })
      } finally {
        restore()
      }
    }))
  )
}

/** React only accepts `act` while this global is set. Returns a function that puts the caller's value back. */
const setActEnvironment = (): () => void => {
  const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean | undefined }
  const previous = environment.IS_REACT_ACT_ENVIRONMENT
  environment.IS_REACT_ACT_ENVIRONMENT = true
  return () => {
    environment.IS_REACT_ACT_ENVIRONMENT = previous
  }
}
