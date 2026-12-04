import { Effect, Schema } from "effect"
import { Command } from "effect/ui"
import * as Haptics from "expo-haptics"

/** A light tap from the Taptic Engine. Each press fires its own. */
export class Tap extends Command.Service<Tap>()("haptics/Tap", {
  args: {},
  mode: "concurrent"
}) {
  static readonly layer = this.toLayer(
    Effect.succeed(() =>
      Effect.promise(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)).pipe(Effect.ignore)
    )
  )
}
