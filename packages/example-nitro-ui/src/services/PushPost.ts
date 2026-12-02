import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { PostsApi, type Post } from "./PostsApi"

export interface PostNavigator {
  readonly push?: (name: string, params: { readonly post: Post }) => void
}

export class PushPost extends Command.Service<PushPost>()("example-nitro-ui/PushPost", {
  args: { navigation: Schema.Any, post: PostsApi.Post },
  success: Schema.Void
}) {
  static readonly layer = this.toLayer(
    Effect.succeed(({ navigation, post }) =>
      Effect.sync(() => {
        const nav = navigation as PostNavigator | undefined
        nav?.push?.("Post", { post })
      })
    )
  )
}
