import { UiSchema } from "@effect/ui"
import { MantineProvider } from "@mantine/core"
import { Schema } from "effect"
import { component } from "./package"
import { CalendarDemo } from "./components/CalendarDemo"
import { DialogDemo } from "./components/DialogDemo"
import { MantineDemo } from "./components/MantineDemo"

const Message = UiSchema.TaggedEnum({
  Increment: {},
  DateSelected: { date: Schema.NullOr(Schema.Date) },
  DialogChanged: { open: Schema.Boolean },
  LevelChanged: { value: Schema.Number }
})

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
  view: (h, model) => h.react(MantineProvider, { defaultColorScheme: "light" }).children(
    h.main.class("app").children(
      h.h1.children("Effect UI → React → DOM"),
      h.p.children(`Effect UI count: ${model.count}`),
      h.button.on("click", Message.Increment()).children("Increment Effect UI"),
      CalendarDemo(h, {
        selectedDate: model.selectedDate,
        onSelect: (date) => Message.DateSelected({ date })
      }),
      DialogDemo(h, {
        open: model.dialogOpen,
        count: model.count,
        onOpenChange: (open) => Message.DialogChanged({ open }),
        onIncrement: Message.Increment()
      }),
      MantineDemo(h, {
        value: model.level,
        onChange: (value) => Message.LevelChanged({ value })
      })
    )
  )
})
