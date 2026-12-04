import { Schema } from "effect"
import { Command, UiSchema } from "effect/ui"
import { Platform, PlatformColor, Pressable, Text, View } from "react-native"
import { React } from "effect-ui-react"
import { Tap } from "./haptics"

const Msg = UiSchema.TaggedEnum({
  Decrement: {},
  Increment: {}
})

// System colors, which follow light and dark mode on their own.
const label = Platform.select({ ios: PlatformColor("label"), default: PlatformColor("?android:attr/textColorPrimary") })
const background = Platform.select({
  ios: PlatformColor("systemBackground"),
  default: PlatformColor("?android:attr/colorBackground")
})

const button = { paddingHorizontal: 28, paddingVertical: 14, borderRadius: 14, backgroundColor: "#4f46e5" }
const buttonText = { color: "white", fontSize: 28, fontWeight: "600" } as const

const tap = Tap.make({}).pipe(Command.asNoop)

export const Counter = React.component({
  name: "Counter",
  model: Schema.Number,
  message: Msg
}).make({
  init: () => 0,
  update: {
    Decrement: ($) => $.set($.model - 1).run(tap),
    Increment: ($) => $.set($.model + 1).run(tap)
  },
  view: (h, count) =>
    h.el(View)
      .props({ style: { flex: 1, alignItems: "center", justifyContent: "center", gap: 24, backgroundColor: background } })
      .children(
        h.el(Text).props({ style: { color: label, fontSize: 72, fontWeight: "700", fontVariant: ["tabular-nums"] } }).children(String(count)),
        h.el(View).props({ style: { flexDirection: "row", gap: 16 } }).children(
          h.el(Pressable).props({ style: button, onPress: h.event(Msg.Decrement()) }).children(
            h.el(Text).props({ style: buttonText }).children("−")
          ),
          h.el(Pressable).props({ style: button, onPress: h.event(Msg.Increment()) }).children(
            h.el(Text).props({ style: buttonText }).children("+")
          )
        )
      )
})
