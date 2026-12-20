import {
  waitFor as wait,
  waitForElementToBeRemoved as waitForRemoval,
  type waitForOptions
} from "@testing-library/dom"
import * as Cause from "effect/Cause"
import * as Deferred from "effect/Deferred"
import * as Effect from "effect/Effect"
import * as Fiber from "effect/Fiber"
import * as Predicate from "effect/Predicate"

const untilCancelled = (options: waitForOptions | undefined, cancelled: () => boolean) => {
  const onTimeout = options?.onTimeout
  return onTimeout ? { ...options, onTimeout: (error: Error) => cancelled() ? error : onTimeout(error) } : options
}

type Attempt = Effect.Effect<void, never, unknown>

const makeWorker = () => {
  let next = Deferred.makeUnsafe<Attempt>()
  const run = Effect.forever(Effect.gen(function*() {
    const attempt = yield* Deferred.await(next)
    next = Deferred.makeUnsafe<Attempt>()
    yield* attempt
  }))
  return {
    run,
    submit: (attempt: Attempt) => Deferred.doneUnsafe(next, Effect.succeed(attempt))
  }
}

export function waitFor<A = never, R = never>(
  callback: () => Effect.Effect<A, unknown, R>,
  options?: waitForOptions
): Effect.Effect<A, never, R>
export function waitFor<A>(callback: () => A | Promise<A>, options?: waitForOptions): Effect.Effect<A>
export function waitFor(callback: () => unknown, options?: waitForOptions): Effect.Effect<unknown, never, unknown> {
  return Effect.suspend(() => {
    let worker: ReturnType<typeof makeWorker> | undefined
    let cancelled = false
    let cancelPending: (() => void) | undefined

    const run = Effect.callback<unknown, never, unknown>((resume) => {
      const result = wait(() => {
        if (cancelled) return
        const value = callback()
        if (!Effect.isEffect(value) && !Predicate.isPromiseLike(value)) return value
        return new Promise((resolve, reject) => {
          cancelPending = () => resolve(undefined)
          if (!Effect.isEffect(value)) {
            value.then(resolve, reject)
            return
          }
          if (!worker) {
            worker = makeWorker()
            resume(Effect.acquireUseRelease(
              Effect.forkChild(Effect.interruptible(worker.run), { startImmediately: true }),
              () => Effect.promise(() => result),
              Fiber.interrupt
            ))
          }
          worker.submit(Effect.matchCause(value, {
            onSuccess: resolve,
            onFailure: (cause) => {
              const error = Cause.squash(cause)
              reject(error instanceof Error ? error : new Error(Cause.pretty(cause), { cause: error }))
            }
          }))
        })
      }, untilCancelled(options, () => cancelled))
      result.then(
        (value) => { if (!worker) resume(Effect.succeed(value)) },
        (error) => { if (!worker) resume(Effect.die(error)) }
      )
    })
    return Effect.ensuring(run, Effect.sync(() => {
      cancelled = true
      cancelPending?.()
    }))
  })
}

const removalQuery = (target: unknown) => {
  if (Predicate.isFunction(target)) return () => target()
  const elements = Array.isArray(target) ? target : [target]
  const checks = elements.map((element: Element | null) => {
    let root = element?.parentElement
    while (root?.parentElement) root = root.parentElement
    return () => root?.contains(element) ? element : null
  })
  return () => checks.map((check) => check()).filter(Boolean)
}

export const waitForElementToBeRemoved = <T>(
  target: T | (() => T),
  options?: waitForOptions
): Effect.Effect<void> => Effect.promise((signal) => {
  const query = removalQuery(target)
  return waitForRemoval(
    () => signal.aborted ? null : query(),
    untilCancelled(options, () => signal.aborted)
  )
})
