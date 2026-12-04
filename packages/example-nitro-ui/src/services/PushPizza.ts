import { Command } from "effect/ui"
import { Effect, Predicate, Schema } from "effect"
import type { StackNavigationProp } from "nitro-ui-navigation"
import { PizzaApi, type Pizza } from "./PizzaApi"

export type Routes = {
  Menu: undefined
  Pizza: { pizza: Pizza }
}

export type Navigation = StackNavigationProp<Routes>

// The stack navigator hands each screen a live navigation object, so the
// schema checks for the `push` the command calls instead of decoding data.
const NavigationSchema = Schema.declare(
  (input): input is Navigation =>
    Predicate.hasProperty(input, "push") && Predicate.isFunction(input.push)
)

export class PushPizza extends Command.Service<PushPizza>()("example-nitro-ui/PushPizza", {
  args: { navigation: NavigationSchema, pizza: PizzaApi.Pizza },
  success: Schema.Void
}) {
  static readonly Navigation = NavigationSchema

  static readonly layer = this.toLayer(
    Effect.succeed(({ navigation, pizza }) =>
      Effect.sync(() => navigation.push("Pizza", { pizza }))
    )
  )
}
