import * as Effect from "effect/Effect"
import { act as reactAct } from "react"
import { acquireActEnvironment } from "./actEnvironment"

export function act<A = never, E = never, R = never>(callback: () => Effect.Effect<A, E, R>): Effect.Effect<A, E, R>
export function act<A>(callback: () => PromiseLike<A>): Effect.Effect<A>
export function act<A>(callback: () => A): Effect.Effect<A>
export function act(callback: () => unknown): Effect.Effect<unknown, unknown, unknown> {
  return Effect.acquireUseRelease(
    beginAct,
    () => Effect.suspend(() => {
      const result = callback()
      return Effect.isEffect(result) ? result : Effect.promise(async () => result)
    }),
    (finish) => finish
  )
}

const beginAct = Effect.sync(() => {
  let done!: () => void
  const pending = new Promise<void>((resolve) => { done = resolve })
  const restore = acquireActEnvironment()
  const committed = (async () => {
    try {
      await reactAct(() => pending)
    } finally {
      restore()
    }
  })()
  return Effect.promise(() => {
    done()
    return committed
  })
})
