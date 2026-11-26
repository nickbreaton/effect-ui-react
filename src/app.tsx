import { UiSchema } from "@effect/ui"
import { DayPicker } from "@daypicker/react"
import * as Dialog from "@radix-ui/react-dialog"
import { Accordion, Badge, Button, Card, Group, Progress, Slider, Stack, Text } from "@mantine/core"
import "@daypicker/react/style.css"
import { Schema } from "effect"
import { useState, type ReactNode } from "react"
import { component } from "./package"

const Message = UiSchema.TaggedEnum({
  Increment: {},
  DateSelected: { date: Schema.NullOr(Schema.Date) },
  DialogChanged: { open: Schema.Boolean },
  LevelChanged: { value: Schema.Number }
})

// An ordinary React component: hooks and function-valued props work normally.
function ReactCounter({ count, onIncrement, children }: {
  count: number
  onIncrement?: () => void
  children?: ReactNode
}) {
  const [local, setLocal] = useState(0)
  return (
    <section>
      <h2>Ordinary React component</h2>
      <p>Effect UI count: {count}</p>
      <button onClick={onIncrement}>Increment Effect UI from React</button>{" "}
      <button onClick={() => setLocal((n) => n + 1)}>React local count: {local}</button>
      {children}
    </section>
  )
}

export const App = component({
  name: "App",
  model: Schema.Struct({
    count: Schema.Number,
    selectedDate: Schema.NullOr(Schema.Date),
    dialogOpen: Schema.Boolean,
    level: Schema.Number
  }),
  message: Message
}).make({
  init: () => ({ count: 0, selectedDate: null, dialogOpen: false, level: 40 }),
  update: {
    Increment: ($) => $.evolve({ count: (n) => n + 1 }),
    DateSelected: ($, { date }) => $.evolve({ selectedDate: () => date }),
    DialogChanged: ($, { open }) => $.evolve({ dialogOpen: () => open }),
    LevelChanged: ($, { value }) => $.evolve({ level: () => value })
  },
  view: (h, model) => h.main.class("app").children(
    h.h1.children("Effect UI → React → DOM"),
    h.p.children(`Effect UI count: ${model.count}`),
    h.button.on("click", Message.Increment()).children("Increment Effect UI"),
    h.react(ReactCounter, { count: model.count })
      .on("onIncrement", Message.Increment())
      .children(h.p.children("This child uses the Effect UI HTML API.")),
    h.section.attr("aria-label", "Calendar demo").children(
      h.h2.children("React DayPicker"),
      h.p.children("A third-party React calendar, controlled by Effect UI."),
      h.react(DayPicker, {
        mode: "single",
        selected: model.selectedDate ?? undefined
      }).on("onSelect", ([date]) => Message.DateSelected({ date: date ?? null })),
      h.p.attr("role", "status").children(
        model.selectedDate
          ? `Selected date: ${model.selectedDate.toLocaleDateString()}`
          : "No date selected."
      ),
      h.button.on("click", Message.DateSelected({ date: null })).children("Clear date")
    ),
    h.section.attr("aria-label", "Dialog demo").children(
      h.h2.children("Radix UI dialog"),
      h.p.children("Context, a portal, and asChild composition through the generic bridge."),
      h.react(Dialog.Root, { open: model.dialogOpen })
        .on("onOpenChange", ([open]) => Message.DialogChanged({ open }))
        .children(
          h.react(Dialog.Trigger, { asChild: true }).children(
            h.button.children("Open dialog")
          ),
          h.react(Dialog.Portal).children(
            h.react(Dialog.Overlay, { className: "dialog-overlay" }),
            h.react(Dialog.Content, { className: "dialog-content" }).children(
              h.react(Dialog.Title).children("Hello from Radix UI"),
              h.react(Dialog.Description).children(
                "This dialog is portaled into the document body. Effect UI controls its open state."
              ),
              h.p.children(`Effect UI count: ${model.count}`),
              h.button.on("click", Message.Increment()).children("Increment inside dialog"),
              h.react(Dialog.Close, { asChild: true }).children(
                h.button.children("Close dialog")
              )
            )
          )
        )
    ),
    h.section.attr("aria-label", "Mantine demo").children(
      h.h2.children("Mantine"),
      h.p.children("Styled React components using the same generic bridge."),
      h.react(Card<"div">, { withBorder: true, shadow: "sm", radius: "md", padding: "lg" }).children(
        h.react(Stack, { gap: "lg" }).children(
          h.react(Group, { justify: "space-between" }).children(
            h.react(Text<"p">, { fw: 600 }).children("Project progress"),
            h.react(Badge<"div">, { variant: "light", color: "indigo" }).children(`${model.level}%`)
          ),
          h.react(Text<"p">, { size: "sm", c: "dimmed" }).children(
            "Move the slider. Effect UI owns the value; Mantine handles the UI."
          ),
          h.react(Slider, {
            value: model.level,
            color: "indigo",
            thumbLabel: "Project progress",
            label: (value: number) => h.strong.children(`${value}% complete`).toReactElement(),
            labelAlwaysOn: true,
            marks: [{ value: 0, label: "0%" }, { value: 50, label: "50%" }, { value: 100, label: "100%" }],
            mb: "md"
          }).on("onChange", ([value]) => Message.LevelChanged({ value })),
          h.react(Progress, { value: model.level, color: "indigo", size: "lg", radius: "xl", "aria-label": "Project progress" }),
          h.react(Button<"button">, { variant: "light", color: "indigo" })
            .on("onClick", Message.LevelChanged({ value: 40 })).children("Reset progress"),
          h.react(Accordion, { variant: "separated", defaultValue: "about" }).children(
            h.react(Accordion.Item, { value: "about" }).children(
              h.react(Accordion.Control).children("How is this rendered?"),
              h.react(Accordion.Panel).children(
                "These are ordinary Mantine components, rendered directly through h.react. No component-specific adapter is involved."
              )
            ),
            h.react(Accordion.Item, { value: "state" }).children(
              h.react(Accordion.Control).children("Who owns the state?"),
              h.react(Accordion.Panel).children(
                "Effect UI owns the slider value. Mantine owns which accordion panels are expanded."
              )
            )
          )
        )
      )
    )
  )
})
