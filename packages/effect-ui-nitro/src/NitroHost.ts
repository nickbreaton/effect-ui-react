import type * as Component from "effect/ui/Component"
import type * as View from "effect/ui/View"
import type * as Layer from "effect/Layer"
import * as Schema from "effect/Schema"
import { React, ReactHost } from "effect-ui-react"
import { ColorSchemeProvider, type ColorSchemeRequirement } from "./ColorScheme"

export const makeHost = ReactHost.makeHost
export type Instance = ReactHost.Instance
export type Options = ReactHost.Options

/** Platform requirements installed by NitroHost.mount, in addition to the React host. */
export type Provided = React.Host | ColorSchemeRequirement

/**
 * Mounts with NitroUI's platform providers. ReactHost owns all layer building,
 * context attachment and lifetime management; this adapter only wraps the tree.
 * Use ReactHost directly to install platform providers explicitly instead.
 */
export function mount<
  Name extends string,
  Props,
  Model,
  Msg,
  Events,
  R,
  V extends View.Elements,
  RF = never,
  RP = never
>(
  component: Component.Members<Name, Props, Model, Msg, Events, R, V, any> & ReactHost.ReactRoot<V>,
  props: Component.PropsInput<Props, never, RP>,
  renderer: ReactHost.Instance,
  options?: ReactHost.MountOptions<V, RF, Events>
): Layer.Layer<never, never, Exclude<R | RF | RP, Provided>> {
  const PlatformRoot = React.component({
    name: "NitroHost",
    props: component.props,
    model: Schema.Null,
    message: Schema.Never
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => ColorSchemeProvider(h, {
      view: () => (component as any)(h, {
        props: h.props,
        fallback: options?.fallback,
        onEmit: (event: Events) => {
          options?.onEmit?.(event)
          return undefined
        }
      })
    })
  })

  // The wrapper consumes only platform requirements. Application and props
  // requirements still belong to the caller, including those of its fallback.
  return ReactHost.mount(PlatformRoot, props as any, renderer, {
    key: options?.key,
    query: options?.query,
    head: options?.head
  }) as Layer.Layer<never, never, Exclude<R | RF | RP, Provided>>
}
