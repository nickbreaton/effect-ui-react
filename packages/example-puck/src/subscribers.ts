import { Command, Query } from "effect/ui"
import { Context, Effect, Layer, PubSub, Schema, Stream } from "effect"

/**
 * A tiny in-memory mailing list. Blocks on the page reach it through Effect
 * services, so a Signup block and a SubscriberCount block share it even
 * though Puck renders them independently inside its preview iframe.
 */
export class Subscribers extends Context.Service<
  Subscribers,
  {
    readonly count: Stream.Stream<number>
    add(email: string): Effect.Effect<void>
  }
>()("example-puck/Subscribers") {
  static readonly layer = Layer.effect(
    Subscribers,
    Effect.gen(function* () {
      const pubsub = yield* PubSub.bounded<number>({ capacity: 16, replay: 1 })
      yield* Effect.addFinalizer(() => PubSub.shutdown(pubsub))

      const emails = new Set<string>()
      const seeded = 1284
      yield* PubSub.publish(pubsub, seeded)

      const add = Effect.fn("Subscribers.add")(function* (email: string) {
        emails.add(email.toLowerCase())
        yield* PubSub.publish(pubsub, seeded + emails.size)
      })

      return Subscribers.of({ count: Stream.fromPubSub(pubsub), add })
    })
  )
}

export class WatchSubscriberCount extends Query.StreamService<WatchSubscriberCount>()("subscribers/WatchCount", {
  success: Schema.Number
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const subscribers = yield* Subscribers
      return () => subscribers.count
    })
  )
}

export class Subscribe extends Command.Service<Subscribe>()("subscribers/Subscribe", {
  args: { email: Schema.String },
  mode: "queue"
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const subscribers = yield* Subscribers
      return ({ email }) => subscribers.add(email).pipe(Effect.delay("400 millis"))
    })
  )
}

export const SubscribersLayer = Layer.mergeAll(WatchSubscriberCount.layer, Subscribe.layer).pipe(
  Layer.provide(Subscribers.layer)
)
