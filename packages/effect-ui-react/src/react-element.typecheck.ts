// Compile-time checks run by `pnpm build`; this file is not imported by the app.
import { Button } from "@base-ui/react/button"
import { Checkbox } from "@base-ui/react/checkbox"
import { Field } from "@base-ui/react/field"
import { Input } from "@base-ui/react/input"
import { Command, Component, Mount, Renderer, View } from "effect/ui"
import { Html } from "effect/ui/html"
import { Context, Effect, Layer, Schema } from "effect"
import type { ComponentType, ReactElement, ReactNode, Ref } from "react"
import { expectTypeOf } from "vitest"
import * as React from "./React"
import * as ReactHost from "./ReactHost"
import * as NitroHost from "./nitro-ui/NitroHost"
import { ColorScheme, ColorSchemeProvider, type ColorSchemeRequirement } from "./nitro-ui/ColorScheme"
import * as ReactDomHost from "./dom/ReactDomHost"

type Message =
  | { readonly _tag: "Changed"; readonly value: string }
  | { readonly _tag: "Toggled"; readonly checked: boolean }
  | { readonly _tag: "Volume"; readonly volume: number }
  | { readonly _tag: "Pressed" }

function Slider(_props: {
  value: number
  disabled?: boolean
  formatValue?: (v: number) => string
  onValueChange?: (v: number) => void
  icon?: ReactNode
  renderThumb?: (v: number) => ReactNode
  children?: ReactNode
}) {
  return null
}

function Optional(_props: { label?: string; onClick?: () => void }) {
  return null
}

function Required(_props: { title: string; onSave?: () => void; children?: ReactNode }) {
  return null
}

function MouseTracker(_props: {
  children: (pos: { x: number; y: number }) => ReactNode
}) {
  return null
}

function Disclosure(_props: {
  children?: ReactNode | ((state: { open: boolean }) => ReactNode)
}) {
  return null
}

function StringOnlyText(_props: {
  readonly color?: number
  readonly children?: string | string[]
}) {
  return null
}

class FetchRouteLabel extends Command.Service<FetchRouteLabel>()("test/FetchRouteLabel", {
  success: Schema.String
}) {}

class MountService extends Context.Service<MountService, { readonly tag: string }>()(
  "test/MountService"
) {}

interface FancyHandle {
  readonly focusFancy: () => void
}

function FancyComp(_props: {
  readonly label: string
  readonly ref?: Ref<FancyHandle> | undefined
}) {
  return null
}

function NativeOnMountComp(_props: { readonly onMount?: () => void }) {
  return null
}

function RouteSlot(_props: {
  readonly route: string
  readonly Component: ComponentType<{ readonly route: string }>
}) {
  return null
}

function TypedInput(_props: {
  ref?: Ref<HTMLInputElement>
  value: string
}) {
  return null
}

export function checkBaseReactTypes(h: React.H<Message>, container: HTMLElement) {
  // Static and callback h.render (returns ReactElement when R = never, and bubbles R when non-never)
  expectTypeOf(h.render(h.strong("Label"))).toEqualTypeOf<ReactElement>()
  expectTypeOf(
    h.render(h.el(Required).props({ title: "Label" }).children("Child"))
  ).toEqualTypeOf<ReactElement>()

  // Service requirements inside static h.render(view), dynamic h.render(fn), and function-as-child bubble up.
  const serviceChild = new View.ContainerBuilder<Message, "ExampleService">("div")
  const sliderBase = h.el(Slider)
  expectTypeOf<View.Requirements<typeof sliderBase>>().toEqualTypeOf<never>()

  const withStaticRenderService = h.el(Slider).props({
    value: 50,
    icon: h.render(h.div(serviceChild))
  })
  expectTypeOf<View.Requirements<typeof withStaticRenderService>>().toEqualTypeOf<"ExampleService">()

  const withDynamicRenderService = h.el(Slider).props({
    value: 50,
    renderThumb: h.render((v) => {
      expectTypeOf(v).toEqualTypeOf<number>()
      return h.div(serviceChild)
    })
  })
  expectTypeOf<View.Requirements<typeof withDynamicRenderService>>().toEqualTypeOf<"ExampleService">()

  const withFnChildService = h.el(MouseTracker).children((pos) => {
    expectTypeOf(pos).toEqualTypeOf<{ x: number; y: number }>()
    return h.div(serviceChild)
  })
  expectTypeOf<View.Requirements<typeof withFnChildService>>().toEqualTypeOf<"ExampleService">()

  // Children service requirements bubble up for both intrinsic tags and components.
  const withCompChildService = h.el(Required).props({ title: "With service" }).children(serviceChild)
  expectTypeOf<View.Requirements<typeof withCompChildService>>().toEqualTypeOf<"ExampleService">()

  const withDivChildService = h.div.children(serviceChild)
  expectTypeOf<View.Requirements<typeof withDivChildService>>().toEqualTypeOf<"ExampleService">()

  const withDivShorthandService = h.div(serviceChild)
  expectTypeOf<View.Requirements<typeof withDivShorthandService>>().toEqualTypeOf<"ExampleService">()

  // Intrinsic JSX tag shorthands via Proxy (h.div, h.form, h.input, h.hr) + h.el("custom-tag").
  const inputRef = React.ref<HTMLInputElement>("Draft")
  const divRef = React.ref<HTMLDivElement>("Box")
  const numRef = Renderer.ref<number>("Num")

  h.div
    .props({
      className: "space-y-4",
      "data-panel": "todos",
      style: { marginTop: "1rem" },
      onClick: h.event((event) => {
        expectTypeOf(event.clientX).toEqualTypeOf<number>()
        expectTypeOf(event.currentTarget).toEqualTypeOf<EventTarget & HTMLDivElement>()
        return { _tag: "Pressed" }
      })
    })
    .children(
      h.form
        .props({
          onSubmit: h.event({ _tag: "Pressed" }, { preventDefault: true })
        })
        .children(
          h.input
            .ref(inputRef)
            .props({
              type: "text",
              value: "hello",
              onChange: h.event((event) => {
                expectTypeOf(event.currentTarget.value).toEqualTypeOf<string>()
                return { _tag: "Changed", value: event.currentTarget.value }
              })
            })
        ),
      h.hr,
      h.el("custom-tag").props({ foo: 123 }).children("custom")
    )

  // Custom React components via h.el(Component) with .props(), .key(), .children(), h.event, and h.render.
  h.el(Slider)
    .key("volume")
    .props({
      value: 50,
      disabled: false,
      formatValue: (v) => {
        expectTypeOf(v).toEqualTypeOf<number>()
        return `${v}%`
      },
      onValueChange: h.event((v) => {
        expectTypeOf(v).toEqualTypeOf<number>()
        return { _tag: "Volume", volume: v }
      }),
      icon: h.render(h.span("vol")),
      renderThumb: h.render((v) => {
        expectTypeOf(v).toEqualTypeOf<number>()
        return h.strong(`${v}`)
      })
    })
    .children("Master volume")

  // Base UI components infer callback args and state selectors directly.
  h.el(Checkbox.Root).props({
    checked: true,
    className: (state) => {
      expectTypeOf(state.checked).toEqualTypeOf<boolean>()
      return state.checked ? "checked" : "unchecked"
    },
    onCheckedChange: h.event((checked, details) => {
      expectTypeOf(checked).toEqualTypeOf<boolean>()
      expectTypeOf(details).not.toBeAny()
      return { _tag: "Toggled", checked }
    })
  })

  h.el(Field.Root).children(
    h.el(Field.Label).children("Add todo:"),
    h.el(Input)
      .ref(inputRef)
      .props({
        value: "hi",
        onValueChange: h.event((value) => {
          expectTypeOf(value).toEqualTypeOf<string>()
          return { _tag: "Changed", value }
        })
      })
  )

  h.el(Button)
    .props({
      type: "button",
      onClick: h.event({ _tag: "Pressed" })
    })
    .children("[Clear Completed]")

  // Base UI `render` prop accepts both static and callback `h.render(...)` returning ReactElement.
  h.el(Button)
    .props({
      nativeButton: false,
      render: h.render(h.a.props({ href: "/home" }))
    })
    .children("Home")

  h.el(Button)
    .props({
      nativeButton: false,
      render: h.render((props, state) => {
        expectTypeOf(state.disabled).toEqualTypeOf<boolean>()
        return h.a.spread(props).props({ href: "/home" })
      })
    })
    .children("Home")

  h.el(Optional)
  h.el(Required).props({ title: "Save", onSave: h.event({ _tag: "Pressed" }) })
  h.el(TypedInput).ref(inputRef).props({ value: "hi" })
  h.el(Input).ref((_el) => {}).props({ value: "hi" })
  h.el(StringOnlyText).props({ color: 0xffffffff }).children("Hello")

  // Function-as-child works directly via .children(fn) without h.render.
  const tracker = h.el(MouseTracker).children((pos) => {
    expectTypeOf(pos).toEqualTypeOf<{ x: number; y: number }>()
    return h.span(`${pos.x}, ${pos.y}`)
  })
  expectTypeOf<View.Requirements<typeof tracker>>().toEqualTypeOf<never>()

  h.el(Disclosure).children(h.span("Always shown"))
  h.el(Disclosure).children(h.div)
  h.el(Disclosure).children(({ open }) => {
    expectTypeOf(open).toEqualTypeOf<boolean>()
    return h.strong(open ? "Open" : "Closed")
  })

  // @ts-expect-error Invalid prop on intrinsic element is rejected.
  h.div.props({ unknownIntrinsicProp: 123 })
  // @ts-expect-error Style expects CSSProperties, not a raw CSS string.
  h.div.props({ style: "color: red" })
  // @ts-expect-error Void intrinsic element has no children method.
  h.input.children("nope")
  // @ts-expect-error Childless component has no children method.
  h.el(Optional).children("nope")
  // @ts-expect-error children is not passed inside .props().
  h.div.props({ children: "nope" })
  // @ts-expect-error key is not passed inside .props().
  h.div.props({ key: "nope" })
  // @ts-expect-error ref is not passed inside .props().
  h.div.props({ ref: divRef })
  // @ts-expect-error MouseTracker requires a callback child, not static markup.
  h.el(MouseTracker).children(h.span("Static"))
  // @ts-expect-error Prop values are checked against the component.
  h.el(Required).props({ title: 123 })
  // @ts-expect-error Unknown props are rejected.
  h.el(Required).props({ title: "Save", unknownProp: true })
  // @ts-expect-error h.event (returning void) is rejected on non-void selectors.
  h.el(Slider).props({ value: 50, formatValue: h.event((v: number) => ({ _tag: "Volume", volume: v })) })
  // @ts-expect-error Ref element type must match the intrinsic element's ref target.
  h.input.ref(divRef)
  // @ts-expect-error Ref element type must match the component's ref target.
  h.el(TypedInput).ref(divRef)
  // @ts-expect-error Non-element refs are rejected for element-targeted components.
  h.el(Input).ref(numRef)
  // @ts-expect-error Components without a ref prop reject Effect UI refs.
  h.el(Required).ref(divRef)

  // ReactDomHost mounts React.component directly.
  const Widget = React.component({
    name: "Widget",
    model: Schema.Void,
    message: Schema.Never
  }).make({
    init: () => undefined,
    update: {},
    view: (rh) =>
      rh.div
        .props({ className: "ok" })
        .children(
          "hi",
          rh.el("span").props({ className: "nested" }).children("ok"),
          rh.el(Optional).props({ label: "comp" })
        )
  })
  ReactDomHost.mount(Widget, {}, container)

  // h.component for React components taking a Component prop.
  const RoutePage = React.component({
    name: "RoutePage",
    props: Schema.Struct({ route: Schema.String }),
    model: Schema.Struct({}),
    message: Schema.Never
  }).make({
    init: () => ({}),
    update: {},
    view: (rh) => rh.span(rh.props.route)
  })

  const ServiceRoutePage = React.component({
    name: "ServiceRoutePage",
    props: Schema.Struct({ route: Schema.String }),
    model: Schema.Struct({}),
    message: Schema.Struct({ _tag: Schema.Literal("Done") })
  }).make({
    init: () => ({}),
    update: {
      Done: ($) => $.run(FetchRouteLabel.make({}).pipe(Command.asNoop))
    },
    view: (rh) => rh.span(rh.props.route)
  })

  const ExtraPropsPage = React.component({
    name: "ExtraPropsPage",
    props: Schema.Struct({ route: Schema.String, count: Schema.Number }),
    model: Schema.Struct({}),
    message: Schema.Never
  }).make({
    init: () => ({}),
    update: {},
    view: (rh) => rh.span(`${rh.props.route}:${rh.props.count}`)
  })

  const HtmlOnlyPage = Html.component({
    name: "HtmlOnlyPage",
    props: Schema.Struct({ route: Schema.String }),
    model: Schema.Struct({}),
    message: Schema.Never
  }).make({
    init: () => ({}),
    update: {},
    view: (hh) => hh.span(hh.props.route)
  })

  const routePlain = h.el(RouteSlot).props({
    route: "/home",
    Component: h.component(RoutePage)
  })
  expectTypeOf<View.Requirements<typeof routePlain>>().toEqualTypeOf<never>()

  const routeWithService = h.el(RouteSlot).props({
    route: "/home",
    Component: h.component(ServiceRoutePage)
  })
  expectTypeOf<View.Requirements<typeof routeWithService>>().toEqualTypeOf<FetchRouteLabel>()

  const routeWithRenderFn = h.el(RouteSlot).props({
    route: "/home",
    Component: h.component((ch, props) => {
      expectTypeOf(props).toEqualTypeOf<{ readonly route: string }>()
      return ServiceRoutePage(ch, { props: { route: props.route } })
    })
  })
  expectTypeOf<View.Requirements<typeof routeWithRenderFn>>().toEqualTypeOf<FetchRouteLabel>()

  // @ts-expect-error Effect component requires `count` prop that RouteSlot does not pass.
  h.el(RouteSlot).props({ route: "/home", Component: h.component(ExtraPropsPage) })
  // @ts-expect-error Non-React vocabulary components cannot be bridged with h.component.
  h.component(HtmlOnlyPage)

  // onMount typing, node checking, and Effect service requirement bubbling.
  const DrawCanvas = Mount.make(
    "DrawCanvas",
    { args: { points: Schema.Array(Schema.Number) } },
    (_canvas: HTMLCanvasElement) => Effect.succeed(Component.noop)
  )
  const MeasureWidth = Mount.make("MeasureWidth", {}, (el: HTMLElement) =>
    Effect.sync(() => el.offsetWidth)
  )
  const ServiceMount = Mount.make("ServiceMount", {}, (_el: HTMLElement) =>
    Effect.gen(function* () {
      yield* MountService
      return Component.noop
    })
  )
  const FancyHandleMount = Mount.make("FancyHandleMount", {}, (handle: FancyHandle) =>
    Effect.gen(function* () {
      yield* MountService
      handle.focusFancy()
      return Component.noop
    })
  )

  const canvasMounted = h.canvas.onMount(DrawCanvas({ points: [1, 2, 3] }))
  expectTypeOf<View.Requirements<typeof canvasMounted>>().toEqualTypeOf<never>()

  const divMeasured = h.div.onMount(
    MeasureWidth().pipe(Mount.map((volume) => ({ _tag: "Volume" as const, volume })))
  )
  expectTypeOf<View.Requirements<typeof divMeasured>>().toEqualTypeOf<never>()

  const divServiceMount = h.div.onMount(ServiceMount())
  expectTypeOf<View.Requirements<typeof divServiceMount>>().toEqualTypeOf<MountService>()

  const divOptionalMount = h.div.onMount(Math.random() > 0.5 ? ServiceMount() : undefined)
  expectTypeOf<View.Requirements<typeof divOptionalMount>>().toEqualTypeOf<MountService>()

  const fancyMounted = h.el(FancyComp).props({ label: "ok" }).onMount(FancyHandleMount())
  expectTypeOf<View.Requirements<typeof fancyMounted>>().toEqualTypeOf<MountService>()

  // Native `onMount` React prop stays cleanly in `.props()`, separate from Effect `.onMount()`.
  h.el(NativeOnMountComp).props({ onMount: () => {} })

  // @ts-expect-error HTMLCanvasElement mount is rejected on a div element.
  h.div.onMount(DrawCanvas({ points: [] }))
  // @ts-expect-error Unmapped mount result (number) is rejected by onMount.
  h.div.onMount(MeasureWidth())
  // @ts-expect-error HTMLCanvasElement mount is rejected on an input component.
  h.el(TypedInput).props({ value: "hi" }).onMount(DrawCanvas({ points: [] }))
  // @ts-expect-error HTMLElement mount is rejected on a custom imperative-handle component.
  h.el(FancyComp).props({ label: "bad" }).onMount(ServiceMount())
}

// Hosts supply renderer services, never application shared-state owners.
function colorSchemeProviderRequirements() {
  const Reader = React.component({
    name: "RequiredSchemeReader",
    model: Schema.Null,
    message: Schema.Never,
    reads: { scheme: ColorScheme }
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => h.span(h.reads.scheme)
  })
  const host = ReactHost.make()
  const missingProvider = ReactHost.mount(Reader, {}, host)
  expectTypeOf<Layer.Services<typeof missingProvider>>().toEqualTypeOf<ColorSchemeRequirement>()

  const App = React.component({
    name: "ExplicitSchemeRoot",
    model: Schema.Null,
    message: Schema.Never
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => ColorSchemeProvider(h, { view: () => Reader(h, {}) })
  })
  const platformProvided = NitroHost.mount(Reader, {}, host)
  expectTypeOf<Layer.Services<typeof platformProvided>>().toEqualTypeOf<never>()

  class PropsService extends Context.Service<PropsService, { readonly name: string }>()("typecheck/PropsService") {}
  const serviceProps = Effect.map(PropsService, () => ({}))
  const platformWithServices = NitroHost.mount(Reader, serviceProps, host)
  expectTypeOf<Layer.Services<typeof platformWithServices>>().toEqualTypeOf<PropsService>()

  const provided = ReactHost.mount(App, {}, host)
  expectTypeOf<Layer.Services<typeof provided>>().toEqualTypeOf<never>()
}
