import { Accordion, Badge, Button, Card, Group, Progress, Slider, Stack, Text } from "@mantine/core"
import type { View } from "@effect/ui"
import type { Elements } from "../package"

export function MantineDemo<Msg>(
  h: View.WithTags<Msg, unknown, Elements>,
  { value, onChange }: {
    value: number
    onChange: (value: number) => Msg
  }
) {
  return h.section.attr("aria-label", "Mantine demo").children(
    h.h2.children("Mantine"),
    h.p.children("Styled React components using the same generic bridge."),
    h.react(Card<"div">, { withBorder: true, shadow: "sm", radius: "md", padding: "lg" }).children(
      h.react(Stack, { gap: "lg" }).children(
        h.react(Group, { justify: "space-between" }).children(
          h.react(Text<"p">, { fw: 600 }).children("Project progress"),
          h.react(Badge<"div">, { variant: "light", color: "indigo" }).children(`${value}%`)
        ),
        h.react(Text<"p">, { size: "sm", c: "dimmed" }).children(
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
        }).on("onChange", ([value]) => onChange(value)),
        h.react(Progress, { value, color: "indigo", size: "lg", radius: "xl", "aria-label": "Project progress" }),
        h.react(Button<"button">, { variant: "light", color: "indigo" })
          .on("onClick", onChange(40)).children("Reset progress"),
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
}
