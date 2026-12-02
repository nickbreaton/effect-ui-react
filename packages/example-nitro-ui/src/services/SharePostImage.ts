import { ShareSheet } from "app-sharesheet"
import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { PostImages } from "./PostImages"

export class SharePostImage extends Command.Service<SharePostImage>()(
  "example-nitro-ui/SharePostImage",
  {
    args: { postId: Schema.Number, title: Schema.String },
    success: Schema.Void
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const images = yield* PostImages
      return ({ postId, title }) =>
        images.fetchBytes(postId).pipe(
          Effect.flatMap((data) => Effect.tryPromise(() => ShareSheet.shareImage(data, title))),
          Effect.ignore
        )
    })
  )
}
