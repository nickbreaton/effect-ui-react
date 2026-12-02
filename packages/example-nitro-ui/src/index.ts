import { Renderer } from "effect/ui"
import { Context, Effect, Layer, Scope } from "effect"
import { FetchHttpClient } from "effect/http"
import { ReactHost } from "effect-ui-react"
import { registerApp } from "nitro-ui-renderer"
import { App } from "./App"
import { ColorScheme } from "./services/ColorScheme"
import { LoadComments } from "./services/LoadComments"
import { LoadPostImage } from "./services/LoadPostImage"
import { LoadPosts } from "./services/LoadPosts"
import { PostImages } from "./services/PostImages"
import { PostsApi } from "./services/PostsApi"
import { PostsListStore } from "./services/PostsListStore"
import { PushPost } from "./services/PushPost"
import { SharePostImage } from "./services/SharePostImage"

const BaseServicesLayer = Layer.mergeAll(
  PostsApi.layer,
  PostsListStore.layer,
  PostImages.layer
).pipe(Layer.provide(FetchHttpClient.layer))

const AppLayer = Layer.mergeAll(
  LoadPosts.layer,
  LoadComments.layer,
  LoadPostImage.layer,
  SharePostImage.layer,
  PushPost.layer,
  ColorScheme.layer
).pipe(Layer.provide(BaseServicesLayer))

const renderer = ReactHost.make()
const scope = Effect.runSync(Scope.make())

Effect.runFork(
  Effect.gen(function* () {
    const hostContext = yield* Layer.build(renderer.layer)
    const appContext = yield* Layer.build(AppLayer)
    const fullContext = Context.merge(appContext, hostContext)
    renderer.setContext(fullContext)
    yield* Renderer.mount(App, {}, renderer.container).pipe(Effect.provide(fullContext))
  }).pipe(Scope.provide(scope))
)

registerApp(renderer.Root)
