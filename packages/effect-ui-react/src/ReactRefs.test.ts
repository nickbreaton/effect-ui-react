// @vitest-environment happy-dom
import { Command, Renderer, UiSchema } from "effect/ui"
import { Effect, Exit, Layer, Option, Schema, Scope } from "effect"
import { act, createElement, useImperativeHandle, type Ref } from "react"
import { expect, test } from "vitest"
import { React, ReactRefs } from "./index"
import { ReactDomHost } from "./dom/index"

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const flush = () => new Promise((resolve) => setTimeout(resolve, 10))

async function clickElement(target: HTMLElement, isReact: boolean) {
  const run = async () => {
    target.click()
    await flush()
  }
  if (isReact) await act(run)
  else await run()
}

test("ReactRefs.lookup in a custom Command returns the real mounted DOM Element", async () => {
  const TargetInput = Renderer.ref<HTMLInputElement>("TargetInput")
  let lookedUp: unknown

  const InspectRef = Command.make(
    "InspectRef",
    { args: { ref: Renderer.Ref } },
    ({ ref }) =>
      Effect.gen(function*() {
        const found = yield* ReactRefs.lookup(ref)
        lookedUp = Option.getOrUndefined(found)
      })
  )

  const Msg = UiSchema.TaggedEnum({ Inspect: {} })
  const CustomRefApp = React.component({
    name: "CustomRefApp",
    model: Schema.Struct({}),
    message: Msg
  }).make({
    init: () => ({}),
    update: {
      Inspect: ($) => $.run(InspectRef.make({ ref: TargetInput }).pipe(Command.asNoop))
    },
    view: (h) =>
      h.div(
        h.input.ref(TargetInput).props({ "data-id": "target" }),
        h.button
          .props({
            "data-action": "inspect",
            onClick: h.event(Msg.Inspect())
          })
          .children("Inspect")
      )
  })

  const renderer = ReactDomHost.makeHost()
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = Layer.effectDiscard(
    Effect.gen(function*() {
      yield* Renderer.mount(CustomRefApp, {}, renderer.container).pipe(
        Effect.provide(renderer.layer)
      )
      const unmount = renderer.renderInto(element)
      yield* Effect.addFinalizer(() => Effect.sync(unmount))
    })
  )

  try {
    await act(async () => {
      await Effect.runPromise(Layer.buildWithScope(layer, scope))
      await flush()
    })

    const domInput = element.querySelector<HTMLInputElement>('[data-id="target"]')!
    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="inspect"]')!, true)
    expect(lookedUp).toBeInstanceOf(HTMLInputElement)
    expect(lookedUp).toBe(domInput)
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("ReactRefs.lookup resolves renderer-agnostic useImperativeHandle refs on custom React components", async () => {
  interface MeterHandle {
    readonly readValue: () => number
  }

  function Meter({ value, ref }: { value: number; ref?: Ref<MeterHandle> }) {
    useImperativeHandle(ref, () => ({ readValue: () => value }), [value])
    return createElement("output", null, String(value))
  }

  const MeterRef = Renderer.ref<MeterHandle>("Meter")
  const ReadMeter = Command.make(
    "ReadMeter",
    { args: { ref: Renderer.Ref } },
    ({ ref }) =>
      Effect.map(ReactRefs.lookup(ref as Renderer.Ref<MeterHandle>), (found) =>
        Option.match(found, {
          onNone: () => -1,
          onSome: (handle) => handle.readValue()
        })
      )
  )

  const Msg = UiSchema.TaggedEnum({
    BumpAndRead: {},
    Measured: { reading: Schema.Number }
  })

  const ImperativeApp = React.component({
    name: "ImperativeApp",
    model: Schema.Struct({ value: Schema.Number, reading: Schema.Number }),
    message: Msg
  }).make({
    init: () => ({ value: 1, reading: 0 }),
    update: {
      BumpAndRead: ($) =>
        $.evolve({ value: (n) => n + 1 }).run(
          Command.map(ReadMeter.make({ ref: MeterRef }), (reading) => Msg.Measured({ reading }))
        ),
      Measured: ($, { reading }) => $.evolve({ reading: () => reading })
    },
    view: (h, model) =>
      h.div(
        h.el(Meter).ref(MeterRef).props({ value: model.value }),
        h.button
          .props({
            "data-action": "read",
            onClick: h.event(Msg.BumpAndRead())
          })
          .children("Read"),
        h.span.props({ "data-reading": "true" }).children(String(model.reading))
      )
  })

  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = ReactDomHost.mount(ImperativeApp, {}, element)

  try {
    await act(async () => {
      await Effect.runPromise(Layer.buildWithScope(layer, scope))
      await flush()
    })

    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="read"]')!, true)
    expect(element.querySelector('[data-reading="true"]')?.textContent).toBe("2")
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("ReactRefs.withRef resolves a ref issued from root init once React commits", async () => {
  const AutoInput = Renderer.ref<HTMLInputElement>("AutoInput")
  let focusedTag = ""

  const FocusAndReadTag = Command.make(
    "FocusAndReadTag",
    { args: { ref: Renderer.Ref } },
    ({ ref }) =>
      ReactRefs.withRef(ref, (el) => {
        const input = el as HTMLInputElement
        input.focus()
        focusedTag = input.tagName
      })
  )

  const AutoFocusApp = React.component({
    name: "AutoFocusApp",
    model: Schema.Struct({}),
    message: Schema.Never
  }).make({
    init: ($) => $.set({}).run(FocusAndReadTag.make({ ref: AutoInput }).pipe(Command.asNoop)),
    update: {},
    view: (h) => h.input.ref(AutoInput).props({ "data-auto": "true" })
  })

  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = ReactDomHost.mount(AutoFocusApp, {}, element)

  try {
    await act(async () => {
      await Effect.runPromise(Layer.buildWithScope(layer, scope))
      await flush()
    })

    const input = element.querySelector<HTMLInputElement>('[data-auto="true"]')!
    expect(focusedTag).toBe("INPUT")
    expect(document.activeElement).toBe(input)
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})
