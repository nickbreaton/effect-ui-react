// @vitest-environment happy-dom
import { Command, Mount, Renderer, UiSchema } from "effect/ui"
import { Effect, Exit, Option, Queue, Schema, Scope, Stream } from "effect"
import { act, createElement, useImperativeHandle, type ReactNode, type Ref } from "react"
import { createRoot } from "react-dom/client"
import { expect, test, vi } from "vitest"
import { React, ReactHost, ReactRefs } from "effect-ui-react"
// Loads the DOM intrinsics (`h.div`, `h.button`, ...) these fixtures render in happy-dom.
import type {} from "effect-ui-react/dom"

interface MockViewHandle {
  readonly kind: "mock-view"
  readonly triggerTap: () => void
  onTap?: (() => void) | undefined
}

vi.mock("nitro-ui-renderer", () => {
  const MockNitroView = ({
    layout,
    style,
    children,
    ref
  }: {
    readonly layout?: Record<string, unknown>
    readonly style?: Record<string, unknown>
    readonly children?: ReactNode
    readonly ref?: Ref<MockViewHandle>
  }) => {
    useImperativeHandle(
      ref,
      () => {
        const handle: MockViewHandle = {
          kind: "mock-view",
          triggerTap() {
            handle.onTap?.()
          }
        }
        return handle
      },
      []
    )
    return createElement(
      "div",
      {
        "data-nitro-view": "true",
        "data-layout": layout ? JSON.stringify(layout) : undefined,
        "data-style": style ? JSON.stringify(style) : undefined
      },
      children
    )
  }
  return { View: MockNitroView }
})

vi.mock("nitro-ui-navigation", () => ({
  NavigationContainer: () => null,
  createStackNavigator: () => ({ Navigator: () => null, Screen: () => null })
}))

const { View } = await import("./index")

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const flush = () => new Promise((resolve) => setTimeout(resolve, 10))

test("nitro-ui View supports fluent props, nested children, refs, and onMount messages", async () => {
  const handles: Array<MockViewHandle> = []

  const OnTap = Mount.makeStream("OnTap", {}, (view) =>
    Stream.callback<void>((queue) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          const handle = view as unknown as MockViewHandle
          handles.push(handle)
          handle.onTap = () => {
            Queue.offerUnsafe(queue, undefined)
          }
          return handle
        }),
        (handle) =>
          Effect.sync(() => {
            handle.onTap = undefined
          })
      )
    )
  )

  const boxRef = Renderer.ref<MockViewHandle>("box")
  const resolvedKinds: Array<string> = []

  const InspectRef = Command.make("InspectRef", {}, () =>
    Effect.gen(function* () {
      const resolved = yield* ReactRefs.lookup(boxRef)
      if (Option.isSome(resolved)) {
        resolvedKinds.push(resolved.value.kind)
      }
    })
  )

  const Msg = UiSchema.TaggedEnum({
    Tapped: {}
  })

  const Screen = React.component({
    name: "NitroViewScreen",
    model: Schema.Struct({ taps: Schema.Number }),
    message: Msg
  }).make({
    init: ($) => $.set({ taps: 0 }).run(InspectRef.make().pipe(Command.asNoop)),
    update: {
      Tapped: ($) => $.evolve({ taps: (n) => n + 1 })
    },
    view: (h, model) =>
      View(h, {
        props: {
          layout: { flex: 1, flexDirection: "column" },
          style: { background: 0x000000ff }
        }
      })
        .onMount(OnTap().pipe(Mount.map(() => Msg.Tapped())))
        .children(
          View(h)
            .props({ layout: { padding: 12 } })
            .key("counter")
            .ref(boxRef as any)
            .children(h.span(`taps:${model.taps}`)),
          View(h)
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

    const views = container.querySelectorAll("[data-nitro-view='true']")
    expect(views.length).toBe(3)
    expect(views[0]?.getAttribute("data-layout")).toBe(JSON.stringify({ flex: 1, flexDirection: "column" }))
    expect(views[0]?.getAttribute("data-style")).toBe(JSON.stringify({ background: 0x000000ff }))
    expect(views[1]?.getAttribute("data-layout")).toBe(JSON.stringify({ padding: 12 }))
    expect(container.textContent).toBe("taps:0")
    expect(handles.length).toBe(1)
    expect(resolvedKinds).toEqual(["mock-view"])

    await act(async () => {
      handles[0]?.triggerTap()
      await flush()
    })

    expect(container.textContent).toBe("taps:1")
  } finally {
    await act(async () => {
      root.unmount()
    })
    await Effect.runPromise(Scope.close(scope, Exit.void))
    container.remove()
  }
})
