> [!WARNING]
> This package should only be a source for inspiration at the moment, both upstream projects are too unstable to support.

# effect-ui-nitro

Effect UI component adapters that bridge `effect-ui-react` with [NitroUI](https://nitro-ui.com/).

## Components

Most NitroUI components are available as Effect UI React components.

```ts
import type { React } from "effect-ui-react"
import { Text, View } from "effect-ui-nitro"

export const ProductCard = <Msg>(
  h: React.H<Msg>,
  product: { readonly name: string; readonly price: number }
) =>
  View(h, {
    props: {
      layout: { flexDirection: "column", padding: 16, gap: 4 },
      style: { background: 0xf2f2f7ff }
    }
  }).children(
    Text(h, { props: { fontSize: 17, fontWeight: "semibold" } })
      .children(product.name),
    Text(h, { props: { fontSize: 15, color: 0x666666ff } })
      .children(`$${product.price.toFixed(2)}`)
  )

// In any component's view:
ProductCard(h, { name: "Notebook", price: 4.5 })
```

## Gestures

Whereas in NitroUI a new [gesture recognizer](https://nitro-ui.com/docs/gestures) must be created, here a `Gesture` can be defined to send a message directly.

```ts
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { React } from "effect-ui-react"
import { Gesture, Text, View } from "effect-ui-nitro"

const Msg = UiSchema.TaggedEnum({
  Selected: {},
  Favorited: {}
})

export const Card = React.component({
  name: "Card",
  model: Schema.Struct({ selected: Schema.Boolean, favorite: Schema.Boolean }),
  message: Msg
}).make({
  init: () => ({ selected: false, favorite: false }),
  update: {
    Selected: ($) => $.evolve({ selected: (selected) => !selected }),
    Favorited: ($) => $.evolve({ favorite: (favorite) => !favorite })
  },
  view: (h, model) =>
    View(h, {
      props: {
        layout: { padding: 16 },
        style: { background: model.selected ? 0xd1e4ffff : 0xf2f2f7ff },
        gestureRecognizers: [
          Gesture.tap(Msg.Selected()),
          Gesture.tap({ numberOfTapsRequired: 2 }, Msg.Favorited())
        ]
      }
    }).children(
      Text(h, { props: { fontSize: 17 } })
        .children(model.favorite ? "★ Favorite" : "Tap or double-tap")
    )
})
```
