// Compile-time checks run by `pnpm build`; this file is not imported by the app.
import { Button } from "@base-ui/react/button"
import { Checkbox } from "@base-ui/react/checkbox"
import { Field } from "@base-ui/react/field"
import { Input } from "@base-ui/react/input"
import { Command, Component, Mount, Renderer, View } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Context, Effect, Schema } from "effect"
import type { ComponentType, ReactElement, ReactNode, Ref } from "react"
import { expectTypeOf } from "vitest"
import * as React from "./React"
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
}) { return null }

function Optional(_props: { label?: string; onClick?: () => void }) { return null }

function Required(_props: { title: string; onSave?: () => void; children?: ReactNode }) { return null }

function MouseTracker(_props: {
  children: (pos: { x: number; y: number }) => ReactNode
}) { return null }

function Disclosure(_props: {
  children?: ReactNode | ((state: { open: boolean }) => ReactNode)
}) { return null }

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
}) { return null }

export function checkBaseReactTypes(h: React.H<Message>, container: HTMLElement) {
  // Static and callback h.render (returns ReactElement when R = never, and bubbles R when non-never)
  expectTypeOf(h.render(h.element("strong", { children: "Label" }))).toEqualTypeOf<ReactElement>()
  expectTypeOf(
    h.render(h.element(Required, { title: "Label", children: "Child" }))
  ).toEqualTypeOf<ReactElement>()

  // Service requirements inside static h.render(view), dynamic h.render(fn), and function-as-child bubble up.
  const serviceChild = new View.ContainerBuilder<Message, "ExampleService">("div")
  expectTypeOf(
    h.element(Slider, {
      value: 50,
      icon: h.render(h.element("div", { children: [serviceChild] }))
    })
  ).toEqualTypeOf<View.Element<Message, "ExampleService">>()
  expectTypeOf(
    h.element(Slider, {
      value: 50,
      renderThumb: h.render((v) => {
        expectTypeOf(v).toEqualTypeOf<number>()
        return h.element("div", { children: [serviceChild] })
      })
    })
  ).toEqualTypeOf<View.Element<Message, "ExampleService">>()
  expectTypeOf(
    h.element(MouseTracker, {
      children: (pos) => {
        expectTypeOf(pos).toEqualTypeOf<{ x: number; y: number }>()
        return h.element("div", { children: [serviceChild] })
      }
    })
  ).toEqualTypeOf<View.Element<Message, "ExampleService">>()

  // Children service requirements bubble up through h.element for both intrinsic tags and components.
  expectTypeOf(
    h.element(Required, { title: "With service", children: [serviceChild] })
  ).toEqualTypeOf<View.Element<Message, "ExampleService">>()
  expectTypeOf(
    h.element("div", { children: [serviceChild] })
  ).toEqualTypeOf<View.Element<Message, "ExampleService">>()

  // Intrinsic JSX tag via h.element("div", ...) typed from React.JSX.IntrinsicElements.
  const inputRef = React.ref<HTMLInputElement>("Draft")
  const divRef = React.ref<HTMLDivElement>("Box")
  const numRef = Renderer.ref<number>("Num")

  h.element("div", {
    className: "space-y-4",
    "data-panel": "todos",
    style: { marginTop: "1rem" },
    onClick: h.event((event) => {
      expectTypeOf(event.clientX).toEqualTypeOf<number>()
      expectTypeOf(event.currentTarget).toEqualTypeOf<EventTarget & HTMLDivElement>()
      return { _tag: "Pressed" }
    }),
    children: [
      h.element("form", {
        onSubmit: h.event({ _tag: "Pressed" }, { preventDefault: true }),
        children: [
          h.element("input", {
            ref: inputRef,
            type: "text",
            value: "hello",
            onChange: h.event((event) => {
              expectTypeOf(event.currentTarget.value).toEqualTypeOf<string>()
              return { _tag: "Changed", value: event.currentTarget.value }
            })
          })
        ]
      }),
      h.element("hr")
    ]
  })

  // Custom React components via h.element(Component, ...) with h.event and h.render.
  h.element(Slider, {
    key: "volume",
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
    icon: h.render(h.element("span", { children: "vol" })),
    renderThumb: h.render((v) => {
      expectTypeOf(v).toEqualTypeOf<number>()
      return h.element("strong", { children: `${v}` })
    }),
    children: "Master volume"
  })

  // Base UI components infer callback args and state selectors directly.
  h.element(Checkbox.Root, {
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
  h.element(Field.Root, {
    children: [
      h.element(Field.Label, { children: "Add todo:" }),
      h.element(Input, {
        ref: inputRef,
        value: "hi",
        onValueChange: h.event((value) => {
          expectTypeOf(value).toEqualTypeOf<string>()
          return { _tag: "Changed", value }
        })
      })
    ]
  })
  h.element(Button, {
    type: "button",
    onClick: h.event({ _tag: "Pressed" }),
    children: "[Clear Completed]"
  })
  // Base UI `render` prop accepts both static and callback `h.render(...)` returning ReactElement.
  h.element(Button, {
    nativeButton: false,
    render: h.render(h.element("a", { href: "/home" })),
    children: "Home"
  })
  h.element(Button, {
    nativeButton: false,
    render: h.render((props, state) => {
      expectTypeOf(state.disabled).toEqualTypeOf<boolean>()
      return h.element("a", { ...props, href: "/home" })
    }),
    children: "Home"
  })

  h.element(Optional)
  h.element(Required, { title: "Save", onSave: h.event({ _tag: "Pressed" }) })
  h.element(TypedInput, { ref: inputRef, value: "hi" })
  h.element(Input, { ref: (_el) => {}, value: "hi" })

  // Function-as-child works directly without h.render.
  expectTypeOf(
    h.element(MouseTracker, {
      children: (pos) => {
        expectTypeOf(pos).toEqualTypeOf<{ x: number; y: number }>()
        return h.element("span", { children: `${pos.x}, ${pos.y}` })
      }
    })
  ).toEqualTypeOf<View.Element<Message, never>>()

  h.element(Disclosure, { children: h.element("span", { children: "Always shown" }) })
  h.element(Disclosure, { children: h.element("div") })
  h.element(Disclosure, {
    children: ({ open }) => {
      expectTypeOf(open).toEqualTypeOf<boolean>()
      return h.element("strong", { children: open ? "Open" : "Closed" })
    }
  })

  // @ts-expect-error Base React helper has only h.element, h.event, h.render (no h.div).
  h.div
  // @ts-expect-error Unknown JSX intrinsic tag is rejected.
  h.element("not-a-registered-tag", {})
  // @ts-expect-error Invalid prop on intrinsic element is rejected.
  h.element("div", { unknownIntrinsicProp: 123 })
  // @ts-expect-error Style expects CSSProperties, not a raw CSS string.
  h.element("div", { style: "color: red" })
  // @ts-expect-error MouseTracker requires a callback child, not static markup.
  h.element(MouseTracker, { children: h.element("span", { children: "Static" }) })
  // @ts-expect-error MouseTracker requires children.
  h.element(MouseTracker, {})
  // @ts-expect-error Required component props cannot be omitted.
  h.element(Required)
  // @ts-expect-error Prop values are checked against the component.
  h.element(Required, { title: 123 })
  // @ts-expect-error Unknown props are rejected.
  h.element(Required, { title: "Save", unknownProp: true })
  // @ts-expect-error h.event (returning void) is rejected on non-void selectors.
  h.element(Slider, { value: 50, formatValue: h.event((v: number) => ({ _tag: "Volume", volume: v })) })
  // @ts-expect-error Ref element type must match the intrinsic element's ref target.
  h.element("input", { ref: divRef })
  // @ts-expect-error Ref element type must match the component's ref target.
  h.element(TypedInput, { ref: divRef, value: "hi" })
  // @ts-expect-error Non-element refs are rejected for element-targeted components.
  h.element(Input, { ref: numRef, value: "hi" })
  // @ts-expect-error Components without a ref prop reject Effect UI refs.
  h.element(Required, { title: "Save", ref: divRef })

  // ReactDomHost mounts React.component directly.
  const Widget = React.component({
    name: "Widget",
    model: Schema.Void,
    message: Schema.Never
  }).make({
    init: () => undefined,
    update: {},
    view: (rh) => rh.element("div", { className: "ok", children: "hi" })
  })
  ReactDomHost.mount(Widget, {}, container)

  // h.component and React.toComponent for React components taking a Component prop.
  const RoutePage = React.component({
    name: "RoutePage",
    props: Schema.Struct({ route: Schema.String }),
    model: Schema.Struct({}),
    message: Schema.Never
  }).make({
    init: () => ({}),
    update: {},
    view: (rh) => rh.element("span", { children: rh.props.route })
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
    view: (rh) => rh.element("span", { children: rh.props.route })
  })

  const ExtraPropsPage = React.component({
    name: "ExtraPropsPage",
    props: Schema.Struct({ route: Schema.String, count: Schema.Number }),
    model: Schema.Struct({}),
    message: Schema.Never
  }).make({
    init: () => ({}),
    update: {},
    view: (rh) => rh.element("span", { children: `${rh.props.route}:${rh.props.count}` })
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

  expectTypeOf(
    h.element(RouteSlot, {
      route: "/home",
      Component: h.component(RoutePage)
    })
  ).toEqualTypeOf<View.Element<Message, never>>()

  expectTypeOf(
    h.element(RouteSlot, {
      route: "/home",
      Component: h.component(ServiceRoutePage)
    })
  ).toEqualTypeOf<View.Element<Message, FetchRouteLabel>>()

  const ServiceRouteReact = React.toComponent(ServiceRoutePage)
  expectTypeOf(
    h.element(RouteSlot, {
      route: "/home",
      Component: ServiceRouteReact
    })
  ).toEqualTypeOf<View.Element<Message, FetchRouteLabel>>()

  expectTypeOf(
    h.element(RouteSlot, {
      route: "/home",
      Component: h.component((ch, props) => {
        expectTypeOf(props).toEqualTypeOf<{ readonly route: string }>()
        return ServiceRoutePage(ch, { props: { route: props.route } })
      })
    })
  ).toEqualTypeOf<View.Element<Message, FetchRouteLabel>>()

  // @ts-expect-error Effect component requires `count` prop that RouteSlot does not pass.
  h.element(RouteSlot, { route: "/home", Component: h.component(ExtraPropsPage) })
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

  expectTypeOf(
    h.element("canvas", { onMount: DrawCanvas({ points: [1, 2, 3] }) })
  ).toEqualTypeOf<View.Element<Message, never>>()

  expectTypeOf(
    h.element("div", {
      onMount: MeasureWidth().pipe(Mount.map((volume) => ({ _tag: "Volume" as const, volume })))
    })
  ).toEqualTypeOf<View.Element<Message, never>>()

  expectTypeOf(
    h.element("div", { onMount: ServiceMount() })
  ).toEqualTypeOf<View.Element<Message, MountService>>()

  expectTypeOf(
    h.element("div", { onMount: Math.random() > 0.5 ? ServiceMount() : undefined })
  ).toEqualTypeOf<View.Element<Message, MountService>>()

  expectTypeOf(
    h.element(FancyComp, { label: "ok", onMount: FancyHandleMount() })
  ).toEqualTypeOf<View.Element<Message, MountService>>()

  h.element(NativeOnMountComp, { onMount: () => {} })

  // @ts-expect-error HTMLCanvasElement mount is rejected on a div element.
  h.element("div", { onMount: DrawCanvas({ points: [] }) })
  // @ts-expect-error Unmapped mount result (number) is rejected by onMount.
  h.element("div", { onMount: MeasureWidth() })
  // @ts-expect-error HTMLCanvasElement mount is rejected on an input component.
  h.element(TypedInput, { value: "hi", onMount: DrawCanvas({ points: [] }) })
  // @ts-expect-error HTMLElement mount is rejected on a custom imperative-handle component.
  h.element(FancyComp, { label: "bad", onMount: ServiceMount() })
}
