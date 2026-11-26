import { UiSchema } from "@effect/ui"
import { DayPicker } from "@daypicker/react"
import "@daypicker/react/style.css"
import { Schema } from "effect"
import { component } from "../package"

const Message = UiSchema.TaggedEnum({
  DateSelected: { date: Schema.NullOr(Schema.Date) }
})

export const CalendarDemo = component({
  name: "CalendarDemo",
  model: Schema.Struct({ selectedDate: Schema.NullOr(Schema.Date) }),
  message: Message
}).make({
  init: () => ({ selectedDate: null }),
  update: {
    DateSelected: ($, { date }) => $.evolve({ selectedDate: () => date })
  },
  view: (h, { selectedDate }) => h.section.attr("aria-label", "Calendar demo").children(
    h.h2.children("React DayPicker"),
    h.p.children("A third-party React calendar, controlled by Effect UI."),
    h.react(DayPicker, {
      mode: "single",
      selected: selectedDate ?? undefined
    }).on("onSelect", ([date]) => Message.DateSelected({ date: date ?? null })),
    h.p.attr("role", "status").children(
      selectedDate
        ? `Selected date: ${selectedDate.toLocaleDateString()}`
        : "No date selected."
    ),
    h.button.on("click", Message.DateSelected({ date: null })).children("Clear date")
  )
})
