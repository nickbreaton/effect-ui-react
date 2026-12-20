import { it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as Fiber from "effect/Fiber"
import { expect } from "vitest"
import { act } from "./index"
import * as Act from "./act"

it("exports", () => {
  expect(Object.keys(Act).sort()).toMatchInlineSnapshot(`
    [
      "acquireActEnvironment",
      "act",
    ]
  `)
})

it.effect("runs Effects on the calling fiber and preserves typed failures", () =>
  Effect.gen(function*() {
    const caller = yield* Effect.fiberId
    const failure = act(() => Effect.gen(function*() {
      expect(yield* Effect.fiberId).toBe(caller)
      return yield* Effect.fail("failed")
    }))
    expect(yield* Effect.exit(failure)).toEqual(Exit.fail("failed"))
  }))

it.effect("treats thrown errors and Promise rejections as defects", () =>
  Effect.gen(function*() {
    const error = new Error("failed")
    const failure = act(() => {
      throw error
    })
    expect(yield* Effect.exit(failure)).toEqual(Exit.die(error))
    expect(yield* Effect.exit(act(() => Promise.reject(error)))).toEqual(Exit.die(error))
  }))

const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean | undefined }

it.effect("closes act when the callback is interrupted", () =>
  Effect.gen(function*() {
    const before = environment.IS_REACT_ACT_ENVIRONMENT
    const fiber = yield* Effect.forkScoped(act(() => Effect.never), { startImmediately: true })
    expect(environment.IS_REACT_ACT_ENVIRONMENT).toBe(true)
    yield* Fiber.interrupt(fiber)
    expect(environment.IS_REACT_ACT_ENVIRONMENT).toBe(before)
    expect(yield* act(() => 42)).toBe(42)
  }))
