// @vitest-environment happy-dom
import { it } from "@effect/vitest"
import { Context, Effect, Exit, Fiber } from "effect"
import { createElement, useState } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, expect, expectTypeOf, vi } from "vitest"
import { act } from "./index"
import * as Act from "./act"

it("exports", () => {
  expect(Object.keys(Act).sort()).toMatchInlineSnapshot(`
    [
      "act",
    ]
  `)
})

// React reports missing `act` calls and unmount problems through console.error.
const consoleError = vi.spyOn(console, "error")
beforeEach(() => consoleError.mockClear())
afterEach(() => expect(consoleError).not.toHaveBeenCalled())

const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean | undefined }

const makeCounter = Effect.gen(function*() {
  let setCount: (count: number) => void = () => {}
  const Counter = () => {
    const [count, set] = useState(0)
    setCount = set
    return createElement("p", null, count)
  }
  const container = document.createElement("div")
  const root = createRoot(container)
  yield* act(() => root.render(createElement(Counter)))
  return { container, root, setCount: (count: number) => setCount(count) }
})

it.effect("runs synchronous callbacks lazily and commits before resuming", () =>
  Effect.gen(function*() {
    const { container, root, setCount } = yield* makeCounter
    const update = act(() => setCount(1))
    expectTypeOf(update).toEqualTypeOf<Effect.Effect<void>>()
    expect(container.textContent).toBe("0")
    yield* update
    expect(container.textContent).toBe("1")
    yield* act(() => root.unmount())
    expect(container.textContent).toBe("")
  }))

it.effect("returns synchronous values and starts a fresh Promise on each run", () =>
  Effect.gen(function*() {
    expect(yield* act(() => 42)).toBe(42)
    let calls = 0
    const next = act(async () => ++calls)
    expect(calls).toBe(0)
    expect(yield* next).toBe(1)
    expect(yield* next).toBe(2)
  }))

it.effect("waits for a Promise and commits its updates", () =>
  Effect.gen(function*() {
    const { container, root, setCount } = yield* makeCounter
    const result = yield* act(async () => {
      await Promise.resolve()
      setCount(1)
      return "saved"
    })
    expectTypeOf(result).toBeString()
    expect(result).toBe("saved")
    expect(container.textContent).toBe("1")
    yield* act(() => root.unmount())
  }))

it.effect("runs an Effect each time it is yielded and commits its updates", () =>
  Effect.gen(function*() {
    const { container, root, setCount } = yield* makeCounter
    let count = 0
    const increment = act(() =>
      Effect.gen(function*() {
        yield* Effect.yieldNow
        setCount(++count)
        return count
      })
    )
    expect(count).toBe(0)
    expect(yield* increment).toBe(1)
    expect(container.textContent).toBe("1")
    expect(yield* increment).toBe(2)
    expect(container.textContent).toBe("2")
    yield* act(() => root.unmount())
  }))

it.effect("runs the callback Effect on the calling fiber", () =>
  Effect.gen(function*() {
    const caller = yield* Effect.fiberId
    expect(yield* act(() => Effect.fiberId)).toBe(caller)
  }))

it.effect("keeps an Effect's services and failure", () => {
  class Names extends Context.Service<Names, { readonly current: string }>()("test/Names") {}

  return Effect.gen(function*() {
    expect(yield* act(() => Effect.map(Names, ({ current }) => current))).toBe("Ada")
    expect(yield* Effect.exit(act(() => Effect.fail("failed")))).toEqual(Exit.fail("failed"))
  }).pipe(Effect.provideService(Names, { current: "Ada" }))
})

it.effect("treats thrown errors and Promise rejections as defects", () =>
  Effect.gen(function*() {
    const error = new Error("failed")
    const failure = act(() => {
      throw error
    })
    expect(yield* Effect.exit(failure)).toEqual(Exit.die(error))
    expect(yield* Effect.exit(act(() => Promise.reject(error)))).toEqual(Exit.die(error))
  }))

it.effect("closes act when the callback is interrupted", () =>
  Effect.gen(function*() {
    const before = environment.IS_REACT_ACT_ENVIRONMENT
    const fiber = yield* Effect.forkScoped(act(() => Effect.never), { startImmediately: true })
    expect(environment.IS_REACT_ACT_ENVIRONMENT).toBe(true)
    yield* Fiber.interrupt(fiber)
    expect(environment.IS_REACT_ACT_ENVIRONMENT).toBe(before)
    expect(yield* act(() => 42)).toBe(42)
  }))

it.effect("sets the act environment only while the callback's work runs", () =>
  Effect.gen(function*() {
    const before = environment.IS_REACT_ACT_ENVIRONMENT
    const check = () => expect(environment.IS_REACT_ACT_ENVIRONMENT).toBe(true)

    yield* act(check)
    expect(environment.IS_REACT_ACT_ENVIRONMENT).toBe(before)
    yield* act(() => Promise.resolve().then(check))
    expect(environment.IS_REACT_ACT_ENVIRONMENT).toBe(before)
    yield* act(() => Effect.sync(check))
    yield* Effect.exit(act(() => Effect.fail("failed")))
    expect(environment.IS_REACT_ACT_ENVIRONMENT).toBe(before)
  }))

it.effect("keeps the outer act open after a nested failure", () =>
  Effect.gen(function*() {
    const { container, root, setCount } = yield* makeCounter
    yield* act(() => Effect.gen(function*() {
      const failure = yield* Effect.exit(act(() => Effect.fail("inner")))
      expect(failure).toEqual(Exit.fail("inner"))
      expect(environment.IS_REACT_ACT_ENVIRONMENT).toBe(true)
      setCount(1)
    }))
    expect(container.textContent).toBe("1")
    yield* act(() => root.unmount())
  }))

it.effect("restores the environment after a commit fails and allows the next render", () =>
  Effect.gen(function*() {
    const before = environment.IS_REACT_ACT_ENVIRONMENT
    const container = document.createElement("div")
    const root = createRoot(container)
    const error = new Error("commit failed")
    const failOnMount = (element: HTMLDivElement | null) => {
      if (element) throw error
    }
    const render = act(() => root.render(createElement("div", { ref: failOnMount })))
    expect(yield* Effect.exit(render)).toEqual(Exit.die(error))
    expect(environment.IS_REACT_ACT_ENVIRONMENT).toBe(before)
    yield* act(() => root.render(createElement("p", null, "recovered")))
    expect(container.textContent).toBe("recovered")
    yield* act(() => root.unmount())
  }))
