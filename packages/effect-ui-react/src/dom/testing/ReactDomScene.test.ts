import { Checkbox } from "@base-ui/react/checkbox"
import { Effect, Schema } from "effect"
import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import { expect, test } from "vitest"
import { React } from "../../index"
import { ReactDomScene } from "./index"

const Message = UiSchema.TaggedEnum({
  Renamed: { name: Schema.String },
  Pressed: { key: Schema.String, shift: Schema.Boolean },
  Sized: { size: Schema.String },
  Gifted: { gift: Schema.Boolean },
  Agreed: { agreed: Schema.Boolean },
  Counted: {},
  Submitted: {},
  Saved: {}
})

class Save extends Command.Service<Save>()("ReactDomScene.test/Save", {
  args: { name: Schema.String },
  success: Message
}) {}

const PickerMessage = UiSchema.TaggedEnum({ Clicked: {} })
const PickerEvents = UiSchema.TaggedEnum({ Chosen: {} })
const Picker = React.component({
  name: "Picker",
  model: Schema.Struct({}),
  message: PickerMessage,
  events: PickerEvents
}).make({
  init: () => ({}),
  update: { Clicked: ($) => $.emit(PickerEvents.Chosen()) },
  view: (h) => h.button.props({ onClick: h.event(PickerMessage.Clicked()) }).children("Choose")
})

// Headless: its parent draws the markup.
const Disclosure = React.component({
  name: "Disclosure",
  model: Schema.Struct({ open: Schema.Boolean }),
  message: UiSchema.TaggedEnum({ Toggled: {} })
}).make({
  init: () => ({ open: true }),
  update: { Toggled: ($) => $.evolve({ open: !$.model.open }) },
  parts: (_, model) => ({ open: model.open })
})

const Order = React.component({
  name: "Order",
  model: Schema.Struct({
    name: Schema.String,
    key: Schema.String,
    size: Schema.String,
    gift: Schema.Boolean,
    agreed: Schema.Boolean,
    count: Schema.Number
  }),
  message: Message
}).make({
  init: () => ({ name: "", key: "", size: "s", gift: false, agreed: false, count: 0 }),
  update: {
    Renamed: ($, { name }) => $.evolve({ name }),
    Pressed: ($, { key, shift }) => $.evolve({ key: `${shift ? "Shift+" : ""}${key}` }),
    Sized: ($, { size }) => $.evolve({ size }),
    Gifted: ($, { gift }) => $.evolve({ gift }),
    Agreed: ($, { agreed }) => $.evolve({ agreed }),
    Counted: ($) => $.evolve({ count: $.model.count + 1 }),
    Submitted: ($) => $.run(Save.make({ name: $.model.name })),
    Saved: ($) => $.evolve({ name: "" })
  },
  view: (h, model) =>
    h.form.props({ className: "order", onSubmit: h.event(Message.Submitted(), { preventDefault: true }) }).children(
      h.label.props({ htmlFor: "name" }).children("Name"),
      h.input.props({
        id: "name",
        placeholder: "Who is it for?",
        value: model.name,
        onChange: h.event((event) => Message.Renamed({ name: event.currentTarget.value })),
        onKeyDown: h.event((event) => Message.Pressed({ key: event.key, shift: event.shiftKey }))
      }),
      h.select.props({
        "aria-label": "Size",
        value: model.size,
        onChange: h.event((event) => Message.Sized({ size: event.target.value }))
      }).children(h.option.props({ value: "s" }).children("Small"), h.option.props({ value: "l" }).children("Large")),
      h.label(
        "Gift",
        h.input.props({
          type: "checkbox",
          checked: model.gift,
          onChange: h.event((event) => Message.Gifted({ gift: event.target.checked }))
        })
      ),
      h.el(Checkbox.Root).props({
        "aria-label": "Agree",
        checked: model.agreed,
        onCheckedChange: h.event((agreed) => Message.Agreed({ agreed }))
      }),
      h.button.props({
        type: "button",
        "aria-label": "Add one",
        disabled: model.count === 2,
        onClick: h.event(Message.Counted())
      }).children("+"),
      h.output.props({ "data-agreed": model.agreed }).children(model.count),
      h.kbd(model.key),
      Picker(h, { onEmit: { Chosen: () => Message.Counted() } }),
      h.button.props({ type: "submit" }).children("Save")
    )
})

const start = () => ReactDomScene.start(Order, {})
const name = HtmlLocator.label("Name")
const status = HtmlLocator.role("status")

test("types, presses keys and finds fields by their React props", () => {
  start()
    .type(name, "Ada")
    .expect(HtmlLocator.placeholder("Who is it for?")).toHaveValue("Ada")
    .keydown(name, "Enter", { shift: true })
    .expect(Locator.tag("kbd")).toHaveText("Shift+Enter")
    .expect(Locator.className("order")).toExist()
})

test("changes a select and a native checkbox", () => {
  const size = HtmlLocator.label("Size")
  const gift = HtmlLocator.role("checkbox", { name: "Gift" })
  start()
    .expect(gift).toBeChecked(false)
    .change(size, "l")
    .expect(size).toHaveValue("l")
    .click(gift)
    .expect(gift).toBeChecked()
})

test("clicks until the button is disabled", () => {
  const add = HtmlLocator.role("button", { name: "Add one" })
  const scene = start().click(add).click(add)
    .expect(status).toHaveText("2")
    .expect(add).toBeDisabled()
  expect(() => scene.click(add)).toThrow("is disabled")
})

test("submits through the button, prevents the default and checks the Command", () =>
  Effect.gen(function*() {
    const scene = yield* ReactDomScene.make(Order, {})
    const submitted = scene.type(name, "Ada").click(HtmlLocator.role("button", { name: "Save" }))
    expect(submitted.defaultPrevented).toBe(true)
    submitted
      .expectExact(Save.make({ name: "Ada" }))
      .resolve(Save, Message.Saved())
      .expect(name).toHaveValue("")
  }).pipe(Effect.scoped, Effect.runPromise))

test("keeps React components opaque and accepts events from Effect UI children", () => {
  start()
    .expect(Locator.attr("aria-label", "Agree")).toBeAbsent()
    .expect(Locator.tag("$react")).toBeAbsent()
    .childEmit(Picker, PickerEvents.Chosen())
    .expect(status).toHaveText("1")
})

test("runs a form action with the submitted fields", () => {
  const Sent = UiSchema.TaggedEnum({ Sent: { text: Schema.String } })
  const Review = React.component({ name: "Review", model: Schema.String, message: Sent }).make({
    init: () => "",
    update: { Sent: (_, { text }) => text },
    view: (h, sent) =>
      h.form.props({ action: h.event((data) => Sent.Sent({ text: String((data as FormData).get("title")) })) }).children(
        h.input.props({ name: "title", defaultValue: "Lamp" }),
        h.output(sent),
        h.button("Send")
      )
  })
  const scene = ReactDomScene.start(Review, {})

  // React runs a form's `action` on submit, with the form's fields.
  const submitted = scene.click("Send")
  expect(submitted.defaultPrevented).toBe(true)
  submitted.expect(status).toHaveText("Lamp")
})

test("reads the markup a view gives a headless child", () => {
  const App = React.component({
    name: "App",
    model: Schema.Number,
    message: UiSchema.TaggedEnum({ Added: {} })
  }).make({
    init: () => 0,
    update: { Added: ($) => $.model + 1 },
    view: (h, count) =>
      Disclosure(h, {
        view: (parts) =>
          h.button.props({ "aria-expanded": parts.open, onClick: h.event({ _tag: "Added" }) }).children(`Added ${count}`)
      })
  })
  ReactDomScene.start(App, {})
    .click(HtmlLocator.role("button"))
    .expect(Locator.attr("aria-expanded", "true")).toHaveText("Added 1")
})

test("reads inline styles as React writes them", () => {
  const Styled = React.component({
    name: "Styled",
    model: Schema.Number,
    message: UiSchema.TaggedEnum({ Added: {} })
  }).make({
    init: () => 4,
    update: { Added: ($) => $.model + 1 },
    view: (h, size) =>
      h.div(
        h.p.props({
          style: { marginTop: size, opacity: 0.5, width: 0, WebkitLineClamp: 3, color: undefined, fontFamily: "\"A & B\", 'C'" }
        }),
        h.span.props({ style: {} })
      )
  })
  ReactDomScene.start(Styled, {})
    .expect(Locator.tag("p")).toHaveStyle({
      marginTop: "4px",
      opacity: "0.5",
      width: "0",
      webkitLineClamp: "3",
      color: false,
      fontFamily: "\"A & B\", 'C'"
    })
    .expect(Locator.and(Locator.tag("span"), Locator.attr("style"))).toBeAbsent()
})

test("handles a keyed checkbox child's event without reaching into its React view", () => {
  const Toggle = UiSchema.TaggedEnum({ Changed: { checked: Schema.Boolean } })
  const Check = React.component({ name: "Check", model: Schema.Null, message: Toggle, events: Toggle }).make({
    init: () => null,
    update: { Changed: ($, message) => $.emit(message) },
    view: (h) => h.el(Checkbox.Root).props({
      onCheckedChange: h.event((checked) => Toggle.Changed({ checked }))
    }).children(h.button("Inside"))
  })
  const Parent = React.component({ name: "Parent", model: Schema.Boolean, message: Toggle }).make({
    init: () => false,
    update: { Changed: (_, { checked }) => checked },
    view: (h, checked) => h.div(
      Check(h, { key: "first", onEmit: { Changed: ({ checked }) => Toggle.Changed({ checked }) } }),
      h.output(checked ? "Selected" : "Empty")
    )
  })
  ReactDomScene.start(Check, {}).expect(Locator.text("Inside")).toBeAbsent()
  ReactDomScene.start(Parent, {})
    .childEmit(Check, "first", Toggle.Changed({ checked: true }))
    .expect(status).toHaveText("Selected")
})

test("says when two handlers stand for one event", () => {
  const Edited = UiSchema.TaggedEnum({ Edited: {} })
  const Twice = React.component({ name: "Twice", model: Schema.Number, message: Edited }).make({
    init: () => 0,
    update: { Edited: ($) => $.model + 1 },
    view: (h) => h.input.props({ onInput: h.event(Edited.Edited()), onChange: h.event(Edited.Edited()) })
  })
  expect(() => ReactDomScene.start(Twice, {})).toThrow("handles \"input\" twice")
})

test("takes only components that show React elements", () => {
  const Added = UiSchema.TaggedEnum({ Added: {} })
  const Native = Html.component({ name: "Native", model: Schema.Number, message: Added }).make({
    init: () => 0,
    update: { Added: ($) => $.model + 1 },
    view: (h) => h.div("Native")
  })
  // @ts-expect-error its vocabulary is Effect UI's own HTML
  ReactDomScene.start(Native, {})
})
