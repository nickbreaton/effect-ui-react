import { UiSchema } from "@effect/ui"
import { DayPicker } from "@daypicker/react"
import * as Dialog from "@radix-ui/react-dialog"
import "@daypicker/react/style.css"
import { Schema } from "effect"
import { useState, type ReactNode } from "react"
import { NavLink, Route, Routes } from "react-router"
import { component } from "./package"
import { DetailsPage, NotFoundPage, OverviewPage } from "./route-examples"

const Message = UiSchema.TaggedEnum({
  Increment: {},
  DateSelected: { date: Schema.NullOr(Schema.Date) },
  DialogChanged: { open: Schema.Boolean }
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
    dialogOpen: Schema.Boolean
  }),
  message: Message
}).make({
  init: () => ({ count: 0, selectedDate: null, dialogOpen: false }),
  update: {
    Increment: ($) => $.evolve({ count: (n) => n + 1 }),
    DateSelected: ($, { date }) => $.evolve({ selectedDate: () => date }),
    DialogChanged: ($, { open }) => $.evolve({ dialogOpen: () => open })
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
    h.section.attr("aria-label", "Router demo").children(
      h.h2.children("React Router"),
      h.nav.attr("aria-label", "Example routes").children(
        h.react(NavLink, { to: "/", end: true }).children("Overview"),
        h.react(NavLink, { to: "/details/calendar" }).children("Calendar details")
      ),
      h.react(Routes).children(
        h.react(Route, { path: "/", Component: OverviewPage }),
        h.react(Route, { path: "/details/:name", Component: DetailsPage }),
        h.react(Route, { path: "*", Component: NotFoundPage })
      )
    )
  )
})
