import * as Effect from "effect/Effect"
import { act as reactAct } from "react"
import { runInAct, setActEnvironment } from "../internal/testing"

/**
 * React's `act`, which also accepts a callback returning an Effect. The
 * renders the callback causes are committed by the time it is done:
 *
 * ```ts
 * act(() => root.render(element))
 * yield* act(() => saveWithPromise())
 * yield* act(() => saveWithEffect())
 * ```
 *
 * As with React's, the callback is called right away. A callback returning
 * nothing needs no `yield*`. Yield the result of one returning a Promise to
 * wait for it (a rejection is a defect), and of one returning an Effect to run
 * it.
 */
export function act<A, E, R>(callback: () => Effect.Effect<A, E, R>): Effect.Effect<A, E, R>
export function act<A>(callback: () => PromiseLike<A>): Effect.Effect<A>
export function act(callback: () => void): void
export function act(callback: () => unknown): unknown {
  const restore = setActEnvironment()
  let returned: unknown
  let committed: PromiseLike<unknown>
  try {
    committed = reactAct((): any => {
      returned = callback()
      // React warns about returned values it can't wait for, such as Effects.
      return isPromiseLike(returned) ? returned : undefined
    })
  } catch (error) {
    restore()
    throw error
  }
  if (isPromiseLike(returned)) {
    const done = (async () => {
      try {
        return await committed
      } finally {
        restore()
      }
    })()
    return Effect.promise(() => done)
  }
  restore()
  return Effect.isEffect(returned) ? runInAct(returned) : undefined
}

const isPromiseLike = (value: unknown): value is PromiseLike<unknown> =>
  typeof value === "object" && value !== null && "then" in value && typeof value.then === "function"
