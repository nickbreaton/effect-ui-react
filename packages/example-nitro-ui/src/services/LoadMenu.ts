import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { MenuListStore } from "./MenuListStore"
import { PizzaApi } from "./PizzaApi"

export class LoadMenu extends Command.Service<LoadMenu>()("example-nitro-ui/LoadMenu", {
  success: Schema.Struct({
    dataSource: MenuListStore.DataSource,
    count: Schema.Number
  }),
  error: Schema.String
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* PizzaApi
      const store = yield* MenuListStore
      return () =>
        Effect.gen(function* () {
          const pizzas = yield* api.fetchMenu
          yield* store.replaceMenu(pizzas)
          return { dataSource: store.dataSource, count: pizzas.length }
        })
    })
  )
}
