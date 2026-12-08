import * as Component from "effect/ui/Component"
import * as TestHost from "effect/ui/testing/TestHost"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as Schema from "effect/Schema"
import * as Scope from "effect/Scope"
import { expect, test } from "vitest"
import { externalStore } from "./external-store"

test("external changes render only their readers, without infrastructure instances or messages", async () => {
  const source = externalStore("ExternalValues", 0, Schema.Number)
  const store = source.make()
  const renders = { first: 0, second: 0 }
  const reader = (name: keyof typeof renders) => Component.define({
    name,
    model: Schema.Null,
    message: Schema.Never,
    reads: { value: source.read(name) }
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      renders[name]++
      return h.text(String(h.reads.value))
    }
  })

  await Effect.runPromise(Effect.gen(function* () {
    const first = yield* TestHost.mount(reader("first"), {})
    const second = yield* TestHost.mount(reader("second"), {})
    yield* TestHost.settle
    const before = { ...renders }

    store.update("first", () => 1)
    yield* TestHost.settle
    expect(first.text()).toBe("1")
    expect(second.text()).toBe("0")
    expect(renders).toEqual({ first: before.first + 1, second: before.second })

    store.update("first", (value) => value)
    yield* TestHost.settle
    expect(renders.first).toBe(before.first + 1)

    for (const root of [first, second]) {
      expect(root.log().filter((entry) => entry._tag === "Mounted")).toHaveLength(1)
      expect(root.log().some((entry) => entry._tag === "Update")).toBe(false)
    }
  }).pipe(
    Effect.scoped,
    Effect.provideService(source.Service, store),
    Effect.provide(TestHost.layer())
  ))
})

test("the last reader releases its value while another tree keeps its subscription", async () => {
  const source = externalStore("SharedExternalValues", 0, Schema.Number)
  const store = source.make()
  const Reader = Component.define({
    name: "Reader",
    model: Schema.Null,
    message: Schema.Never,
    reads: { value: source.read("shared") }
  }).make({ init: () => null, update: ($) => $.model, view: (h) => h.text(String(h.reads.value)) })

  await Effect.runPromise(Effect.gen(function* () {
    const firstScope = yield* Scope.make()
    const secondScope = yield* Scope.make()
    yield* Effect.addFinalizer(() => Scope.close(firstScope, Exit.void))
    yield* Effect.addFinalizer(() => Scope.close(secondScope, Exit.void))
    yield* TestHost.mount(Reader, {}).pipe(Effect.provideService(Scope.Scope, firstScope))
    const second = yield* TestHost.mount(Reader, {}).pipe(
      Effect.provideService(Scope.Scope, secondScope)
    )
    store.update("shared", () => 1)
    yield* TestHost.settle
    yield* Scope.close(firstScope, Exit.void)
    expect(store.get("shared")).toBe(1)

    store.update("shared", () => 2)
    yield* TestHost.settle
    expect(second.text()).toBe("2")
    yield* Scope.close(secondScope, Exit.void)
    expect(store.get("shared")).toBe(0)

    const remounted = yield* TestHost.mount(Reader, {})
    expect(remounted.text()).toBe("0")
  }).pipe(
    Effect.scoped,
    Effect.provideService(source.Service, store),
    Effect.provide(TestHost.layer())
  ))
})

test("stores isolate readers even when their component and partition names match", async () => {
  const source = externalStore("IsolatedExternalValues", 0, Schema.Number)
  const firstStore = source.make()
  const secondStore = source.make()
  const Reader = Component.define({
    name: "Reader",
    model: Schema.Null,
    message: Schema.Never,
    reads: { value: source.read("same") }
  }).make({ init: () => null, update: ($) => $.model, view: (h) => h.text(String(h.reads.value)) })

  await Effect.runPromise(Effect.gen(function* () {
    const first = yield* TestHost.mount(Reader, {}).pipe(Effect.provideService(source.Service, firstStore))
    const second = yield* TestHost.mount(Reader, {}).pipe(Effect.provideService(source.Service, secondStore))
    firstStore.update("same", () => 3)
    yield* TestHost.settle
    expect(first.text()).toBe("3")
    expect(second.text()).toBe("0")
  }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
})
