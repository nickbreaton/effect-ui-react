import { Subscription } from "effect/ui"
import { Context, Effect, Layer, Queue, Stream } from "effect"
import { Appearance, type ColorSchemeName } from "nitro-ui-renderer"

export type { ColorSchemeName }

function readColorSchemeSafe(): ColorSchemeName {
  try {
    return Appearance.getColorScheme()
  } catch {
    return "light"
  }
}

export class ColorScheme extends Context.Service<
  ColorScheme,
  {
    readonly changes: Stream.Stream<ColorSchemeName>
  }
>()("example-nitro-ui/ColorScheme") {
  static readonly layer = Layer.succeed(ColorScheme, {
    changes: Stream.callback<ColorSchemeName>((queue) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          Queue.offerUnsafe(queue, readColorSchemeSafe())
          return Appearance.addOnColorSchemeChangedListener((scheme) => {
            Queue.offerUnsafe(queue, scheme)
          })
        }),
        (sub) => Effect.sync(() => sub.remove())
      )
    )
  })

  static subscription<Msg>(onScheme: (scheme: ColorSchemeName) => Msg) {
    return Subscription.make(
      "ColorScheme",
      Stream.unwrap(
        Effect.gen(function* () {
          const service = yield* ColorScheme
          return service.changes
        })
      ).pipe(Stream.map(onScheme))
    )
  }
}
