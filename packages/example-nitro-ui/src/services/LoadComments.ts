import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { PostsApi } from "./PostsApi"

export class LoadComments extends Command.Service<LoadComments>()("example-nitro-ui/LoadComments", {
  args: { postId: Schema.Number },
  success: Schema.Array(PostsApi.Comment),
  error: Schema.String
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* PostsApi
      return ({ postId }) => api.fetchComments(postId)
    })
  )
}
