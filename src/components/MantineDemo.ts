import { UiSchema } from "@effect/ui"
import { Accordion, Badge as MantineBadge, Button as MantineButton, Card as MantineCard, Group, Progress, Slider, Stack, Text as MantineText } from "@mantine/core"
import { Schema } from "effect"
import { component } from "../package"

// Specialize polymorphic components once so the bridge retains DOM props and events.
const Card = MantineCard<"div">
const Text = MantineText<"p">
const Badge = MantineBadge<"div">
const Button = MantineButton<"button">

const Message = UiSchema.TaggedEnum({ LevelChanged: { value: Schema.Number } })

export const MantineDemo = component({
  name: "MantineDemo",
  model: Schema.Struct({ value: Schema.Number }),
  message: Message
}).make({
  init: () => ({ value: 40 }),
  update: {
    LevelChanged: ($, { value }) => $.evolve({ value: () => value })
  },
  view: (h, { value }) => h.section.attr("aria-label", "Mantine demo").children(
    h.h2.children("Mantine"),
    h.p.children("Styled React components using the same generic bridge."),
    h.react(Card, { withBorder: true, shadow: "sm", radius: "md", padding: "lg" }).children(
      h.react(Stack, { gap: "lg" }).children(
        h.react(Group, { justify: "space-between" }).children(
          h.react(Text, { fw: 600 }).children("Project progress"),
          h.react(Badge, { variant: "light", color: "indigo" }).children(`${value}%`)
        ),
        h.react(Text, { size: "sm", c: "dimmed" }).children(
          "Move the slider. Effect UI owns the value; Mantine handles the UI."
        ),
        h.react(Slider, {
          value,
          color: "indigo",
          thumbLabel: "Project progress",
          label: (value: number) => h.strong.children(`${value}% complete`).toReactElement(),
          labelAlwaysOn: true,
          marks: [{ value: 0, label: "0%" }, { value: 50, label: "50%" }, { value: 100, label: "100%" }],
          mb: "md"
        }).on("onChange", ([value]) => Message.LevelChanged({ value })),
        h.react(Progress, { value, color: "indigo", size: "lg", radius: "xl", "aria-label": "Project progress" }),
        h.react(Button, { variant: "light", color: "indigo" })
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
})
