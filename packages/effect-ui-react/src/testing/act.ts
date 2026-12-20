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

const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
let users = 0
let previous: PropertyDescriptor | undefined

export const acquireActEnvironment = () => {
  if (users === 0) previous = Object.getOwnPropertyDescriptor(environment, "IS_REACT_ACT_ENVIRONMENT")
  environment.IS_REACT_ACT_ENVIRONMENT = true
  users++
  return () => {
    if (--users > 0) return
    if (previous) Object.defineProperty(environment, "IS_REACT_ACT_ENVIRONMENT", previous)
    else delete environment.IS_REACT_ACT_ENVIRONMENT
  }
}
