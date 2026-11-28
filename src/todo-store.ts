import { Command, Query } from "@effect/ui"
import { Context, Effect, Layer, Option, PubSub, Schema, Stream } from "effect"
import { KeyValueStore } from "effect/persistence"
import { seedTodoItems, TodoItem } from "./todo"

const TODOS_KEY = "effect-ui-todos:items"

export class TodoStore extends Context.Service<TodoStore, {
  readonly items: Stream.Stream<ReadonlyArray<TodoItem>>
  add(text: string): Effect.Effect<void>
  toggle(id: number, checked: boolean): Effect.Effect<void>
  clearCompleted(): Effect.Effect<void>
}>()("effect-ui-react-host/TodoStore") {
  static readonly layer = Layer.effect(
    TodoStore,
    Effect.gen(function*() {
      const kvs = yield* KeyValueStore.KeyValueStore
      const store = KeyValueStore.toSchemaStore(kvs, Schema.Array(TodoItem))
      const pubsub = yield* PubSub.bounded<ReadonlyArray<TodoItem>>({ capacity: 64, replay: 1 })
      yield* Effect.addFinalizer(() => PubSub.shutdown(pubsub))

      const stored = yield* store.get(TODOS_KEY).pipe(Effect.orDie)
      let current: ReadonlyArray<TodoItem>
      if (Option.isSome(stored)) {
        current = stored.value
      } else {
        current = seedTodoItems()
        yield* store.set(TODOS_KEY, current).pipe(Effect.orDie)
      }
      yield* PubSub.publish(pubsub, current)

      const save = Effect.fnUntraced(function*(next: ReadonlyArray<TodoItem>) {
        current = next
        yield* store.set(TODOS_KEY, current).pipe(Effect.orDie)
        yield* PubSub.publish(pubsub, current)
      })

      const add = Effect.fn("TodoStore.add")(function*(text: string) {
        const nextId = current.reduce((max, item) => Math.max(max, item.id), 0) + 1
        yield* save([...current, { id: nextId, text, completed: false }])
      })

      const toggle = Effect.fn("TodoStore.toggle")(function*(id: number, checked: boolean) {
        yield* save(current.map((item) => (item.id === id ? { ...item, completed: checked } : item)))
      })

      const clearCompleted = Effect.fn("TodoStore.clearCompleted")(function*() {
        yield* save(current.filter((item) => !item.completed))
      })

      return TodoStore.of({
        items: Stream.fromPubSub(pubsub),
        add,
        toggle,
        clearCompleted
      })
    })
  )
}

export class WatchTodos extends Query.StreamService<WatchTodos>()("todos/WatchTodos", {
  success: Schema.Array(TodoItem)
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function*() {
      const store = yield* TodoStore
      return () => store.items
    })
  )
}

export class AddTodo extends Command.Service<AddTodo>()("todos/AddTodo", {
  args: { text: Schema.String },
  mode: "queue"
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function*() {
      const store = yield* TodoStore
      return ({ text }) => store.add(text)
    })
  )
}

export class ToggleTodo extends Command.Service<ToggleTodo>()("todos/ToggleTodo", {
  args: { id: Schema.Number, checked: Schema.Boolean },
  mode: "queue"
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function*() {
      const store = yield* TodoStore
      return ({ id, checked }) => store.toggle(id, checked)
    })
  )
}

export class ClearCompletedTodos extends Command.Service<ClearCompletedTodos>()("todos/ClearCompletedTodos", {
  mode: "queue"
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function*() {
      const store = yield* TodoStore
      return () => store.clearCompleted()
    })
  )
}

export const TodoHandlersLayer = Layer.mergeAll(
  WatchTodos.layer,
  AddTodo.layer,
  ToggleTodo.layer,
  ClearCompletedTodos.layer
).pipe(Layer.provide(TodoStore.layer))
