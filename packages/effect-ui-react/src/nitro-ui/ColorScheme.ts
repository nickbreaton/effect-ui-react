import { Component } from "effect/ui"
import { Schema } from "effect"
import { Appearance } from "nitro-ui-renderer"
import * as React from "../React"

export const ColorSchemeSchema = Schema.Literals(["light", "dark"])

export type ColorSchemeName = typeof ColorSchemeSchema.Type

/**
 * Shared key for reading the active NitroUI color scheme (`"light" | "dark"`)
 * in any component's `reads` record:
 *
 * ```ts
 * reads: { scheme: ColorScheme }
 * ```
 *
 * Provided automatically by `NitroHost.registerApp` and overridable for any
 * subtree with `ColorSchemeProvider`.
 */
export const ColorScheme = Component.sharedKey({
  name: "ColorScheme",
  schema: ColorSchemeSchema
})

export type ColorSchemeRequirement = Component.Shared<"ColorScheme">

function readColorSchemeSafe(): ColorSchemeName {
  try {
    return Appearance.getColorScheme()
  } catch {
    return "light"
  }
}

/**
 * Headless `shares` owner that provides or overrides `ColorScheme` for its
 * subtree (including across bridged React boundaries such as `Stack.Screen`
 * and `List` renderers).
 */
export const ColorSchemeProvider = React.component({
  name: "ColorScheme",
  props: Schema.Struct({
    scheme: Schema.optional(ColorSchemeSchema)
  }),
  model: Schema.Null,
  message: Schema.Never,
  shares: {
    key: ColorScheme,
    value: ({ props, reads }) => props.scheme ?? reads.parent ?? readColorSchemeSafe(),
    schema: ColorSchemeSchema
  },
  reads: { parent: { owner: "self", optional: true } }
}).make({
  init: () => null,
  update: ($) => $.model
})
