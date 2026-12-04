import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { PizzaApi } from "./PizzaApi"

export class PlaceOrder extends Command.Service<PlaceOrder>()("example-nitro-ui/PlaceOrder", {
  args: { pizzaId: Schema.Number, size: PizzaApi.Size, address: Schema.String },
  success: PizzaApi.Order,
  error: Schema.String
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* PizzaApi
      return (order) => api.placeOrder(order)
    })
  )
}
