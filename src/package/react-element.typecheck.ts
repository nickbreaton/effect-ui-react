// Compile-time checks run by `pnpm build`; this file is not imported by the app.
import { Button } from "@base-ui/react/button"
import { Checkbox } from "@base-ui/react/checkbox"
import { Field } from "@base-ui/react/field"
import { Input } from "@base-ui/react/input"
import { Renderer, View } from "@effect/ui"
import type { ReactNode, Ref } from "react"
import { expectTypeOf } from "vitest"
import * as React from "./React"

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

function TypedInput(_props: {
  ref?: Ref<HTMLInputElement>
  value: string
}) { return null }

export function checkReactTypes(h: React.H<Message>) {
  expectTypeOf(h.render(h.strong({ children: "Label" }))).toEqualTypeOf<ReactNode>()
  expectTypeOf(
    h.render(h.react(Required, { title: "Label", children: "Child" }))
  ).toEqualTypeOf<ReactNode>()

  // @ts-expect-error h.render cannot satisfy Effect service requirements.
  h.render(h.div({ children: new View.ContainerBuilder<Message, "ExampleService">("div") }))

  // Children service requirements bubble up through h.react and intrinsic tags.
  const serviceChild = new View.ContainerBuilder<Message, "ExampleService">("div")
  expectTypeOf(
    h.react(Required, { title: "With service", children: [serviceChild] })
  ).toEqualTypeOf<View.Element<Message, "ExampleService">>()
  expectTypeOf(
    h.div({ children: [serviceChild] })
  ).toEqualTypeOf<View.Element<Message, "ExampleService">>()

  // Full props: data, non-void selector, h.dispatch, static h.render, render-prop h.render, children, key.
  h.react(Slider, {
    key: "volume",
    value: 50,
    disabled: false,
    formatValue: (v) => {
      expectTypeOf(v).toEqualTypeOf<number>()
      return `${v}%`
    },
    onValueChange: h.dispatch((v) => {
      expectTypeOf(v).toEqualTypeOf<number>()
      return { _tag: "Volume", volume: v }
    }),
    icon: h.render(h.span({ children: "vol" })),
    renderThumb: h.render((v) => {
      expectTypeOf(v).toEqualTypeOf<number>()
      return h.strong({ children: `${v}` })
    }),
    children: "Master volume"
  })

  // Base UI components infer callback args and state selectors directly.
  h.react(Checkbox.Root, {
    checked: true,
    className: (state) => {
      expectTypeOf(state.checked).toEqualTypeOf<boolean>()
      return state.checked ? "checked" : "unchecked"
    },
    onCheckedChange: h.dispatch((checked, details) => {
      expectTypeOf(checked).toEqualTypeOf<boolean>()
      expectTypeOf(details).not.toBeAny()
      return { _tag: "Toggled", checked }
    })
  })
  h.react(Field.Root, {
    children: [
      h.react(Field.Label, { children: "Add todo:" }),
      h.react(Input, {
        value: "hi",
        onValueChange: h.dispatch((value) => {
          expectTypeOf(value).toEqualTypeOf<string>()
          return { _tag: "Changed", value }
        })
      })
    ]
  })
  h.react(Button, {
    type: "button",
    onClick: h.dispatch({ _tag: "Pressed" }),
    children: "[Clear Completed]"
  })

  h.react(Optional)
  h.react(Required, { title: "Save", onSave: h.dispatch({ _tag: "Pressed" }) })

  // Function-as-child takes a plain callback directly without h.render.
  expectTypeOf(
    h.react(MouseTracker, {
      children: (pos) => {
        expectTypeOf(pos).toEqualTypeOf<{ x: number; y: number }>()
        return h.span({ children: `${pos.x}, ${pos.y}` })
      }
    })
  ).toEqualTypeOf<View.Element<Message, never>>()
  // Components without children keep R = never.
  expectTypeOf(h.react(Optional, { label: "hi" })).toEqualTypeOf<View.Element<Message, never>>()
  // Hybrid children accepts both static Effect UI views and direct render callbacks.
  h.react(Disclosure, { children: h.span({ children: "Always shown" }) })
  h.react(Disclosure, { children: h.div() })
  h.react(Disclosure, {
    children: ({ open }) => {
      expectTypeOf(open).toEqualTypeOf<boolean>()
      return h.strong({ children: open ? "Open" : "Closed" })
    }
  })

  // @ts-expect-error MouseTracker requires a callback child, not static markup.
  h.react(MouseTracker, { children: h.span({ children: "Static" }) })
  // @ts-expect-error MouseTracker requires children.
  h.react(MouseTracker, {})
  // @ts-expect-error Required component props cannot be omitted.
  h.react(Required)
  // @ts-expect-error Prop values are checked against the component.
  h.react(Required, { title: 123 })
  // @ts-expect-error Unknown props are rejected.
  h.react(Required, { title: "Save", unknownProp: true })
  // @ts-expect-error h.dispatch (returning void) is rejected on non-void selectors.
  h.react(Slider, { value: 50, formatValue: h.dispatch((v: number) => ({ _tag: "Volume", volume: v })) })

  // Effect UI refs work on intrinsic JSX tags and React components that accept a matching ref prop.
  const inputRef = React.ref<HTMLInputElement>("TodoInput")
  const divRef = React.ref<HTMLDivElement>("Box")
  const numRef = Renderer.ref<number>("Num")
  h.input({ ref: inputRef })
  h.react(Input, { ref: inputRef, value: "hi" })
  h.react(Input, { ref: (_el) => {}, value: "hi" })
  h.react(TypedInput, { ref: inputRef, value: "hi" })

  // @ts-expect-error Ref element type must match the intrinsic element's ref target.
  h.input({ ref: divRef })
  // @ts-expect-error Ref element type must match the component's ref target.
  h.react(TypedInput, { ref: divRef, value: "hi" })
  // @ts-expect-error Non-element refs are rejected for element-targeted components.
  h.react(Input, { ref: numRef, value: "hi" })
  // @ts-expect-error Components without a ref prop reject Effect UI refs.
  h.react(Required, { title: "Save", ref: divRef })
}

export function checkProxyIntrinsicTypes(h: React.H<Message>) {
  const inputRef = React.ref<HTMLInputElement>("Draft")
  h.div({
    className: "space-y-4",
    "data-panel": "todos",
    style: { marginTop: "1rem" },
    onClick: h.dispatch((event) => {
      expectTypeOf(event.clientX).toEqualTypeOf<number>()
      return { _tag: "Pressed" }
    }),
    children: [
      h.input({
        ref: inputRef,
        type: "text",
        value: "hello",
        onChange: h.dispatch((event) => {
          expectTypeOf(event.currentTarget.value).toEqualTypeOf<string>()
          return { _tag: "Changed", value: event.currentTarget.value }
        })
      }),
      h.hr(),
      h.react(Required, { title: "Save", onSave: h.dispatch({ _tag: "Pressed" }) })
    ]
  })

  // @ts-expect-error Invalid React prop on intrinsic element is rejected.
  h.div({ unknownIntrinsicProp: 123 })
  // @ts-expect-error Style expects CSSProperties, not a raw CSS string.
  h.div({ style: "color: red" })
}
