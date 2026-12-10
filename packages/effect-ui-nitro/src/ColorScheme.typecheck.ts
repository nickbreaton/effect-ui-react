// Compile-time checks run by `pnpm build`; this file is not imported by the app.
import { Context, Effect, Layer, Schema } from "effect"
import { expectTypeOf } from "vitest"
import { React, ReactHost } from "effect-ui-react"
import * as NitroHost from "./NitroHost"
import { ColorScheme, ColorSchemeProvider, type ColorSchemeRequirement } from "./ColorScheme"
// Loads the DOM intrinsics (`h.div`, `h.button`, ...) these fixtures render in happy-dom.
import type {} from "effect-ui-react/dom"

// Hosts supply renderer services, never application shared-state owners.
export function checkColorSchemeRequirements() {
  const Reader = React.component({
    name: "RequiredSchemeReader",
    model: Schema.Null,
    message: Schema.Never,
    reads: { scheme: ColorScheme }
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => h.span(h.reads.scheme)
  })
  const render: ReactHost.Render = () => undefined
  const missingProvider = ReactHost.mount(Reader, {}, render)
  expectTypeOf<Layer.Services<typeof missingProvider>>().toEqualTypeOf<ColorSchemeRequirement>()

  const App = React.component({
    name: "ExplicitSchemeRoot",
    model: Schema.Null,
    message: Schema.Never
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => ColorSchemeProvider(h, { view: () => Reader(h, {}) })
  })
  const platformProvided = NitroHost.mount(Reader, {}, render)
  expectTypeOf<Layer.Services<typeof platformProvided>>().toEqualTypeOf<never>()

  class PropsService extends Context.Service<PropsService, { readonly name: string }>()("typecheck/PropsService") {}
  const serviceProps = Effect.map(PropsService, () => ({}))
  const platformWithServices = NitroHost.mount(Reader, serviceProps, render)
  expectTypeOf<Layer.Services<typeof platformWithServices>>().toEqualTypeOf<PropsService>()

  const provided = ReactHost.mount(App, {}, render)
  expectTypeOf<Layer.Services<typeof provided>>().toEqualTypeOf<never>()
}
