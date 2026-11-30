import { Command, Query } from "@effect/ui"
import { Context, Effect, Layer, PubSub, Schema, Stream } from "effect"

export const NoteItem = Schema.Struct({
  id: Schema.Number,
  text: Schema.String
})
export type NoteItem = typeof NoteItem.Type

export class NotesStore extends Context.Service<
  NotesStore,
  {
    readonly notes: Stream.Stream<ReadonlyArray<NoteItem>>
    add(text: string): Effect.Effect<void>
  }
>()("example-react-router/NotesStore") {
  static readonly layer = Layer.effect(
    NotesStore,
    Effect.gen(function* () {
      const pubsub = yield* PubSub.bounded<ReadonlyArray<NoteItem>>({ capacity: 64, replay: 1 })
      yield* Effect.addFinalizer(() => PubSub.shutdown(pubsub))

      let current: ReadonlyArray<NoteItem> = [
        { id: 1, text: "Routes mount Effect UI components via h.component" },
        { id: 2, text: "Effect services flow through React Router" }
      ]
      yield* PubSub.publish(pubsub, current)

      const add = Effect.fn("NotesStore.add")(function* (text: string) {
        const nextId = current.reduce((max, item) => Math.max(max, item.id), 0) + 1
        current = [...current, { id: nextId, text }]
        yield* PubSub.publish(pubsub, current)
      })

      return NotesStore.of({
        notes: Stream.fromPubSub(pubsub),
        add
      })
    })
  )
}

export class WatchNotes extends Query.StreamService<WatchNotes>()("notes/WatchNotes", {
  success: Schema.Array(NoteItem)
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const store = yield* NotesStore
      return () => store.notes
    })
  )
}

export class AddNote extends Command.Service<AddNote>()("notes/AddNote", {
  args: { text: Schema.String },
  mode: "queue"
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const store = yield* NotesStore
      return ({ text }) => store.add(text)
    })
  )
}

export const NotesHandlersLayer = Layer.mergeAll(
  WatchNotes.layer,
  AddNote.layer
).pipe(Layer.provide(NotesStore.layer))
