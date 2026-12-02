import { Command, Subscription } from "@effect/ui"
import { Context, Effect, Layer, Queue, Schema, Stream } from "effect"
import {
  Appearance,
  createListDataSource,
  type ColorSchemeName,
  type EdgeInsets,
  type ListDataSource,
  type ViewController
} from "nitro-ui-renderer"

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

export const EdgeInsetsSchema = Schema.Struct({
  top: Schema.Number,
  right: Schema.Number,
  bottom: Schema.Number,
  left: Schema.Number
})

export type PostRows = {
  readonly post: Post
}

export class PostsApi extends Context.Service<
  PostsApi,
  {
    readonly fetchPosts: Effect.Effect<ReadonlyArray<Post>, string>
    readonly fetchComments: (postId: number) => Effect.Effect<ReadonlyArray<Comment>, string>
  }
>()("example-nitroui/PostsApi") {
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
>()("example-nitroui/PostsListStore") {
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

export class LoadPosts extends Command.Service<LoadPosts>()("example-nitroui/LoadPosts", {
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

export class LoadComments extends Command.Service<LoadComments>()("example-nitroui/LoadComments", {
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

function readSafeArea(vc: ViewController): EdgeInsets {
  const insets = vc.view.safeAreaInsets
  return {
    top: insets.top,
    right: insets.right,
    bottom: insets.bottom,
    left: insets.left
  }
}

export function safeAreaSub<Msg>(vc: unknown, onInsets: (insets: EdgeInsets) => Msg) {
  return Subscription.make(
    "SafeArea",
    Stream.callback<EdgeInsets>((queue) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          const controller = vc as ViewController | undefined
          if (controller === undefined) {
            Queue.offerUnsafe(queue, { top: 0, right: 0, bottom: 0, left: 0 })
            return undefined
          }
          Queue.offerUnsafe(queue, readSafeArea(controller))
          return controller.addOnSafeAreaInsetsChangedListener(() => {
            Queue.offerUnsafe(queue, readSafeArea(controller))
          })
        }),
        (sub) => Effect.sync(() => sub?.remove())
      )
    ).pipe(Stream.map(onInsets))
  )
}
