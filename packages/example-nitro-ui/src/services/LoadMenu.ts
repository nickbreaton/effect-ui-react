import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { PostsApi } from "./PostsApi"
import { PostsListStore } from "./PostsListStore"

export class LoadPosts extends Command.Service<LoadPosts>()("example-nitro-ui/LoadPosts", {
  success: Schema.Struct({
    dataSource: Schema.Any,
    count: Schema.Number
  }),
  error: Schema.String
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* PostsApi
      const store = yield* PostsListStore
      return () =>
        Effect.gen(function* () {
          const posts = yield* api.fetchPosts
          yield* store.replacePosts(posts)
          return { dataSource: store.dataSource, count: posts.length }
        })
    })
  )
}
