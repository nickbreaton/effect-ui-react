// @vitest-environment happy-dom
import { Dialog } from "@base-ui/react/dialog"
import { Menu } from "@base-ui/react/menu"
import { it } from "@effect/vitest"
import { getConfig } from "@testing-library/dom"
import { Cause, Context, Effect, Exit, Layer, Schema, Stream } from "effect"
import { TestClock } from "effect/testing"
import { Command, Renderer, Subscription, UiSchema } from "effect/ui"
import { HtmlLocator } from "effect/ui/html/testing"
import { Case, Locator, TestHost } from "effect/ui/testing"
import { createElement, useState } from "react"
import { createPortal } from "react-dom"
import { afterEach, beforeEach, expect, vi } from "vitest"
import { React } from "../../index"
import { ReactDomCommand } from "../index"
import { ReactDomPlay } from "./index"

// React reports missing `act` calls and unmount problems through console.error.
const consoleError = vi.spyOn(console, "error")
beforeEach(() => consoleError.mockClear())
afterEach(() => {
  expect(consoleError).not.toHaveBeenCalled()
  expect(document.body.childElementCount).toBe(0)
})

const button = (name: string | RegExp) => HtmlLocator.role("button", { name })
const status = HtmlLocator.role("status")

const failure = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.map(Effect.exit(effect), (exit) => Exit.isFailure(exit) ? (Cause.squash(exit.cause) as Error) : undefined)

const CounterMsg = UiSchema.TaggedEnum({ Incremented: {} })
const Counter = React.component({
  name: "Counter",
  props: Schema.Struct({ label: Schema.String }),
  model: Schema.Number,
  message: CounterMsg
}).make({
  init: () => 0,
  update: { Incremented: ($) => $.model + 1 },
  view: (h, count) =>
    h.div(
      h.output(`${h.props.label}: ${count}`),
      h.button.props({ onClick: h.event(CounterMsg.Incremented()) }).children("Add"),
      h.button.props({ disabled: true }).children("Remove"),
      h.button("Help")
    )
})

it.layer(TestHost.layer())("ReactDomPlay", (it) => {
  it.effect("clicks, and reads the Model and log of the tree", () =>
    Effect.gen(function*() {
      const play = yield* ReactDomPlay.make(Counter, { label: "Count" })
      yield* play.expect(status).toHaveText("Count: 0")
      yield* play.click("Add")
      yield* play.expect(status).toHaveText("Count: 1")
      expect(play.root.model()).toBe(1)
      expect(play.root.text()).toContain("Count: 1")
      expect(play.root.log().filter((entry) => entry._tag === "Update")).toHaveLength(1)

      play.root.setProps({ label: "Total" })
      yield* play.expect(status).toHaveText("Total: 1")
    }))

  it.effect("takes one Play at a time in a document", () =>
    Effect.gen(function*() {
      yield* Effect.scoped(ReactDomPlay.make(Counter, { label: "Closed" }))
      const play = yield* ReactDomPlay.make(Counter, { label: "First" })
      const second = yield* failure(ReactDomPlay.make(Counter, { label: "Second" }))
      expect(second?.message).toContain("another Play is open in this document")
      yield* play.click("Add")
      yield* play.expect(status).toHaveText("First: 1")
    }))

  it.effect("says when there is no DOM", () =>
    Effect.gen(function*() {
      vi.stubGlobal("document", undefined)
      const error = yield* failure(ReactDomPlay.make(Counter, { label: "Count" }))
      vi.unstubAllGlobals()
      expect(error?.message).toContain("ReactDomPlay needs a DOM")
    }))

  it.effect("cleans up after a first render that throws", () => {
    const Broken = (): never => {
      throw new Error("broken")
    }
    const App = React.component({ name: "App", model: Schema.Null, message: CounterMsg }).make({
      init: () => null,
      update: { Incremented: ($) => $.model },
      view: (h) => h.el(Broken)
    })
    return Effect.gen(function*() {
      const error = yield* failure(Effect.scoped(ReactDomPlay.make(App, {})))
      expect(error?.message).toContain("broken")
      expect(document.body.childElementCount).toBe(0)
      consoleError.mockClear()
    })
  })

  it.effect("fails at the test's line, listing what is in the document", () =>
    Effect.gen(function*() {
      const play = yield* ReactDomPlay.make(Counter, { label: "Count" })
      const missing = yield* failure(play.click("Save"))
      expect(missing?.message).toContain("ReactDomPlay.click: nothing matches")
      expect(missing?.message).toContain("<output>")
      expect(missing?.stack).toContain("ReactDomPlay.test.ts")
      expect((yield* failure(play.click("Remove")))?.message).toContain("is disabled")
      expect((yield* failure(play.expect(status).toHaveText("Count: 9")))?.stack).toContain("ReactDomPlay.test.ts")
    }))

  it.effect("wants a click that does nothing acknowledged", () =>
    Effect.gen(function*() {
      const play = yield* ReactDomPlay.make(Counter, { label: "Count" })
      yield* play.click("Help")
      expect((yield* failure(play.click("Add")))?.message).toContain("acknowledge it with expectIgnored()")
      yield* play.expectIgnored()
      yield* play.click("Add")
    }))

  it.effect("counts moving focus as what focus and blur do", () =>
    Effect.gen(function*() {
      const play = yield* ReactDomPlay.make(Counter, { label: "Count" })
      yield* play.focus(button("Add"))
      yield* play.expect(button("Add")).toBeFocused()
      yield* play.focus(button("Add"))
      yield* play.expectIgnored()
      yield* play.blur(button("Add"))
      yield* play.expect(button("Add")).toBeFocused(false)
      expect((yield* failure(play.blur(button("Add"))))?.message).toContain("is not focused")
    }))

  it.effect("runs overlapping steps one after another", () =>
    Effect.gen(function*() {
      const { eventWrapper } = getConfig()
      const play = yield* ReactDomPlay.make(Counter, { label: "Count" })
      yield* Effect.all([play.click("Add"), play.click("Add"), play.click("Add")], { concurrency: "unbounded" })
      yield* play.expect(status).toHaveText("Count: 3")
      expect(getConfig().eventWrapper).toBe(eventWrapper)
    }))

  it.effect("finds what is portaled into an element the page already had", () => {
    const Portal = () => createPortal(createElement("p", null, "Saved"), document.getElementById("toasts")!)
    const App = React.component({ name: "App", model: Schema.Null, message: CounterMsg }).make({
      init: () => null,
      update: { Incremented: ($) => $.model },
      view: (h) => h.el(Portal)
    })
    return Effect.gen(function*() {
      yield* Effect.acquireRelease(
        Effect.sync(() => {
          const toasts = document.body.appendChild(document.createElement("div"))
          toasts.id = "toasts"
          return toasts
        }),
        (toasts) => Effect.sync(() => toasts.remove())
      )
      const play = yield* ReactDomPlay.make(App, {})
      yield* play.expect(Locator.text("Saved")).toExist()
    })
  })

  it.effect("accepts a click that only changes a React component's own state", () => {
    const Toggle = () => {
      const [on, setOn] = useState(false)
      return createElement("button", { onClick: () => setOn(!on) }, on ? "on" : "off")
    }
    const App = React.component({ name: "App", model: Schema.Null, message: CounterMsg }).make({
      init: () => null,
      update: { Incremented: ($) => $.model },
      view: (h) => h.el(Toggle)
    })
    return Effect.gen(function*() {
      const play = yield* ReactDomPlay.make(App, {})
      yield* play.click("off")
      yield* play.click("on")
      yield* play.expect(button("off")).toExist()
    })
  })

  it.effect("moves the pointer between buttons and focuses before release", () => {
    const events: Array<string> = []
    const App = React.component({ name: "Pointer", model: Schema.Number, message: CounterMsg }).make({
      init: () => 0,
      update: { Incremented: ($) => $.model + 1 },
      view: (h, model) => h.div(
        h.button.props({
          onPointerEnter: h.event(CounterMsg.Incremented()),
          onPointerLeave: () => { events.push("leave") }
        }).children("First"),
        h.button.props({
          onPointerDown: (event) => { events.push(event.pointerType) },
          onFocus: () => { events.push("focus") },
          onPointerUp: () => { events.push("up") },
          onClick: h.event(CounterMsg.Incremented())
        }).children("Second"),
        h.output(String(model))
      )
    })
    return Effect.gen(function*() {
      const play = yield* ReactDomPlay.make(App, {})
      yield* play.hover(button("First"))
      yield* play.click(button("Second"))
      expect(events).toEqual(["leave", "mouse", "focus", "up"])
      yield* play.expect(status).toHaveText("2")
    })
  })

  it.effect("honors canceled keystrokes, tabs past disabled controls and activates with Space", () => {
    const App = React.component({ name: "Keys", model: Schema.Number, message: CounterMsg }).make({
      init: () => 0,
      update: { Incremented: ($) => $.model + 1 },
      view: (h, model) => h.div(
        h.input.props({ onKeyDown: (event) => { if (event.key === "x") event.preventDefault() } }),
        h.button.props({ disabled: true }).children("Disabled"),
        h.button.props({ onClick: h.event(CounterMsg.Incremented()) }).children("Add"),
        h.output(String(model))
      )
    })
    return Effect.gen(function*() {
      const play = yield* ReactDomPlay.make(App, {})
      const field = HtmlLocator.role("textbox")
      yield* play.focus(field)
      yield* play.press("a")
      yield* play.press("x")
      yield* play.expectIgnored()
      yield* play.press("b")
      yield* play.expect(field).toHaveValue("ab")
      yield* play.press("Backspace")
      yield* play.expect(field).toHaveValue("a")
      yield* play.press("Tab")
      yield* play.expect(button("Add")).toBeFocused()
      yield* play.press(" ")
      yield* play.expect(status).toHaveText("1")
    })
  })

  it.effect("replaces a controlled value in one update without taking focus", () => {
    const Msg = UiSchema.TaggedEnum({ Changed: { value: Schema.String }, Submitted: {} })
    const App = React.component({
      name: "App",
      model: Schema.Struct({ value: Schema.String, saved: Schema.String }),
      message: Msg
    }).make({
      init: () => ({ value: "old", saved: "" }),
      update: {
        Changed: ($, { value }) => $.evolve({ value: value.toUpperCase() }),
        Submitted: ($) => ({ value: "", saved: $.model.value })
      },
      view: (h, model) =>
        h.form.props({ onSubmit: h.event((event) => { event.preventDefault(); return Msg.Submitted() }) }).children(
          h.input.props({
            "aria-label": "Name",
            value: model.value,
            onChange: h.event((event) => Msg.Changed({ value: event.currentTarget.value }))
          }),
          h.output(model.saved)
        )
    })
    const name = HtmlLocator.role("textbox", { name: "Name" })
    return Effect.gen(function*() {
      const play = yield* ReactDomPlay.make(App, {})
      yield* play.type(name, "a{b[c")
      yield* play.expect(name).toHaveValue("A{B[C")
      expect(play.root.log().filter((entry) => entry._tag === "Update")).toHaveLength(1)
      yield* play.expect(name).toBeFocused(false)
      yield* play.focus(name)
      yield* play.press("Enter")
      yield* play.expect(status).toHaveText("A{B[C")
      yield* play.type(name, "x")
      yield* play.submit(name)
      yield* play.expect(status).toHaveText("X")
    })
  })

  it.effect("changes a select, checkbox, radio and file input through React", () => {
    const Msg = UiSchema.TaggedEnum({ Changed: { value: Schema.String } })
    const Form = React.component({ name: "Form", model: Schema.String, message: Msg }).make({
      init: () => "",
      update: { Changed: (_, { value }) => value },
      view: (h, value) => h.div(
        h.select.props({
          onChange: h.event((event) => Msg.Changed({ value: event.currentTarget.value }))
        }).children(h.option("One"), h.option("Two")),
        h.input.props({
          type: "checkbox",
          onChange: h.event((event) => Msg.Changed({ value: String(event.currentTarget.checked) }))
        }),
        h.input.props({ type: "radio", onChange: h.event(Msg.Changed({ value: "selected" })) }),
        h.input.props({
          type: "file",
          "aria-label": "Photo",
          onChange: h.event((event) => Msg.Changed({ value: event.currentTarget.files?.[0]?.name ?? "" }))
        }),
        h.output(value)
      )
    })
    return Effect.gen(function*() {
      const play = yield* ReactDomPlay.make(Form, {})
      yield* play.change(HtmlLocator.role("combobox"), "Two")
      yield* play.expect(status).toHaveText("Two")
      const box = HtmlLocator.role("checkbox")
      expect((yield* failure(play.change(box, "yes")))?.message).toContain("checked")
      yield* play.change(box, { checked: true })
      yield* play.expect(status).toHaveText("true")
      yield* play.change(box, { checked: true })
      yield* play.expectIgnored()
      yield* play.expect(box).toBeChecked()
      yield* play.change(box, { checked: false })
      yield* play.expect(status).toHaveText("false")
      yield* play.change(HtmlLocator.role("radio"), { checked: true })
      yield* play.expect(status).toHaveText("selected")
      yield* play.change(HtmlLocator.label("Photo"), { files: [new File([], "cat.png")] })
      yield* play.expect(status).toHaveText("cat.png")
    })
  })

  it.effect("sends a targeted keydown with modifiers without moving focus or activating the button", () => {
    const App = React.component({ name: "Shortcut", model: Schema.Number, message: CounterMsg }).make({
      init: () => 0,
      update: { Incremented: ($) => $.model + 1 },
      view: (h) => h.button.props({
        onKeyDown: h.event((event) => event.key === "Enter" && event.code === "Enter" && event.ctrlKey && event.shiftKey
          ? CounterMsg.Incremented()
          : undefined),
        onClick: h.event(CounterMsg.Incremented())
      }).children("Save")
    })
    return Effect.gen(function*() {
      const play = yield* ReactDomPlay.make(App, {})
      yield* play.keydown(button("Save"), "Enter", { code: "Enter", ctrl: true, shift: true })
      yield* play.expect(button("Save")).toBeFocused(false)
      expect(play.root.model()).toBe(1)
    })
  })

  it.effect("fires single events with their fields", () => {
    const Msg = UiSchema.TaggedEnum({ Got: { what: Schema.String } })
    const Board = React.component({ name: "Board", model: Schema.String, message: Msg }).make({
      init: () => "",
      update: { Got: (_, { what }) => what },
      view: (h, got) =>
        h.div(
          h.output(got),
          h.section.props({
            "aria-label": "Board",
            onDoubleClick: h.event((event) => Msg.Got({ what: `double click at ${event.clientX}` })),
            onDrop: h.event((event) => Msg.Got({ what: `dropped ${event.dataTransfer.getData("text/plain")}` }))
          }).children(h.p("Card")),
          h.input.props({
            type: "file",
            "aria-label": "Photo",
            onChange: h.event((event) => Msg.Got({ what: `chose ${event.target.files?.[0]?.name}` }))
          }),
          h.fieldset.props({ inert: true }).children(
            h.button.props({ onClick: h.event(Msg.Got({ what: "inert" })) }).children("Inert")
          )
        )
    })
    return Effect.gen(function*() {
      const play = yield* ReactDomPlay.make(Board, {})
      const card = Locator.text("Card")
      yield* play.fire(card, "dblclick", { clientX: 3 })
      yield* play.expect(status).toHaveText("double click at 3")
      yield* play.fire(card, "drop", { dataTransfer: { getData: () => "a note" } })
      yield* play.expect(status).toHaveText("dropped a note")
      yield* play.fire(HtmlLocator.label("Photo"), "change", { target: { files: [new File([], "cat.png")] } })
      yield* play.expect(status).toHaveText("chose cat.png")
      yield* play.fire(Locator.text("Inert"), "click")
      yield* play.expect(status).toHaveText("inert")

      yield* play.fire(card, "wheel")
      yield* play.expectIgnored()
    })
  })

  it.effect("fires custom events", () => {
    const Listener = () => {
      const [detail, setDetail] = useState("")
      return createElement("output", {
        ref: (element: HTMLElement | null) => {
          const listen = (event: Event) => setDetail((event as CustomEvent<string>).detail)
          element?.addEventListener("picked", listen)
          return () => element?.removeEventListener("picked", listen)
        }
      }, detail)
    }
    const App = React.component({ name: "App", model: Schema.Null, message: UiSchema.TaggedEnum({ Noop: {} }) }).make({
      init: () => null,
      update: { Noop: ($) => $.model },
      view: (h) => h.el(Listener)
    })
    return Effect.gen(function*() {
      const play = yield* ReactDomPlay.make(App, {})
      yield* play.fire(status, "picked", { detail: "blue" })
      yield* play.expect(status).toHaveText("blue")
    })
  })

  it.effect("finds and uses what a library portals out of the tree", () => {
    const Msg = UiSchema.TaggedEnum({ OpenChanged: { open: Schema.Boolean }, Picked: {} })
    const App = React.component({
      name: "App",
      model: Schema.Struct({ open: Schema.Boolean, picked: Schema.Number }),
      message: Msg
    }).make({
      init: () => ({ open: false, picked: 0 }),
      update: {
        OpenChanged: ($, { open }) => $.evolve({ open }),
        Picked: ($) => $.evolve({ picked: $.model.picked + 1 })
      },
      view: (h, model) =>
        h.div(
          h.output(`${model.picked}`),
          h.el(Dialog.Root).props({ open: model.open, onOpenChange: h.event((open: boolean) => Msg.OpenChanged({ open })) })
            .children(
              h.el(Dialog.Trigger).children("Open dialog"),
              h.el(Dialog.Portal).children(
                h.el(Dialog.Popup).children(h.el(Dialog.Title).children("Settings"), h.el(Dialog.Close).children("Close"))
              )
            ),
          // Uncontrolled: the menu keeps its own open state.
          h.el(Menu.Root).children(
            h.el(Menu.Trigger).children("Open menu"),
            h.el(Menu.Portal).children(
              h.el(Menu.Positioner).children(
                h.el(Menu.Popup).children(h.el(Menu.Item).props({ onClick: h.event(Msg.Picked()) }).children("Pick"))
              )
            )
          )
        )
    })
    const dialog = HtmlLocator.role("dialog")
    return Effect.gen(function*() {
      const play = yield* ReactDomPlay.make(App, {})
      yield* play.expect(dialog).toBeAbsent()
      yield* play.click(button("Open dialog"))
      yield* play.expect(dialog).toHaveAccessibleName("Settings")
      yield* play.click(button("Close"))
      yield* play.expect(dialog).toBeAbsent()

      yield* play.click(button("Open menu"))
      yield* play.click(HtmlLocator.role("menuitem", { name: "Pick" }))
      yield* play.expect(status).toHaveText("1")
    })
  })

  it.effect("runs Commands, Subscriptions and refs on the TestClock", () => {
    class Names extends Context.Service<Names, { readonly current: string }>()("test/Names") {}
    const Msg = UiSchema.TaggedEnum({ Clicked: {}, Loaded: { name: Schema.String }, Focused: {}, Ticked: {} })
    class Load extends Command.Service<Load>()("test/Load", { args: {}, success: Msg }) {
      static readonly layer = this.toLayer(
        Effect.map(Names, ({ current }) => () => Effect.as(Effect.sleep("1 second"), Msg.Loaded({ name: current })))
      )
    }
    const input = Renderer.ref<HTMLInputElement>("input")
    const App = React.component({
      name: "App",
      model: Schema.Struct({ name: Schema.String, ticks: Schema.Number, open: Schema.Boolean }),
      message: Msg
    }).make({
      init: () => ({ name: "none", ticks: 0, open: false }),
      update: {
        Clicked: ($) => $.run(Load.make({})),
        Loaded: ($, { name }) => $.evolve({ name, open: true }).run(ReactDomCommand.focus(input, () => Msg.Focused())),
        Focused: ($) => $.model,
        Ticked: ($) => $.evolve({ ticks: $.model.ticks + 1 })
      },
      view: (h, model) =>
        h.div(
          h.button.props({ onClick: h.event(Msg.Clicked()) }).children("Load"),
          h.output(`${model.name} ${model.ticks}`),
          model.open ? h.input.ref(input) : null
        ),
      subscriptions: () => [
        Subscription.make("tick", Stream.tick("10 seconds").pipe(Stream.drop(1), Stream.as(Msg.Ticked())))
      ]
    })
    return Effect.gen(function*() {
      const play = yield* ReactDomPlay.make(App, {})
      yield* play.click("Load")
      expect(play.root.pending()).toMatchObject([{ _tag: "Command", name: "test/Load", status: "running" }])
      yield* TestClock.adjust("1 second")
      yield* play.expect(status).toHaveText("Ada 0")
      yield* play.expect(HtmlLocator.role("textbox")).toBeFocused()
      yield* TestClock.adjust("20 seconds")
      yield* play.expect(status).toHaveText("Ada 2")
    }).pipe(Effect.provide(Load.layer.pipe(Layer.provide(Layer.succeed(Names, { current: "Ada" })))))
  })

  it.effect("starts from a Case's Model", () => {
    const cases = Case.make(Counter, { many: { props: { label: "Count" }, model: 41 } })
    return Effect.gen(function*() {
      const play = yield* ReactDomPlay.fromCase(cases.many)
      yield* play.click(Locator.text("Add"))
      yield* play.expect(status).toHaveText("Count: 42")
    })
  })
})
