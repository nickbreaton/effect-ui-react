import * as Component from "effect/ui/Component"
import type * as View from "effect/ui/View"
import * as Schema from "effect/Schema"
import { useColorScheme } from "nitro-ui-renderer"
import type { ReactNode } from "react"
import { React } from "effect-ui-react"
import type { ChildRequirements, ReactBuilder } from "effect-ui-react/internal/react-element"

export const ColorSchemeSchema = Schema.Literals(["light", "dark"])
export type ColorSchemeName = typeof ColorSchemeSchema.Type

/** Reading this key requires ColorSchemeProvider, installed explicitly or by NitroHost. */
export const ColorScheme = Component.sharedKey({
  name: "ColorScheme",
  schema: ColorSchemeSchema
})

export type ColorSchemeRequirement = Component.Shared<"ColorScheme">

const ColorSchemeOwner = React.component({
  name: "ColorScheme",
  props: Schema.Struct({ scheme: ColorSchemeSchema }),
  model: Schema.Null,
  message: Schema.Never,
  shares: {
    key: ColorScheme,
    value: ({ props }) => props.scheme,
    schema: ColorSchemeSchema
  }
}).make({
  init: () => null,
  update: ($) => $.model
})

interface ColorSchemeBridgeProps {
  readonly scheme?: ColorSchemeName | undefined
  readonly children: (scheme: ColorSchemeName) => ReactNode
}

function ColorSchemeBridge(props: ColorSchemeBridgeProps): ReactNode {
  const systemScheme = useColorScheme()
  return props.children(props.scheme ?? systemScheme)
}
ColorSchemeBridge.displayName = "EffectUI.ColorScheme"

/**
 * Explicitly installs a live color-scheme owner around an Effect UI subtree.
 * Omit scheme to follow NitroUI's system hook, or supply a subtree override.
 * ReactHost leaves installation explicit; NitroHost.mount installs it at the root.
 */
export function ColorSchemeProvider<Msg, const Out extends View.Content<Msg, unknown>>(
  h: React.H<Msg>,
  options: {
    readonly props?: { readonly scheme?: ColorSchemeName | undefined } | undefined
    readonly view: () => Out
  }
): ReactBuilder<ColorSchemeBridgeProps, Msg, Exclude<ChildRequirements<Out>, ColorSchemeRequirement>, "$react"> {
  return h.el(ColorSchemeBridge).props(options.props ?? {}).children((scheme: ColorSchemeName) =>
    ColorSchemeOwner(h, { props: { scheme }, view: options.view })
  ) as unknown as ReactBuilder<ColorSchemeBridgeProps, Msg, Exclude<ChildRequirements<Out>, ColorSchemeRequirement>, "$react">
}
