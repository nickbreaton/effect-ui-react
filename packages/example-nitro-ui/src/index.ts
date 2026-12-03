import { Effect, Layer } from "effect"
import { FetchHttpClient } from "effect/http"
import { NitroHost } from "effect-ui-react/nitro-ui"
import { registerApp } from "nitro-ui-renderer"
import { App } from "./App"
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
  PushPost.layer
).pipe(Layer.provide(BaseServicesLayer))

const host = NitroHost.make()
registerApp(host.Root)

NitroHost.mount(App, {}, host).pipe(
  Layer.provide(AppLayer),
  Layer.launch,
  Effect.runFork
)
