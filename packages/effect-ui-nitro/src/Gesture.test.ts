// @vitest-environment happy-dom
import { Renderer, UiSchema } from "effect/ui"
import { Locator, Scene } from "effect/ui/testing"
import { Effect, Exit, Schema, Scope } from "effect"
import { act, createElement, useImperativeHandle, type ReactNode, type Ref } from "react"
import { createRoot } from "react-dom/client"
import { beforeEach, expect, test, vi } from "vitest"
import { React, ReactHost } from "effect-ui-react"
// Loads the DOM intrinsics (`h.div`, `h.button`, ...) these fixtures render in happy-dom.
import type {} from "effect-ui-react/dom"

const MockGestureState = {
  Possible: 0,
  Began: 1,
  Changed: 2,
  Ended: 3,
  Cancelled: 4,
  Failed: 5
} as const

type MockGestureStateValue = (typeof MockGestureState)[keyof typeof MockGestureState]

class FakeGestureRecognizer {
  readonly kind: "tap" | "longPress" | "pan"
  isEnabled = true
  state: MockGestureStateValue = MockGestureState.Possible
  numberOfTouches = 1
  disposed = false

  constructor(kind: "tap" | "longPress" | "pan") {
    this.kind = kind
  }

  dispose() {
    this.disposed = true
  }
}

class FakeTapGestureRecognizer extends FakeGestureRecognizer {
  numberOfTapsRequired = 1
  numberOfTouchesRequired = 1
  onTap?: ((recognizer: FakeTapGestureRecognizer, view: FakeViewHandle) => void) | undefined

  constructor() {
    super("tap")
    createdTaps.push(this)
  }

  fire(view: FakeViewHandle, state: MockGestureStateValue = MockGestureState.Ended, touches = 1) {
    this.state = state
    this.numberOfTouches = touches
    this.onTap?.(this, view)
  }
}

class FakeLongPressGestureRecognizer extends FakeGestureRecognizer {
  minimumPressDuration = 0.5
  allowableMovement = 10
  numberOfTapsRequired = 0
  numberOfTouchesRequired = 1
  onLongPress?:
    | ((recognizer: FakeLongPressGestureRecognizer, view: FakeViewHandle) => void)
    | undefined

  constructor() {
    super("longPress")
    createdLongPresses.push(this)
  }

  fire(view: FakeViewHandle, state: MockGestureStateValue, touches = 1) {
    this.state = state
    this.numberOfTouches = touches
    this.onLongPress?.(this, view)
  }
}

class FakePanGestureRecognizer extends FakeGestureRecognizer {
  minimumNumberOfTouches = 1
  maximumNumberOfTouches = 10
  lastTranslationTarget?: FakeViewHandle | undefined
  lastVelocityTarget?: FakeViewHandle | undefined
  nextTranslation = { x: 0, y: 0 }
  nextVelocity = { x: 0, y: 0 }
  gestureRecognizerShouldBegin?:
    | ((recognizer: FakePanGestureRecognizer, view: FakeViewHandle) => boolean)
    | undefined
  onPan?: ((recognizer: FakePanGestureRecognizer, view: FakeViewHandle) => void) | undefined

  constructor() {
    super("pan")
    createdPans.push(this)
  }

  translation(inParent: FakeViewHandle) {
    this.lastTranslationTarget = inParent
    return this.nextTranslation
  }

  velocity(inParent: FakeViewHandle) {
    this.lastVelocityTarget = inParent
    return this.nextVelocity
  }

  fire(
    view: FakeViewHandle,
    state: MockGestureStateValue,
    translation: { x: number; y: number },
    velocity: { x: number; y: number },
    touches = 1
  ) {
    this.state = state
    this.numberOfTouches = touches
    this.nextTranslation = translation
    this.nextVelocity = velocity
    this.onPan?.(this, view)
  }
}

interface FakeViewHandle {
  readonly id: string
  readonly parent?: FakeViewHandle | undefined
  isUserInteractionEnabled: boolean
  recognizers: Array<FakeGestureRecognizer>
  setGestureRecognizersCalls: Array<Array<FakeGestureRecognizer>>
  setGestureRecognizers: (list?: Array<FakeGestureRecognizer>) => void
}

const createdTaps: Array<FakeTapGestureRecognizer> = []
const createdLongPresses: Array<FakeLongPressGestureRecognizer> = []
const createdPans: Array<FakePanGestureRecognizer> = []
const viewHandles: Array<FakeViewHandle> = []
let initialUserInteractionEnabled = false

vi.mock("nitro-ui-renderer", () => {
  const parentHandle: FakeViewHandle = {
    id: "parent-view",
    isUserInteractionEnabled: true,
    recognizers: [],
    setGestureRecognizersCalls: [],
    setGestureRecognizers(list = []) {
      this.recognizers = list
      this.setGestureRecognizersCalls.push([...list])
    }
  }

  const MockNitroView = ({
    children,
    ref,
    ...rest
  }: {
    readonly children?: ReactNode
    readonly ref?: Ref<FakeViewHandle>
    readonly [key: string]: unknown
  }) => {
    useImperativeHandle(
      ref,
      () => {
        const handle: FakeViewHandle = {
          id: `view-${viewHandles.length}`,
          parent: parentHandle,
          isUserInteractionEnabled: initialUserInteractionEnabled,
          recognizers: [],
          setGestureRecognizersCalls: [],
          setGestureRecognizers(list = []) {
            this.recognizers = list
            this.setGestureRecognizersCalls.push([...list])
          }
        }
        viewHandles.push(handle)
        return handle
      },
      []
    )
    return createElement(
      "div",
      {
        "data-nitro-view": "true",
        "data-has-raw-gestures": "gestureRecognizers" in rest ? "true" : "false"
      },
      children
    )
  }

  return {
    View: MockNitroView,
    GestureRecognizerState: MockGestureState,
    TapGestureRecognizer: FakeTapGestureRecognizer,
    LongPressGestureRecognizer: FakeLongPressGestureRecognizer,
    PanGestureRecognizer: FakePanGestureRecognizer
  }
})

vi.mock("nitro-ui-navigation", () => ({
  NavigationContainer: () => null,
  createStackNavigator: () => ({ Navigator: () => null, Screen: () => null })
}))

const { Gesture, View } = await import("./index")
const { GestureRecognizerState } = await import("nitro-ui-renderer")

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const flush = () => new Promise((resolve) => setTimeout(resolve, 10))

beforeEach(() => {
  createdTaps.length = 0
  createdLongPresses.length = 0
  createdPans.length = 0
  viewHandles.length = 0
  initialUserInteractionEnabled = false
})

test("View gestureRecognizers reconciles in-place, disposes removed/unmounted recognizers, preserves fresh closures, and restores isUserInteractionEnabled", async () => {
  const Msg = UiSchema.TaggedEnum({
    Tapped: { label: Schema.String, touches: Schema.Number },
    LongPressed: { state: Schema.Number },
    Panned: { dx: Schema.Number, vx: Schema.Number },
    ToggledEnabled: {},
    ToggledDraggable: {},
    UpdatedLabel: { label: Schema.String },
    SwitchedCoordSpace: {}
  })

  const Screen = React.component({
    name: "GestureScreen",
    model: Schema.Struct({
      label: Schema.String,
      tapEnabled: Schema.Boolean,
      tapsRequired: Schema.Number,
      draggable: Schema.Boolean,
      coordinateSpace: Schema.Literals(["parent", "self"]),
      log: Schema.Array(Schema.String)
    }),
    message: Msg
  }).make({
    init: () => ({
      label: "v1",
      tapEnabled: true,
      tapsRequired: 1,
      draggable: false,
      coordinateSpace: "parent" as const,
      log: []
    }),
    update: {
      Tapped: ($, { label, touches }) =>
        $.evolve({ log: (entries) => [...entries, `tap:${label}:${touches}`] }),
      LongPressed: ($, { state }) =>
        $.evolve({ log: (entries) => [...entries, `lp:${state}`] }),
      Panned: ($, { dx, vx }) =>
        $.evolve({ log: (entries) => [...entries, `pan:${dx}:${vx}`] }),
      ToggledEnabled: ($) =>
        $.evolve({
          tapEnabled: (v) => !v,
          tapsRequired: (n) => (n === 1 ? 2 : 1)
        }),
      ToggledDraggable: ($) => $.evolve({ draggable: (v) => !v }),
      UpdatedLabel: ($, { label }) => $.evolve({ label: () => label }),
      SwitchedCoordSpace: ($) =>
        $.evolve({ coordinateSpace: (c) => (c === "parent" ? ("self" as const) : ("parent" as const)) })
    },
    view: (h, model) =>
      View(h, {
        props: {
          gestureRecognizers: [
            Gesture.tap(
              {
                key: "primary-tap",
                isEnabled: model.tapEnabled,
                numberOfTapsRequired: model.tapsRequired
              },
              (e) => Msg.Tapped({ label: model.label, touches: e.numberOfTouches })
            ),
            Gesture.longPress(
              {
                key: "hold",
                minimumPressDuration: 0.4,
                states: [GestureRecognizerState.Began, GestureRecognizerState.Ended]
              },
              (e) =>
                e.state === GestureRecognizerState.Began
                  ? Msg.LongPressed({ state: e.state })
                  : undefined
            ),
            model.draggable &&
              Gesture.pan(
                {
                  key: "drag",
                  coordinateSpace: model.coordinateSpace,
                  states: [GestureRecognizerState.Began, GestureRecognizerState.Ended]
                },
                (e) => Msg.Panned({ dx: e.translation.x, vx: e.velocity.x })
              )
          ]
        }
      }).children(
        h.div.props({ "data-log": "true" }).children(model.log.join(",")),
        h.button
          .props({ "data-btn": "toggle-enabled", onClick: h.event(Msg.ToggledEnabled()) })
          .children("toggle-enabled"),
        h.button
          .props({ "data-btn": "toggle-draggable", onClick: h.event(Msg.ToggledDraggable()) })
          .children("toggle-draggable"),
        h.button
          .props({
            "data-btn": "update-label",
            onClick: h.event(Msg.UpdatedLabel({ label: "v2" }))
          })
          .children("update-label"),
        h.button
          .props({ "data-btn": "switch-space", onClick: h.event(Msg.SwitchedCoordSpace()) })
          .children("switch-space")
      )
  })

  const host = ReactHost.makeHost()
  const scope = Effect.runSync(Scope.make())
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)

  try {
    await act(async () => {
      root.render(createElement(host.Root))
    })

    await act(async () => {
      await Effect.runPromise(
        Renderer.mount(Screen, {}, host.container).pipe(
          Effect.provide(host.layer),
          Effect.provideService(Scope.Scope, scope)
        )
      )
      await flush()
    })

    // Raw gestureRecognizers prop must NOT leak to NitroUI View
    expect(container.querySelector("[data-nitro-view='true']")?.getAttribute("data-has-raw-gestures")).toBe("false")

    expect(viewHandles.length).toBe(1)
    const handle = viewHandles[0]!
    expect(handle.isUserInteractionEnabled).toBe(true)
    expect(handle.setGestureRecognizersCalls.length).toBe(1)
    expect(createdTaps.length).toBe(1)
    expect(createdLongPresses.length).toBe(1)
    expect(createdPans.length).toBe(0)
    expect(createdLongPresses[0]!.minimumPressDuration).toBe(0.4)

    const tap0 = createdTaps[0]!
    const lp0 = createdLongPresses[0]!

    // Initial tap triggers v1 closure
    await act(async () => {
      tap0.fire(handle, GestureRecognizerState.Ended, 2)
      await flush()
    })
    expect(container.querySelector("[data-log='true']")?.textContent).toBe("tap:v1:2")

    // LongPress: Changed is filtered by `states`, Ended returns `undefined` -> noop, Began dispatches
    await act(async () => {
      lp0.fire(handle, GestureRecognizerState.Changed)
      lp0.fire(handle, GestureRecognizerState.Ended)
      lp0.fire(handle, GestureRecognizerState.Began)
      await flush()
    })
    expect(container.querySelector("[data-log='true']")?.textContent).toBe("tap:v1:2,lp:1")

    // Update label ONLY (gesture config unchanged): no new recognizers, no extra setGestureRecognizers, fresh closure!
    await act(async () => {
      ;(container.querySelector("[data-btn='update-label']") as HTMLButtonElement).click()
      await flush()
    })
    expect(handle.setGestureRecognizersCalls.length).toBe(1)
    await act(async () => {
      tap0.fire(handle, GestureRecognizerState.Ended, 1)
      await flush()
    })
    expect(container.querySelector("[data-log='true']")?.textContent).toBe("tap:v1:2,lp:1,tap:v2:1")

    // Mutate tap options in-place via `changes` without recreating or calling setGestureRecognizers
    await act(async () => {
      ;(container.querySelector("[data-btn='toggle-enabled']") as HTMLButtonElement).click()
      await flush()
    })
    expect(createdTaps.length).toBe(1)
    expect(tap0.disposed).toBe(false)
    expect(tap0.isEnabled).toBe(false)
    expect(tap0.numberOfTapsRequired).toBe(2)
    expect(handle.setGestureRecognizersCalls.length).toBe(1)

    // Enable conditional Pan recognizer -> adds Pan while keeping existing Tap & LongPress alive
    await act(async () => {
      ;(container.querySelector("[data-btn='toggle-draggable']") as HTMLButtonElement).click()
      await flush()
    })
    expect(createdTaps.length).toBe(1)
    expect(createdLongPresses.length).toBe(1)
    expect(createdPans.length).toBe(1)
    expect(handle.setGestureRecognizersCalls.length).toBe(2)
    expect(handle.recognizers.length).toBe(3)

    const pan0 = createdPans[0]!
    // Pan in default "parent" coordinateSpace; Changed is skipped by `states`
    await act(async () => {
      pan0.fire(handle, GestureRecognizerState.Changed, { x: 99, y: 0 }, { x: 99, y: 0 })
      pan0.fire(handle, GestureRecognizerState.Ended, { x: 42, y: 10 }, { x: 120, y: 0 })
      await flush()
    })
    expect(pan0.lastTranslationTarget).toBe(handle.parent)
    expect(pan0.lastVelocityTarget).toBe(handle.parent)
    expect(container.querySelector("[data-log='true']")?.textContent).toBe(
      "tap:v1:2,lp:1,tap:v2:1,pan:42:120"
    )

    // Switch coordinateSpace to "self" in-place (no new Pan instance, no setGestureRecognizers call)
    await act(async () => {
      ;(container.querySelector("[data-btn='switch-space']") as HTMLButtonElement).click()
      await flush()
    })
    expect(createdPans.length).toBe(1)
    expect(handle.setGestureRecognizersCalls.length).toBe(2)
    await act(async () => {
      pan0.fire(handle, GestureRecognizerState.Began, { x: 5, y: 0 }, { x: 10, y: 0 })
      await flush()
    })
    expect(pan0.lastTranslationTarget).toBe(handle)
    expect(pan0.lastVelocityTarget).toBe(handle)

    // Disable conditional Pan recognizer -> disposes Pan, keeps Tap & LongPress alive
    await act(async () => {
      ;(container.querySelector("[data-btn='toggle-draggable']") as HTMLButtonElement).click()
      await flush()
    })
    expect(pan0.disposed).toBe(true)
    expect(tap0.disposed).toBe(false)
    expect(lp0.disposed).toBe(false)
    expect(handle.recognizers.length).toBe(2)
    expect(handle.setGestureRecognizersCalls.length).toBe(3)

    // Unmount -> clears recognizers, disposes remaining recognizers, restores isUserInteractionEnabled
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
      await flush()
    })
    expect(handle.recognizers).toEqual([])
    expect(tap0.disposed).toBe(true)
    expect(lp0.disposed).toBe(true)
    expect(handle.isUserInteractionEnabled).toBe(false)
  } finally {
    await act(async () => {
      root.unmount()
    })
    container.remove()
  }
})

test("View with empty or falsy gestureRecognizers attaches no mount", async () => {
  const Screen = React.component({
    name: "NoGestureScreen",
    model: Schema.Struct({}),
    message: Schema.Never
  }).make({
    init: () => ({}),
    update: {},
    view: (h) =>
      View(h, {
        props: {
          gestureRecognizers: [false, null, undefined]
        }
      })
  })

  const host = ReactHost.makeHost()
  const scope = Effect.runSync(Scope.make())
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)

  try {
    await act(async () => {
      root.render(createElement(host.Root))
    })

    await act(async () => {
      await Effect.runPromise(
        Renderer.mount(Screen, {}, host.container).pipe(
          Effect.provide(host.layer),
          Effect.provideService(Scope.Scope, scope)
        )
      )
      await flush()
    })

    expect(viewHandles.length).toBe(0)
    expect(createdTaps.length).toBe(0)
  } finally {
    await act(async () => {
      root.unmount()
    })
    await Effect.runPromise(Scope.close(scope, Exit.void))
    container.remove()
  }
})

test("Gesture.Attach works in Effect UI Scene tests without a native runtime", async () => {
  const Msg = UiSchema.TaggedEnum({
    Tapped: {}
  })

  const Row = React.component({
    name: "SceneRow",
    model: Schema.Struct({ count: Schema.Number }),
    message: Msg
  }).make({
    init: () => ({ count: 0 }),
    update: {
      Tapped: ($) => $.evolve({ count: (n) => n + 1 })
    },
    view: (h, model) =>
      View(h, {
        props: {
          gestureRecognizers: [Gesture.tap(Msg.Tapped())]
        }
      }).children(`count:${model.count}`)
  })

  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const s = yield* Scene.make(Row, {})
        s.expect(Locator.text("count:0"))
          .toExist()
          .expectMount(Gesture.Attach({ recognizers: [{ key: "tap:0", kind: "tap" }] }))
          .mounted(Gesture.Attach, {
            key: "tap:0",
            event: {
              _tag: "Tap",
              state: GestureRecognizerState.Ended,
              numberOfTouches: 1
            }
          })
          .expect(Locator.text("count:1"))
          .toExist()
      })
    )
  )
})

test("Gesture.pan axis lock wires, updates, and clears gestureRecognizerShouldBegin in place", async () => {
  const Msg = UiSchema.TaggedEnum({
    Panned: {},
    SetAxis: { axis: Schema.UndefinedOr(Schema.Literals(["horizontal", "vertical"])) }
  })

  const Screen = React.component({
    name: "PanAxisScreen",
    model: Schema.Struct({
      axis: Schema.UndefinedOr(Schema.Literals(["horizontal", "vertical"]))
    }),
    message: Msg
  }).make({
    init: () => ({ axis: "horizontal" as "horizontal" | "vertical" | undefined }),
    update: {
      Panned: ($) => $,
      SetAxis: ($, { axis }) => $.evolve({ axis: () => axis })
    },
    view: (h, model) =>
      View(h, {
        props: {
          gestureRecognizers: [
            Gesture.pan(
              {
                key: "swipe",
                ...(model.axis !== undefined ? { axis: model.axis } : {})
              },
              Msg.Panned()
            )
          ]
        }
      }).children(
        h.button
          .props({
            "data-btn": "vertical",
            onClick: h.event(Msg.SetAxis({ axis: "vertical" }))
          })
          .children("vertical"),
        h.button
          .props({
            "data-btn": "clear",
            onClick: h.event(Msg.SetAxis({ axis: undefined }))
          })
          .children("clear")
      )
  })

  const host = ReactHost.makeHost()
  const scope = Effect.runSync(Scope.make())
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)

  try {
    await act(async () => {
      root.render(createElement(host.Root))
    })

    await act(async () => {
      await Effect.runPromise(
        Renderer.mount(Screen, {}, host.container).pipe(
          Effect.provide(host.layer),
          Effect.provideService(Scope.Scope, scope)
        )
      )
      await flush()
    })

    expect(createdPans.length).toBe(1)
    expect(viewHandles.length).toBe(1)
    const pan = createdPans[0]!
    const handle = viewHandles[0]!
    expect(pan.gestureRecognizerShouldBegin).toBeTypeOf("function")

    // Horizontal axis: accepts horizontal translation, rejects vertical translation
    pan.nextTranslation = { x: -24, y: 4 }
    expect(pan.gestureRecognizerShouldBegin!(pan, handle)).toBe(true)
    pan.nextTranslation = { x: 3, y: 18 }
    expect(pan.gestureRecognizerShouldBegin!(pan, handle)).toBe(false)

    // Zero translation falls back to velocity
    pan.nextTranslation = { x: 0, y: 0 }
    pan.nextVelocity = { x: 250, y: 20 }
    expect(pan.gestureRecognizerShouldBegin!(pan, handle)).toBe(true)
    pan.nextVelocity = { x: 10, y: 200 }
    expect(pan.gestureRecognizerShouldBegin!(pan, handle)).toBe(false)

    // Switch to vertical in-place without recreating recognizer or re-calling setGestureRecognizers
    await act(async () => {
      ;(container.querySelector("[data-btn='vertical']") as HTMLButtonElement).click()
      await flush()
    })
    expect(createdPans.length).toBe(1)
    expect(handle.setGestureRecognizersCalls.length).toBe(1)
    pan.nextTranslation = { x: 3, y: 18 }
    expect(pan.gestureRecognizerShouldBegin!(pan, handle)).toBe(true)
    pan.nextTranslation = { x: 24, y: 4 }
    expect(pan.gestureRecognizerShouldBegin!(pan, handle)).toBe(false)

    // Clear axis -> clears gestureRecognizerShouldBegin to undefined in place
    await act(async () => {
      ;(container.querySelector("[data-btn='clear']") as HTMLButtonElement).click()
      await flush()
    })
    expect(createdPans.length).toBe(1)
    expect(handle.setGestureRecognizersCalls.length).toBe(1)
    expect(pan.gestureRecognizerShouldBegin).toBeUndefined()
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
      root.unmount()
    })
    container.remove()
  }
})
