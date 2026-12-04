import { Context, Effect, flow, Layer, Schema } from "effect"
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http"

const API = "https://funapi.dev/api/pizza/v1"

const PizzaSchema = Schema.Struct({
  id: Schema.Number,
  name: Schema.String,
  price: Schema.Number,
  vegetarian: Schema.Boolean,
  controversial: Schema.optional(Schema.Boolean)
})

const SizeSchema = Schema.Literals(["S", "M", "L"])

const OrderSchema = Schema.Struct({
  id: Schema.Number,
  pizza: Schema.String,
  size: SizeSchema,
  address: Schema.String,
  status: Schema.String,
  etaMinutes: Schema.Number
})

const MenuResponse = Schema.Struct({ data: Schema.Array(PizzaSchema) })
const ErrorResponse = Schema.Struct({ message: Schema.String })

export type Pizza = Schema.Schema.Type<typeof PizzaSchema>
export type Size = Schema.Schema.Type<typeof SizeSchema>
export type Order = Schema.Schema.Type<typeof OrderSchema>

export class PizzaApi extends Context.Service<
  PizzaApi,
  {
    readonly fetchMenu: Effect.Effect<ReadonlyArray<Pizza>, string>
    readonly placeOrder: (order: {
      readonly pizzaId: number
      readonly size: Size
      readonly address: string
    }) => Effect.Effect<Order, string>
  }
>()("example-nitro-ui/PizzaApi") {
  static readonly Pizza = PizzaSchema
  static readonly Size = SizeSchema
  static readonly Order = OrderSchema

  static readonly layer = Layer.effect(
    PizzaApi,
    Effect.gen(function* () {
      const client = (yield* HttpClient.HttpClient).pipe(
        HttpClient.mapRequest(
          flow(HttpClientRequest.prependUrl(API), HttpClientRequest.acceptJson)
        )
      )

      return PizzaApi.of({
        fetchMenu: client.get("/menu").pipe(
          Effect.flatMap(HttpClientResponse.filterStatusOk),
          Effect.flatMap(HttpClientResponse.schemaBodyJson(MenuResponse)),
          Effect.map((menu) => menu.data),
          Effect.mapError((cause) => cause.message)
        ),
        // The API explains a rejected order (unknown pizza, bad size, missing
        // address) in the body of its 400, so that message becomes the error.
        placeOrder: (order) =>
          client.execute(
            HttpClientRequest.post("/orders").pipe(HttpClientRequest.bodyJsonUnsafe(order))
          ).pipe(
            Effect.mapError((cause) => cause.message),
            Effect.flatMap(HttpClientResponse.matchStatus({
              "2xx": (response) =>
                HttpClientResponse.schemaBodyJson(OrderSchema)(response).pipe(
                  Effect.mapError((cause) => cause.message)
                ),
              400: (response) =>
                HttpClientResponse.schemaBodyJson(ErrorResponse)(response).pipe(
                  Effect.mapError((cause) => cause.message),
                  Effect.flatMap(({ message }) => Effect.fail(message))
                ),
              orElse: (response) => Effect.fail(`The pizzeria answered ${response.status}.`)
            }))
          )
      })
    })
  )
}
