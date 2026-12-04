import { Context, Effect, Layer } from "effect"
import { createListDataSource, type ListDataSource } from "nitro-ui-renderer"
import type { Post } from "./PostsApi"

export type PostRows = {
  readonly post: Post
}

export class PostsListStore extends Context.Service<
  PostsListStore,
  {
    readonly dataSource: ListDataSource<PostRows>
    readonly replacePosts: (posts: ReadonlyArray<Post>) => Effect.Effect<void>
  }
>()("example-nitro-ui/PostsListStore") {
  static readonly layer = Layer.sync(PostsListStore, () => {
    const dataSource = createListDataSource<PostRows>({
      isContentEqualByType: {
        post: (before, after) => before.data.id === after.data.id
      }
    })
    return PostsListStore.of({
      dataSource,
      replacePosts: (posts) =>
        Effect.sync(() => {
          dataSource.replaceData(
            posts.map((post) => ({
              type: "post" as const,
              key: String(post.id),
              data: post
            }))
          )
        })
    })
  })
}
