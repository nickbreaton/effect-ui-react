import * as Effect from "effect/Effect"
import { act as reactAct } from "react"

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

// Keep React's act scope open until the calling fiber finishes, even on interruption.
const beginAct = Effect.sync(() => {
  let done!: () => void
  const pending = new Promise<void>((resolve) => { done = resolve })
  const restore = setActEnvironment()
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

const setActEnvironment = (): () => void => {
  const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean | undefined }
  const previous = environment.IS_REACT_ACT_ENVIRONMENT
  environment.IS_REACT_ACT_ENVIRONMENT = true
  return () => {
    environment.IS_REACT_ACT_ENVIRONMENT = previous
  }
}
