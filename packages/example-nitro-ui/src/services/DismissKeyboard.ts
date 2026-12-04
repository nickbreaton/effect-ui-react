import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { Keyboard } from "nitro-ui-renderer"

export class DismissKeyboard extends Command.Service<DismissKeyboard>()(
  "example-nitro-ui/DismissKeyboard",
  { success: Schema.Void }
) {
  static readonly layer = this.toLayer(
    Effect.succeed(() => Effect.promise(() => Keyboard.dismiss()).pipe(Effect.ignore))
  )
}
