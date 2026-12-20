// @vitest-environment happy-dom
import { it } from "@effect/vitest"
import * as Cause from "effect/Cause"
import * as Context from "effect/Context"
import * as Deferred from "effect/Deferred"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as Fiber from "effect/Fiber"
import { expect, vi } from "vitest"
import { waitFor, waitForElementToBeRemoved } from "./index"
import * as WaitFor from "./waitFor"

it("exports", () => {
  expect(Object.keys(WaitFor).sort()).toMatchInlineSnapshot(`
    [
      "waitFor",
      "waitForElementToBeRemoved",
    ]
  `)
})

it.effect("waitFor retries thrown assertions lazily and returns the successful value", () =>
  Effect.gen(function*() {
    let attempts = 0
    const result = waitFor(() => {
      expect(++attempts).toBeGreaterThan(1)
      return "ready"
    }, { interval: 1 })
    expect(attempts).toBe(0)
    expect(yield* result).toBe("ready")
    expect(attempts).toBe(2)
    expect(yield* waitFor(async () => 42)).toBe(42)
  }))

it.effect("waitFor retries failed Effects with the test's services", () => {
  const fibers = new Set<number>()
  class Value extends Context.Service<Value, number>()("test/Value") {}
  let attempts = 0
  return Effect.gen(function*() {
    const result = yield* waitFor(() => Effect.gen(function*() {
      fibers.add(yield* Effect.fiberId)
      const value = yield* Value
      if (++attempts === 1) return yield* Effect.fail("pending")
      return value
    }), { interval: 1 })
    expect(result).toBe(42)
    expect(attempts).toBe(2)
    expect(fibers.size).toBe(1)
  }).pipe(Effect.provideService(Value, 42))
})

it.effect("waitFor propagates the configured timeout as a defect", () =>
  Effect.gen(function*() {
    const error = new Error("timed out")
    const exit = yield* Effect.exit(waitFor(() => {
      throw new Error("pending")
    }, { timeout: 10, onTimeout: () => error }))
    expect(exit).toEqual(Exit.die(error))
  }))

it.effect("waits for removal by element or query and rejects missing elements", () =>
  Effect.gen(function*() {
    for (const query of [false, true]) {
      const element = document.body.appendChild(document.createElement("div"))
      const target = query ? () => document.body.querySelector("div") : element
      const removal = waitForElementToBeRemoved(target)
      const pending = yield* Effect.forkScoped(removal, { startImmediately: true })
      element.remove()
      yield* Fiber.join(pending)
      expect(Exit.isFailure(yield* Effect.exit(removal))).toBe(true)
    }
  }))

it.effect("interrupts an unfinished attempt before reporting a timeout", () =>
  Effect.gen(function*() {
    let interrupted = false
    const error = new Error("timeout")
    const pending = Effect.never.pipe(Effect.onInterrupt(() => Effect.sync(() => { interrupted = true })))
    const exit = yield* Effect.exit(waitFor(() => pending, { timeout: 20, onTimeout: () => error }))
    expect(exit).toEqual(Exit.die(error))
    expect(interrupted).toBe(true)
  }))

it.effect("retries an Effect on a DOM mutation before the polling interval", () =>
  Effect.gen(function*() {
    const container = document.createElement("div")
    const started = yield* Deferred.make<void>()
    const pending = yield* Effect.forkScoped(waitFor(() => Effect.gen(function*() {
      yield* Deferred.succeed(started, undefined)
      if (!container.firstChild) return yield* Effect.fail(new Error("pending"))
      return container.textContent
    }), { container, interval: 5000, timeout: 500 }))
    yield* Deferred.await(started)
    container.textContent = "ready"
    expect(yield* Fiber.join(pending)).toBe("ready")
  }))

it.effect("reports a non-Error failure when retries time out", () =>
  Effect.gen(function*() {
    const exit = yield* Effect.exit(waitFor(() => Effect.fail("pending"), { timeout: 20 }))
    expect(Exit.isFailure(exit) && Cause.pretty(exit.cause)).toContain("pending")
  }))

it.effect("stops pending attempts and removal queries on interruption", () =>
  Effect.gen(function*() {
    const container = document.createElement("div")
    const element = container.appendChild(document.createElement("span"))
    let queries = 0
    let timeouts = 0
    const options = {
      container,
      timeout: 40,
      interval: 5,
      onTimeout: (error: Error) => {
        timeouts++
        return error
      }
    }
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] })
    try {
      const waits = [
        waitFor(() => Effect.never, options),
        waitForElementToBeRemoved(element, options),
        waitForElementToBeRemoved([element], options),
        waitFor(() => new Promise<void>(() => {}), options),
        waitForElementToBeRemoved(() => {
          queries++
          return element
        }, options)
      ]
      for (const pending of waits) {
        const fiber = yield* Effect.forkScoped(pending, { startImmediately: true })
        yield* Fiber.interrupt(fiber)
      }
      const before = queries
      container.append("mutation")
      yield* Effect.promise(() => vi.advanceTimersByTimeAsync(10))
      expect(vi.getTimerCount()).toBe(0)
      yield* Effect.promise(() => vi.advanceTimersByTimeAsync(50))
      expect(queries).toBe(before)
      expect(timeouts).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  }))
