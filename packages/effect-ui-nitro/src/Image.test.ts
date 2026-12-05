// @vitest-environment happy-dom
import { Renderer, UiSchema } from "effect/ui"
import { Effect, Exit, Schema, Scope } from "effect"
import { act, createElement } from "react"
import { createRoot } from "react-dom/client"
import { beforeEach, expect, test, vi } from "vitest"
import { React, ReactHost } from "effect-ui-react"
import { handles, resetNitroRendererMock } from "./testing/NitroRendererMock"

vi.mock("nitro-ui-renderer", async () => (await import("./testing/NitroRendererMock")).makeNitroRendererMock())

vi.mock("nitro-ui-navigation", () => ({
  NavigationContainer: () => null,
  createStackNavigator: () => ({ Navigator: () => null, Screen: () => null })
}))

const {
  Gesture,
  Image,
  MaskedView,
  Text,
  View
} = await import("./index")

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const flush = () => new Promise((resolve) => setTimeout(resolve, 10))

beforeEach(() => {
  resetNitroRendererMock()
})

test("Image and MaskedView render props, maskElement, children, and Gesture recognizers", async () => {
  const Msg = UiSchema.TaggedEnum({
    TappedImage: {},
    TappedMask: {}
  })

  const Screen = React.component({
    name: "ImageAndMaskScreen",
    model: Schema.Struct({
      imageTaps: Schema.Number,
      maskTaps: Schema.Number
    }),
    message: Msg
  }).make({
    init: () => ({ imageTaps: 0, maskTaps: 0 }),
    update: {
      TappedImage: ($) => $.evolve({ imageTaps: (n) => n + 1 }),
      TappedMask: ($) => $.evolve({ maskTaps: (n) => n + 1 })
    },
    view: (h, model) =>
      MaskedView(h, {
        props: {
          layout: { width: 120, height: 120 },
          maskElement: View(h, {
            props: { style: { cornerRadius: 60, background: 0xffffffff } }
          }).children(Text(h).children("mask")),
          gestureRecognizers: [Gesture.tap(Msg.TappedMask())]
        }
      }).children(
        Image(h, {
          props: {
            resizeMode: "cover",
            recyclingKey: "avatar-1",
            gestureRecognizers: [Gesture.tap(Msg.TappedImage())]
          }
        }),
        Text(h).children(`img:${model.imageTaps},mask:${model.maskTaps}`)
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

    const maskedEl = container.querySelector("[data-nitro-masked-view='true']")
    expect(maskedEl?.getAttribute("data-has-raw-gestures")).toBe("false")
    expect(maskedEl?.querySelector("[data-nitro-mask-slot='true']")?.textContent).toBe("mask")

    const contentEl = maskedEl?.querySelector("[data-nitro-masked-content='true']")
    const imgEl = contentEl?.querySelector("[data-nitro-image='true']")
    expect(imgEl?.getAttribute("data-resize-mode")).toBe("cover")
    expect(imgEl?.getAttribute("data-recycling-key")).toBe("avatar-1")
    expect(imgEl?.getAttribute("data-has-raw-gestures")).toBe("false")

    const statusEl = contentEl?.querySelector("[data-nitro-text='true']")
    expect(statusEl?.textContent).toBe("img:0,mask:0")

    const imageHandle = handles.find((handle) => handle.kind === "Image")
    const maskedHandle = handles.find((handle) => handle.kind === "MaskedView")
    expect(imageHandle?.recognizers.length).toBe(1)
    expect(maskedHandle?.recognizers.length).toBe(1)

    await act(async () => {
      imageHandle!.recognizers[0]!.fire(imageHandle!)
      maskedHandle!.recognizers[0]!.fire(maskedHandle!)
      await flush()
    })
    expect(statusEl?.textContent).toBe("img:1,mask:1")
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
      root.unmount()
    })
    container.remove()
  }
})
