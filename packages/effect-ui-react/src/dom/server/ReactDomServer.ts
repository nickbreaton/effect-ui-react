import type * as Component from "effect/ui/Component"
import type * as View from "effect/ui/View"
import * as Effect from "effect/Effect"
import { renderToString as renderReactToString } from "react-dom/server"
import type * as React from "../../React.js"
import * as ReactHost from "../../ReactHost.js"

export type MountOptions<V extends View.Elements, RF = never, Events = unknown> = ReactHost.MountOptions<V, RF, Events>

/**
 * Mounts `component` with `props`, renders its first commit to an HTML string
 * and unmounts it again. Hydrate the result on the client with
 * `ReactDomHost.hydrate` and the same props.
 */
export function renderToString<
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
  options?: MountOptions<V, RF, Events>
): Effect.Effect<string, never, Exclude<R | RF | RP, React.Host>> {
  return Effect.scoped(
    Effect.gen(function* () {
      let html = ""
      yield* ReactHost.mountEffect(
        component,
        props,
        (element) => {
          html = renderReactToString(element)
        },
        options
      )
      return html
    })
  ) as Effect.Effect<string, never, Exclude<R | RF | RP, React.Host>>
}
