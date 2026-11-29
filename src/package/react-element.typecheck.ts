// Compile-time checks run by `pnpm build`; this file is not imported by the app.
import { Button } from "@base-ui/react/button"
import { Checkbox } from "@base-ui/react/checkbox"
import { Field } from "@base-ui/react/field"
import { Input } from "@base-ui/react/input"
import { Component, Mount, Renderer, View } from "@effect/ui"
import { Context, Effect } from "effect"
import type { ReactNode, Ref } from "react"
import { expectTypeOf } from "vitest"
import * as React from "./React"

type Message =
  | { readonly _tag: "Changed"; readonly value: string }
  | { readonly _tag: "Toggled"; readonly checked: boolean }
  | { readonly _tag: "Volume"; readonly volume: number }
  | { readonly _tag: "Pressed" }

class DemoService extends Context.Service<DemoService, { readonly tag: string }>()("DemoService") {}

function Slider(_props: {
  value: number
  disabled?: boolean
  formatValue?: (v: number) => string
  onValueChange?: (v: number) => void
  afterClose?: () => void
  icon?: ReactNode
  renderThumb?: (v: number) => ReactNode
  children?: ReactNode
}) { return null }

function Optional(_props: { label?: string; onClick?: () => void }) { return null }

function Required(_props: { title: string; onSave?: () => void; children?: ReactNode }) { return null }

function RequiredCallback(_props: { label: string; onConfirm: (ok: boolean) => void }) { return null }

function MouseTracker(_props: {
  children: (pos: { x: number; y: number }) => ReactNode
}) { return null }

function Disclosure(_props: {
  children?: ReactNode | ((state: { open: boolean }) => ReactNode)
}) { return null }

function TypedInput(_props: {
  ref?: Ref<HTMLInputElement>
  value: string
}) { return null }

export function checkReactTypes(h: React.H<Message>) {
  // Children service requirements bubble up through h.react and intrinsic builders.
  const serviceChild = new View.ContainerBuilder<Message, "ExampleService">("div")
  expectTypeOf<View.Requirements<ReturnType<typeof withServiceReact>>>().toEqualTypeOf<"ExampleService">()
  expectTypeOf<View.Requirements<ReturnType<typeof withServiceIntrinsic>>>().toEqualTypeOf<"ExampleService">()
  function withServiceReact() {
    return h.react(Required, { title: "With service" }).children(serviceChild)
  }
  function withServiceIntrinsic() {
    return h.div.prop("className", "wrap").children(serviceChild)
  }

  // Required props upfront + fluent `.prop`, `.props`, `.dispatch`, `.render`, `.key`, `.children`.
  h.react(Slider, { value: 50 })
    .key("volume")
    .props({
      disabled: false,
      formatValue: (v) => {
        expectTypeOf(v).toEqualTypeOf<number>()
        return `${v}%`
      }
    })
    .dispatch("onValueChange", (v) => {
      expectTypeOf(v).toEqualTypeOf<number>()
      return { _tag: "Volume", volume: v }
    })
    .dispatch("afterClose", () => ({ _tag: "Pressed" }))
    .render("icon", h.span("vol"))
    .render("renderThumb", (v) => {
      expectTypeOf(v).toEqualTypeOf<number>()
      return h.strong(`${v}`)
    })
    .children("Master volume")

  // Components with a required void callback wire it through `.dispatch`.
  h.react(RequiredCallback, { label: "Confirm" }).dispatch("onConfirm", (ok) => {
    expectTypeOf(ok).toEqualTypeOf<boolean>()
    return { _tag: "Toggled", checked: ok }
  })

  // Base UI components use exact React prop names for `.prop`, `.props`, `.dispatch`, and `.render`.
  h.react(Checkbox.Root)
    .props({
      checked: true,
      className: (state) => {
        expectTypeOf(state.checked).toEqualTypeOf<boolean>()
        return state.checked ? "checked" : "unchecked"
      }
    })
    .dispatch("onCheckedChange", (checked, details) => {
      expectTypeOf(checked).toEqualTypeOf<boolean>()
      expectTypeOf(details).not.toBeAny()
      return { _tag: "Toggled", checked }
    })

  h.react(Field.Root).children(
    h.react(Field.Label).children("Add todo:"),
    h.react(Input)
      .prop("value", "hi")
      .dispatch("onValueChange", (value) => {
        expectTypeOf(value).toEqualTypeOf<string>()
        return { _tag: "Changed", value }
      })
  )

  h.react(Button)
    .prop("type", "button")
    .dispatch("onClick", { _tag: "Pressed" })
    .render("render", h.a.prop("href", "/about"))
    .children("[Clear Completed]")

  h.react(Optional).prop("label", "hi").dispatch("onClick", { _tag: "Pressed" })
  h.react(Required, { title: "Save" }).dispatch("onSave", { _tag: "Pressed" })

  // Function-as-child works both in initial props and via `.children(fn)` on hybrid components.
  const tracked = h.react(MouseTracker, {
    children: (pos) => {
      expectTypeOf(pos).toEqualTypeOf<{ x: number; y: number }>()
      return h.span(`${pos.x}, ${pos.y}`)
    }
  })
  expectTypeOf<View.Requirements<typeof tracked>>().toEqualTypeOf<never>()

  // Hybrid children accepts both static Effect UI views and direct render callbacks.
  h.react(Disclosure).children(h.span("Always shown"))
  h.react(Disclosure).children(h.div)
  h.react(Disclosure).children(({ open }) => {
    expectTypeOf(open).toEqualTypeOf<boolean>()
    return h.strong(open ? "Open" : "Closed")
  })

  // @ts-expect-error `.render` rejects views with Effect service requirements.
  h.react(Slider, { value: 50 }).render("icon", serviceChild)
  // @ts-expect-error `.render` rejects non-render data props.
  h.react(Slider, { value: 50 }).render("disabled", h.span("nope"))
  // @ts-expect-error `.render` rejects non-ReactNode function props.
  h.react(Slider, { value: 50 }).render("formatValue", (v: number) => h.span(`${v}`))
  // @ts-expect-error `.render` does not accept `"children"` (use `.children`).
  h.react(Slider, { value: 50 }).render("children", h.span("nope"))
  // @ts-expect-error `.dispatch` rejects non-void callback props like `formatValue`.
  h.react(Slider, { value: 50 }).dispatch("formatValue", (v: number) => ({ _tag: "Volume", volume: v }))
  // @ts-expect-error `.dispatch` rejects render-prop callbacks like `renderThumb`.
  h.react(Slider, { value: 50 }).dispatch("renderThumb", { _tag: "Pressed" })
  // @ts-expect-error `.prop` rejects dispatchable callback props (use `.dispatch`).
  h.react(Optional).prop("onClick", () => {})
  // @ts-expect-error `.props` rejects dispatchable callback props (use `.dispatch`).
  h.react(Optional).props({ onClick: () => {} })
  // @ts-expect-error `h.react` initial props reject dispatchable callback props (use `.dispatch`).
  h.react(Slider, { value: 50, onValueChange: () => {} })
  // @ts-expect-error `.prop` rejects render props on components (use `.render`).
  h.react(Slider, { value: 50 }).prop("icon", "vol")
  // @ts-expect-error `.props` rejects render props on components (use `.render`).
  h.react(Slider, { value: 50 }).props({ renderThumb: () => null })
  // @ts-expect-error `h.react` initial props reject render props (use `.render`).
  h.react(Slider, { value: 50, icon: "vol" })
  // @ts-expect-error `h.dispatch` is removed in favor of `.dispatch(...)`.
  h.dispatch
  // @ts-expect-error `h.render` is removed in favor of `.render(...)`.
  h.render
  // @ts-expect-error MouseTracker requires a callback child, not static markup.
  h.react(MouseTracker, { children: h.span("Static") })
  // @ts-expect-error MouseTracker requires children.
  h.react(MouseTracker, {})
  // @ts-expect-error Required component props cannot be omitted.
  h.react(Required)
  // @ts-expect-error Prop values are checked against the component.
  h.react(Required, { title: 123 })
  // @ts-expect-error Unknown props are rejected in initial props.
  h.react(Required, { title: "Save", unknownProp: true })
  // @ts-expect-error Components without children do not expose `.children`.
  h.react(Optional).children("nope")

  // Effect UI refs and raw React refs work on intrinsic tags and ref-accepting components.
  const inputRef = React.ref<HTMLInputElement>("TodoInput")
  const divRef = React.ref<HTMLDivElement>("Box")
  const numRef = Renderer.ref<number>("Num")
  h.input.ref(inputRef)
  h.react(Input).ref(inputRef).prop("value", "hi")
  h.react(Input).ref((_el) => {}).prop("value", "hi")
  h.react(TypedInput, { value: "hi" }).ref(inputRef)

  // @ts-expect-error Ref element type must match the intrinsic element's ref target.
  h.input.ref(divRef)
  // @ts-expect-error Ref element type must match the component's ref target.
  h.react(TypedInput, { value: "hi" }).ref(divRef)
  // @ts-expect-error Non-element refs are rejected for element-targeted components.
  h.react(Input).ref(numRef)
  // @ts-expect-error Components without a ref prop reject Effect UI refs.
  h.react(Required, { title: "Save" }).ref(divRef)
}

export function checkProxyIntrinsicTypes(h: React.H<Message>) {
  const inputRef = React.ref<HTMLInputElement>("Draft")
  const inputMount = Mount.make("FocusDraft", {}, (node: HTMLInputElement) =>
    Effect.gen(function* () {
      yield* DemoService
      node.focus()
      return Component.noop
    })
  )

  const mountedInput = h.input
    .ref(inputRef)
    .props({
      name: "draft",
      type: "text",
      value: "hello",
      "aria-label": "Draft",
      "data-field": "draft"
    })
    .dispatch("onChange", (event) => {
      expectTypeOf(event.currentTarget.value).toEqualTypeOf<string>()
      return { _tag: "Changed", value: event.currentTarget.value }
    })
    .onMount(inputMount())

  expectTypeOf<View.Requirements<typeof mountedInput>>().toEqualTypeOf<DemoService>()

  h.div
    .props({
      className: "space-y-4",
      "data-panel": "todos",
      "aria-label": "Todos",
      style: { marginTop: "1rem" }
    })
    .dispatch("onClick", (event) => {
      expectTypeOf(event.clientX).toEqualTypeOf<number>()
      return { _tag: "Pressed" }
    })
    .pipe((b) => b.prop("tabIndex", 0))
    .children(
      h.form
        .dispatch("onSubmit", { _tag: "Pressed" }, { preventDefault: true })
        .children(
          mountedInput,
          h.button.props({ type: "submit", disabled: false }).children("Add")
        ),
      h.meta.props({ name: "viewport", content: "width=device-width" }),
      h.hr,
      h.strong("Shorthand"),
      h.react(Required, { title: "Save" }).dispatch("onSave", { _tag: "Pressed" })
    )

  // @ts-expect-error Chained builders are not callable as shorthand.
  h.div.prop("className", "foo")("bar")
  // @ts-expect-error Intrinsic builders do not expose component-level `.render`.
  h.div.render
  // @ts-expect-error Intrinsic builders do not expose per-prop dynamic methods.
  h.div.className
  // @ts-expect-error `.prop` rejects dispatchable callback props on intrinsic elements (use `.dispatch`).
  h.button.prop("onClick", () => {})
  // @ts-expect-error `.props` rejects dispatchable callback props on intrinsic elements (use `.dispatch`).
  h.button.props({ onClick: () => {} })
  // @ts-expect-error `.dispatch(...)` expects exact React prop names (`"onClick"`, not `"click"`).
  h.button.dispatch("click", { _tag: "Pressed" })
  // @ts-expect-error `.dispatch(...)` rejects events that do not exist on the element.
  h.button.dispatch("onCheckedChange", { _tag: "Pressed" })
  // @ts-expect-error Invalid React prop in `.props(...)` is rejected.
  h.div.props({ unknownIntrinsicProp: 123 })
  // @ts-expect-error Invalid React prop in `.prop(...)` is rejected.
  h.div.prop("unknownIntrinsicProp", 123)
  // @ts-expect-error Style expects CSSProperties, not a raw CSS string.
  h.div.prop("style", "color: red")
}
