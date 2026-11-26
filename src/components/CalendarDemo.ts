import { DayPicker } from "@daypicker/react"
import "@daypicker/react/style.css"
import type { View } from "@effect/ui"
import type { Elements } from "../package"

export function CalendarDemo<Msg>(
  h: View.WithTags<Msg, unknown, Elements>,
  { selectedDate, onSelect }: {
    selectedDate: Date | null
    onSelect: (date: Date | null) => Msg
  }
) {
  return h.section.attr("aria-label", "Calendar demo").children(
    h.h2.children("React DayPicker"),
    h.p.children("A third-party React calendar, controlled by Effect UI."),
    h.react(DayPicker, {
      mode: "single",
      selected: selectedDate ?? undefined
    }).on("onSelect", ([date]) => onSelect(date ?? null)),
    h.p.attr("role", "status").children(
      selectedDate
        ? `Selected date: ${selectedDate.toLocaleDateString()}`
        : "No date selected."
    ),
    h.button.on("click", onSelect(null)).children("Clear date")
  )
}
