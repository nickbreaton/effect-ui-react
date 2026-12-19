import type * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import { act as reactAct } from "react"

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

const setActEnvironment = (): () => void => {
  const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean | undefined }
  const previous = environment.IS_REACT_ACT_ENVIRONMENT
  environment.IS_REACT_ACT_ENVIRONMENT = true
  return () => {
    environment.IS_REACT_ACT_ENVIRONMENT = previous
  }
}
