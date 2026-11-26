import { UiSchema } from "@effect/ui"
import { MantineProvider } from "@mantine/core"
import { Schema } from "effect"
import { component } from "./package"
import { CalendarDemo } from "./components/CalendarDemo"
import { DialogDemo } from "./components/DialogDemo"
import { MantineDemo } from "./components/MantineDemo"

const Message = UiSchema.TaggedEnum({
  Increment: {}
})

export const App = component({
  name: "App",
  model: Schema.Struct({ count: Schema.Number }),
  message: Message
}).make({
  init: () => ({ count: 0 }),
  update: {
    Increment: ($) => $.evolve({ count: (n) => n + 1 })
  },
  view: (h, model) => h.react(MantineProvider, { defaultColorScheme: "light" }).children(
    h.main.class("app").children(
      h.h1.children("Effect UI → React → DOM"),
      h.p.children(`Effect UI count: ${model.count}`),
      h.button.on("click", Message.Increment()).children("Increment Effect UI"),
      CalendarDemo(h, {}),
      DialogDemo(h, {
        props: { count: model.count },
        onEmit: { IncrementRequested: () => Message.Increment() }
      }),
      MantineDemo(h, {})
    )
  )
})
