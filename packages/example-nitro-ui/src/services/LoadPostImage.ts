import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { PostImages } from "./PostImages"

export class LoadPostImage extends Command.Service<LoadPostImage>()(
  "example-nitro-ui/LoadPostImage",
  {
    args: { postId: Schema.Number },
    success: Schema.Any
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const images = yield* PostImages
      return ({ postId }) => images.loaderFor(postId)
    })
  )
}
