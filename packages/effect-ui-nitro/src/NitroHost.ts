import type * as Component from "effect/ui/Component"
import type * as Renderer from "effect/ui/Renderer"
import type * as View from "effect/ui/View"
import type * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Schema from "effect/Schema"
import type * as Scope from "effect/Scope"
import { React, ReactHost } from "effect-ui-react"
import { registerApp } from "nitro-ui-renderer"
import { ColorSchemeProvider, type ColorSchemeRequirement } from "./ColorScheme"

/** Platform requirements installed by NitroHost.mount, in addition to the React host. */
export type Provided = React.Host | ColorSchemeRequirement

function makePlatformRoot<
  Name extends string,
  Props,
  Model,
  Msg,
  Events,
  R,
  V extends View.Elements,
  RF = never
>(
  component: Component.Members<Name, Props, Model, Msg, Events, R, V, any> & ReactHost.ReactRoot<V>,
  options?: Pick<ReactHost.MountOptions<V, RF, Events>, "fallback" | "onEmit">
) {
  return React.component({
    name: "EffectUI.NitroHost",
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
}

/**
 * Mounts and registers the app with `nitro-ui-renderer` for the life of the
 * current `Scope`, installing NitroUI's platform providers. Use ReactHost
 * directly to manage registration or platform providers explicitly.
 */
export function mountEffect<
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
  options?: ReactHost.MountOptions<V, RF, Events>
): Effect.Effect<
  Renderer.Root<null, never, Props>,
  never,
  Exclude<R | RF | RP, Provided> | Scope.Scope
> {
  const PlatformRoot = makePlatformRoot(component, options)
  // The wrapper consumes only platform requirements. Application and props
  // requirements still belong to the caller, including those of its fallback.
  return ReactHost.mountEffect(
    PlatformRoot,
    props as any,
    (element) => {
      registerApp(() => element)
    },
    {
      key: options?.key,
      query: options?.query,
      head: options?.head
    }
  ) as Effect.Effect<Renderer.Root<null, never, Props>, never, Exclude<R | RF | RP, Provided> | Scope.Scope>
}

/**
 * Mounts and registers the app with `nitro-ui-renderer` and NitroUI's platform
 * providers. ReactHost owns all layer building, context attachment and lifetime
 * management; this adapter only wraps the tree and registers the root.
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
  options?: ReactHost.MountOptions<V, RF, Events>
): Layer.Layer<never, never, Exclude<R | RF | RP, Provided>> {
  return Layer.effectDiscard(mountEffect(component, props, options))
}
