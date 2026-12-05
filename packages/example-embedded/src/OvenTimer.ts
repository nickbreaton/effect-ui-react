import { Subscription, UiSchema } from "effect/ui"
import { Schema, Stream } from "effect"
import { React } from "effect-ui-react"

const OvenTimerMessage = UiSchema.TaggedEnum({ Ticked: {} })

/**
 * Counts the seconds a pizza has been in the oven. The tick is a Subscription,
 * so it runs for as long as the component is mounted and stops when the
 * surrounding React app unmounts it.
 */
export const OvenTimer = React.component({
  name: "OvenTimer",
  props: Schema.Struct({ pizza: Schema.String }),
  model: Schema.Number,
  message: OvenTimerMessage
}).make({
  init: () => 0,
  update: { Ticked: ($) => $.model + 1 },
  subscriptions: () => [
    Subscription.make("tick", Stream.tick("1 second").pipe(Stream.drop(1), Stream.map(() => OvenTimerMessage.Ticked())))
  ],
  view: (h, seconds) =>
    h.p.props({ className: "timer", role: "timer", "aria-label": `${h.props.pizza} timer` }).children(
      `The ${h.props.pizza} pizza has been baking for ${seconds} ${seconds === 1 ? "second" : "seconds"}`
    )
})
