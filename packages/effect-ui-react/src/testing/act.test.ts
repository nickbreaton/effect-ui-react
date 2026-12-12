// @vitest-environment happy-dom
import { Context, Effect, Exit } from "effect"
import { createElement, useState } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, expect, expectTypeOf, test, vi } from "vitest"
import { act } from "./index"

// React reports missing `act` calls and unmount problems through console.error.
const consoleError = vi.spyOn(console, "error")
beforeEach(() => consoleError.mockClear())
afterEach(() => expect(consoleError).not.toHaveBeenCalled())

const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean | undefined }

const makeCounter = () => {
  let setCount: (count: number) => void = () => {}
  const Counter = () => {
    const [count, set] = useState(0)
    setCount = set
    return createElement("p", null, count)
  }
  const container = document.createElement("div")
  const root = createRoot(container)
  act(() => root.render(createElement(Counter)))
  return { container, root, setCount: (count: number) => setCount(count) }
}

test("commits a synchronous callback's updates before returning", () => {
  const { container, root, setCount } = makeCounter()
  expect(container.textContent).toBe("0")
  expectTypeOf(act(() => setCount(1))).toBeVoid()
  expect(container.textContent).toBe("1")
  act(() => root.unmount())
  expect(container.textContent).toBe("")
})

test("waits for a Promise and commits its updates", () =>
  Effect.gen(function*() {
    const { container, root, setCount } = makeCounter()
    const result = yield* act(async () => {
      await Promise.resolve()
      setCount(1)
      return "saved"
    })
    expectTypeOf(result).toBeString()
    expect(result).toBe("saved")
    expect(container.textContent).toBe("1")
    act(() => root.unmount())
  }).pipe(Effect.runPromise))

test("runs an Effect each time it is yielded and commits its updates", () =>
  Effect.gen(function*() {
    const { container, root, setCount } = makeCounter()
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
    act(() => root.unmount())
  }).pipe(Effect.runPromise))

test("keeps an Effect's services and failure", () => {
  class Names extends Context.Service<Names, { readonly current: string }>()("test/Names") {}

  return Effect.gen(function*() {
    expect(yield* act(() => Effect.map(Names, ({ current }) => current))).toBe("Ada")
    expect(yield* Effect.exit(act(() => Effect.fail("failed")))).toEqual(Exit.fail("failed"))
  }).pipe(Effect.provideService(Names, { current: "Ada" }), Effect.runPromise)
})

test("throws a callback's error, and dies with a Promise's rejection", () =>
  Effect.gen(function*() {
    const error = new Error("failed")
    expect(() =>
      act(() => {
        throw error
      })
    ).toThrow(error)
    expect(yield* Effect.exit(act(() => Promise.reject(error)))).toEqual(Exit.die(error))
  }).pipe(Effect.runPromise))

test("sets the act environment only while the callback's work runs", () =>
  Effect.gen(function*() {
    const before = environment.IS_REACT_ACT_ENVIRONMENT
    const check = () => expect(environment.IS_REACT_ACT_ENVIRONMENT).toBe(true)

    act(check)
    expect(environment.IS_REACT_ACT_ENVIRONMENT).toBe(before)
    expect(() =>
      act(() => {
        throw new Error("failed")
      })
    ).toThrow()
    expect(environment.IS_REACT_ACT_ENVIRONMENT).toBe(before)
    yield* act(() => Promise.resolve().then(check))
    expect(environment.IS_REACT_ACT_ENVIRONMENT).toBe(before)
    yield* act(() => Effect.sync(check))
    yield* Effect.exit(act(() => Effect.fail("failed")))
    expect(environment.IS_REACT_ACT_ENVIRONMENT).toBe(before)
  }).pipe(Effect.runPromise))
