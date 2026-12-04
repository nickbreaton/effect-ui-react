import { Context, Effect, Layer, Schema } from "effect"
import { createListDataSource, ListDataSource } from "nitro-ui-renderer"
import type { Pizza } from "./PizzaApi"

export type MenuRows = {
  readonly pizza: Pizza
}

export class MenuListStore extends Context.Service<
  MenuListStore,
  {
    readonly dataSource: ListDataSource<MenuRows>
    readonly replaceMenu: (pizzas: ReadonlyArray<Pizza>) => Effect.Effect<void>
  }
>()("example-nitro-ui/MenuListStore") {
  // The list keeps one live data source and diffs it in place, so screens pass
  // the instance along rather than a copy of its rows.
  static readonly DataSource = Schema.declare(
    (input): input is ListDataSource<MenuRows> => input instanceof ListDataSource
  )

  static readonly layer = Layer.sync(MenuListStore, () => {
    const dataSource = createListDataSource<MenuRows>({
      isContentEqualByType: {
        pizza: (before, after) =>
          before.data.id === after.data.id && before.data.price === after.data.price
      }
    })
    return MenuListStore.of({
      dataSource,
      replaceMenu: (pizzas) =>
        Effect.sync(() => {
          dataSource.replaceData(
            pizzas.map((pizza) => ({
              type: "pizza" as const,
              key: String(pizza.id),
              data: pizza
            }))
          )
        })
    })
  })
}
