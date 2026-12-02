import { ShareSheet } from "app-sharesheet"
import { Command, Subscription } from "effect/ui"
import { Context, Effect, Layer, Queue, Schema, Stream } from "effect"
import {
  Appearance,
  createListDataSource,
  type ColorSchemeName,
  type ListDataSource
} from "nitro-ui-renderer"
import { ImageLoader } from "nitro-ui-renderer/hybrids"

const API = "https://jsonplaceholder.typicode.com"

export const PostSchema = Schema.Struct({
  id: Schema.Number,
  userId: Schema.Number,
  title: Schema.String,
  body: Schema.String
})
export type Post = Schema.Schema.Type<typeof PostSchema>

export const CommentSchema = Schema.Struct({
  id: Schema.Number,
  name: Schema.String,
  email: Schema.String,
  body: Schema.String
})
export type Comment = Schema.Schema.Type<typeof CommentSchema>

export type PostRows = {
  readonly post: Post
}

export class PostsApi extends Context.Service<
  PostsApi,
  {
    readonly fetchPosts: Effect.Effect<ReadonlyArray<Post>, string>
    readonly fetchComments: (postId: number) => Effect.Effect<ReadonlyArray<Comment>, string>
  }
>()("example-nitro-ui/PostsApi") {
  static readonly layer = Layer.succeed(PostsApi, {
    fetchPosts: Effect.tryPromise({
      try: async () => {
        const response = await fetch(`${API}/posts`)
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.json()
      },
      catch: (cause) => (cause instanceof Error ? cause.message : String(cause))
    }).pipe(
      Effect.flatMap(Schema.decodeUnknownEffect(Schema.Array(PostSchema))),
      Effect.mapError((cause) => (cause instanceof Error ? cause.message : String(cause)))
    ),
    fetchComments: (postId) =>
      Effect.tryPromise({
        try: async () => {
          const response = await fetch(`${API}/posts/${postId}/comments`)
          if (!response.ok) throw new Error(`HTTP ${response.status}`)
          return response.json()
        },
        catch: (cause) => (cause instanceof Error ? cause.message : String(cause))
      }).pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(Schema.Array(CommentSchema))),
        Effect.mapError((cause) => (cause instanceof Error ? cause.message : String(cause)))
      )
  })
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

export class LoadComments extends Command.Service<LoadComments>()("example-nitro-ui/LoadComments", {
  args: { postId: Schema.Number },
  success: Schema.Array(CommentSchema),
  error: Schema.String
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* PostsApi
      return ({ postId }) => api.fetchComments(postId)
    })
  )
}

export const AppLayer = Layer.mergeAll(LoadPosts.layer, LoadComments.layer).pipe(
  Layer.provide(Layer.mergeAll(PostsApi.layer, PostsListStore.layer))
)

export const PushPost = Command.make(
  "PushPost",
  { args: { navigation: Schema.Any, post: PostSchema } },
  ({ navigation, post }) =>
    Effect.sync(() => {
      const nav = navigation as { push?: (name: string, params: { post: Post }) => void } | undefined
      nav?.push?.("Post", { post })
    })
)

function readColorSchemeSafe(): ColorSchemeName {
  try {
    return Appearance.getColorScheme()
  } catch {
    return "light"
  }
}

const postImageBytes = new Map<number, Promise<ArrayBuffer>>()
const postImageLoaders = new Map<number, ImageLoader>()

function fetchPostImageBytes(postId: number): Promise<ArrayBuffer> {
  let bytes = postImageBytes.get(postId)
  if (bytes === undefined) {
    bytes = fetch(`https://picsum.photos/seed/post-${postId}/800/450`)
      .then(async (response) => {
        if (!response.ok) throw new Error(`Image request failed: ${response.status}`)
        return response.arrayBuffer()
      })
      .catch((error) => {
        postImageBytes.delete(postId)
        throw error
      })
    postImageBytes.set(postId, bytes)
  }
  return bytes
}

export function postImageLoader(postId: number): ImageLoader {
  let loader = postImageLoaders.get(postId)
  if (loader === undefined) {
    loader = new ImageLoader(() => fetchPostImageBytes(postId))
    postImageLoaders.set(postId, loader)
  }
  return loader
}

export const SharePostImage = Command.make(
  "SharePostImage",
  { args: { postId: Schema.Number, title: Schema.String } },
  ({ postId, title }) =>
    Effect.tryPromise(async () => {
      const data = await fetchPostImageBytes(postId)
      await ShareSheet.shareImage(data, title)
    }).pipe(Effect.ignore)
)

export function colorSchemeSub<Msg>(onScheme: (scheme: ColorSchemeName) => Msg) {
  return Subscription.make(
    "ColorScheme",
    Stream.callback<ColorSchemeName>((queue) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          Queue.offerUnsafe(queue, readColorSchemeSafe())
          return Appearance.addOnColorSchemeChangedListener((scheme) => {
            Queue.offerUnsafe(queue, scheme)
          })
        }),
        (sub) => Effect.sync(() => sub.remove())
      )
    ).pipe(Stream.map(onScheme))
  )
}
