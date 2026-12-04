import { Command, Query } from "effect/ui"
import { Context, Effect, Layer, Option, PubSub, Schema, Stream } from "effect"
import { KeyValueStore } from "effect/persistence"
import { seedShoppingItems, ShoppingItem } from "./shopping-list"

const ITEMS_KEY = "effect-ui-shopping-list:items"

export class ShoppingListStore extends Context.Service<ShoppingListStore, {
  readonly items: Stream.Stream<ReadonlyArray<ShoppingItem>>
  add(text: string): Effect.Effect<void>
  toggle(id: number, checked: boolean): Effect.Effect<void>
  clearCompleted(): Effect.Effect<void>
}>()("effect-ui-react-host/ShoppingListStore") {
  static readonly layer = Layer.effect(
    ShoppingListStore,
    Effect.gen(function*() {
      const kvs = yield* KeyValueStore.KeyValueStore
      const store = KeyValueStore.toSchemaStore(kvs, Schema.Array(ShoppingItem))
      const pubsub = yield* PubSub.bounded<ReadonlyArray<ShoppingItem>>({ capacity: 64, replay: 1 })
      yield* Effect.addFinalizer(() => PubSub.shutdown(pubsub))

      const stored = yield* store.get(ITEMS_KEY).pipe(Effect.orDie)
      let current: ReadonlyArray<ShoppingItem>
      if (Option.isSome(stored)) {
        current = stored.value
      } else {
        current = seedShoppingItems()
        yield* store.set(ITEMS_KEY, current).pipe(Effect.orDie)
      }
      yield* PubSub.publish(pubsub, current)

      const save = Effect.fnUntraced(function*(next: ReadonlyArray<ShoppingItem>) {
        current = next
        yield* store.set(ITEMS_KEY, current).pipe(Effect.orDie)
        yield* PubSub.publish(pubsub, current)
      })

      const add = Effect.fn("ShoppingListStore.add")(function*(text: string) {
        const nextId = current.reduce((max, item) => Math.max(max, item.id), 0) + 1
        yield* save([...current, { id: nextId, text, completed: false }])
      })

      const toggle = Effect.fn("ShoppingListStore.toggle")(function*(id: number, checked: boolean) {
        yield* save(current.map((item) => (item.id === id ? { ...item, completed: checked } : item)))
      })

      const clearCompleted = Effect.fn("ShoppingListStore.clearCompleted")(function*() {
        yield* save(current.filter((item) => !item.completed))
      })

      return ShoppingListStore.of({
        items: Stream.fromPubSub(pubsub),
        add,
        toggle,
        clearCompleted
      })
    })
  )
}

export class WatchShoppingList extends Query.StreamService<WatchShoppingList>()("shopping-list/WatchShoppingList", {
  success: Schema.Array(ShoppingItem)
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function*() {
      const store = yield* ShoppingListStore
      return () => store.items
    })
  )
}

export class AddItem extends Command.Service<AddItem>()("shopping-list/AddItem", {
  args: { text: Schema.String },
  mode: "queue"
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function*() {
      const store = yield* ShoppingListStore
      return ({ text }) => store.add(text)
    })
  )
}

export class ToggleItem extends Command.Service<ToggleItem>()("shopping-list/ToggleItem", {
  args: { id: Schema.Number, checked: Schema.Boolean },
  mode: "queue"
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function*() {
      const store = yield* ShoppingListStore
      return ({ id, checked }) => store.toggle(id, checked)
    })
  )
}

export class ClearCompletedItems extends Command.Service<ClearCompletedItems>()("shopping-list/ClearCompletedItems", {
  mode: "queue"
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function*() {
      const store = yield* ShoppingListStore
      return () => store.clearCompleted()
    })
  )
}

export const ShoppingListHandlersLayer = Layer.mergeAll(
  WatchShoppingList.layer,
  AddItem.layer,
  ToggleItem.layer,
  ClearCompletedItems.layer
).pipe(Layer.provide(ShoppingListStore.layer))
