import { Context, Effect, flow, Layer, Schema } from "effect"
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http"

const API = "https://jsonplaceholder.typicode.com"

const PostSchema = Schema.Struct({
  id: Schema.Number,
  userId: Schema.Number,
  title: Schema.String,
  body: Schema.String
})

const CommentSchema = Schema.Struct({
  id: Schema.Number,
  email: Schema.String,
  body: Schema.String
})

export type Post = Schema.Schema.Type<typeof PostSchema>
export type Comment = Schema.Schema.Type<typeof CommentSchema>

export class PostsApi extends Context.Service<
  PostsApi,
  {
    readonly fetchPosts: Effect.Effect<ReadonlyArray<Post>, string>
    readonly fetchComments: (postId: number) => Effect.Effect<ReadonlyArray<Comment>, string>
  }
>()("example-nitro-ui/PostsApi") {
  static readonly Post = PostSchema
  static readonly Comment = CommentSchema

  static readonly layer = Layer.effect(
    PostsApi,
    Effect.gen(function* () {
      const client = (yield* HttpClient.HttpClient).pipe(
        HttpClient.mapRequest(
          flow(HttpClientRequest.prependUrl(API), HttpClientRequest.acceptJson)
        ),
        HttpClient.filterStatusOk
      )

      return PostsApi.of({
        fetchPosts: client.get("/posts").pipe(
          Effect.flatMap(HttpClientResponse.schemaBodyJson(Schema.Array(PostSchema))),
          Effect.mapError((cause) => cause.message)
        ),
        fetchComments: (postId) =>
          client.get(`/posts/${postId}/comments`).pipe(
            Effect.flatMap(HttpClientResponse.schemaBodyJson(Schema.Array(CommentSchema))),
            Effect.mapError((cause) => cause.message)
          )
      })
    })
  )
}
