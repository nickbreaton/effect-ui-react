import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import type * as Scope from "effect/Scope"
import { act as reactAct } from "react"

export function act<A = never, E = never, R = never>(callback: () => Effect.Effect<A, E, R>): Effect.Effect<A, E, R>
export function act<A>(callback: () => PromiseLike<A>): Effect.Effect<A>
export function act<A>(callback: () => A): Effect.Effect<A>
export function act(callback: () => unknown): Effect.Effect<unknown, unknown, unknown> {
  return Effect.scopedWith((scope) => Effect.acquireUseRelease(
    Effect.andThen(acquireActEnvironment(scope), beginAct),
    () => Effect.suspend(() => {
      const result = callback()
      return Effect.isEffect(result) ? result : Effect.promise(async () => result)
    }),
    (finish) => finish
  ))
}

const beginAct = Effect.sync(() => {
  let done!: () => void
  const pending = new Promise<void>((resolve) => { done = resolve })
  const committed = Promise.resolve(reactAct(() => pending))
  return Effect.promise(() => {
    done()
    return committed
  })
})

const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean | undefined }
const memoMap = Layer.makeMemoMapUnsafe()
const actEnvironment = Layer.effectDiscard(Effect.acquireRelease(
  Effect.sync(() => {
    const previous = Object.getOwnPropertyDescriptor(environment, "IS_REACT_ACT_ENVIRONMENT")
    environment.IS_REACT_ACT_ENVIRONMENT = true
    return previous
  }),
  (previous) => Effect.sync(() => {
    if (previous) Object.defineProperty(environment, "IS_REACT_ACT_ENVIRONMENT", previous)
    else delete environment.IS_REACT_ACT_ENVIRONMENT
  })
))

export const acquireActEnvironment = (scope: Scope.Scope) =>
  Layer.buildWithMemoMap(actEnvironment, memoMap, scope)
