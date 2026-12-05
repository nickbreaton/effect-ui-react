import { Effect, Layer } from "effect"
import { FetchHttpClient } from "effect/http"
import { NitroHost } from "effect-ui-nitro"
import { registerApp } from "nitro-ui-renderer"
import { App } from "./App"
import { DismissKeyboard } from "./services/DismissKeyboard"
import { LoadMenu } from "./services/LoadMenu"
import { MenuListStore } from "./services/MenuListStore"
import { PizzaApi } from "./services/PizzaApi"
import { PlaceOrder } from "./services/PlaceOrder"
import { PushPizza } from "./services/PushPizza"

const BaseServicesLayer = Layer.mergeAll(
  PizzaApi.layer,
  MenuListStore.layer
).pipe(Layer.provide(FetchHttpClient.layer))

const AppLayer = Layer.mergeAll(
  DismissKeyboard.layer,
  LoadMenu.layer,
  PlaceOrder.layer,
  PushPizza.layer
).pipe(Layer.provide(BaseServicesLayer))

const host = NitroHost.makeHost()
registerApp(host.Root)

NitroHost.mount(App, {}, host).pipe(
  Layer.provide(AppLayer),
  Layer.launch,
  Effect.runFork
)
