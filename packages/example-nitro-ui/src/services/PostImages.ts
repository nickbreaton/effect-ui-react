import { Cache, Context, Duration, Effect, Exit, Layer } from "effect"
import { HttpClient, HttpClientRequest } from "effect/http"
import { ImageLoader } from "nitro-ui-renderer/hybrids"

export type { ImageLoader }

const IMAGE_BASE = "https://picsum.photos"

export class PostImages extends Context.Service<
  PostImages,
  {
    readonly fetchBytes: (postId: number) => Effect.Effect<ArrayBuffer, string>
    readonly loaderFor: (postId: number) => Effect.Effect<ImageLoader>
  }
>()("example-nitro-ui/PostImages") {
  static readonly layer = Layer.effect(
    PostImages,
    Effect.gen(function* () {
      const client = (yield* HttpClient.HttpClient).pipe(
        HttpClient.mapRequest(HttpClientRequest.prependUrl(IMAGE_BASE)),
        HttpClient.filterStatusOk
      )

      const bytesCache = yield* Cache.makeWith(
        (postId: number) =>
          client.get(`/seed/post-${postId}/800/450`).pipe(
            Effect.flatMap((response) => response.arrayBuffer),
            Effect.mapError((cause) => cause.message)
          ),
        {
          capacity: 128,
          timeToLive: (exit) => (Exit.isSuccess(exit) ? Duration.infinity : Duration.zero)
        }
      )

      const loadersByPostId = new Map<number, ImageLoader>()

      const fetchBytes = (postId: number) => Cache.get(bytesCache, postId)

      return PostImages.of({
        fetchBytes,
        loaderFor: (postId) =>
          Effect.sync(() => {
            let loader = loadersByPostId.get(postId)
            if (loader === undefined) {
              loader = new ImageLoader(() => Effect.runPromise(fetchBytes(postId)))
              loadersByPostId.set(postId, loader)
            }
            return loader
          })
      })
    })
  )
}
