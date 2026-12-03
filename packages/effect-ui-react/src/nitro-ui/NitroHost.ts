import type { Component, Renderer, View } from "effect/ui"
import { Context, Effect, Layer, Schema, Scope } from "effect"
import {
  registerApp as registerNitroApp,
  useColorScheme as useNitroColorScheme
} from "nitro-ui-renderer"
import { createElement, useSyncExternalStore } from "react"
import * as React from "../React"
import * as ReactHost from "../ReactHost"
import {
  ColorSchemeProvider,
  ColorSchemeSchema,
  type ColorSchemeRequirement
} from "./ColorScheme"

/**
 * All shared-state and host requirements automatically discharged by
 * `NitroHost.registerApp`.
 */
export type NitroProvided = React.Host | ColorSchemeRequirement

/**
 * Passes when a root shows React elements (or is host-neutral), and otherwise
 * names the host its vocabulary needs.
 */
export type NitroRoot<V> = [Renderer.HostOf<V>] extends [React.Host]
  ? unknown
  : {
      readonly "NitroHost.registerApp shows React elements. This root's vocabulary needs": Renderer.HostOf<V>
    }

export type Options = ReactHost.Options

export type Instance = ReactHost.Instance

export type RegisterAppOptions<Props, RIn> = ({} extends Props
  ? { readonly props?: Props | undefined }
  : { readonly props: Props }) &
  ([RIn] extends [never]
    ? { readonly layer?: Layer.Layer<never, never, never> | undefined }
    : { readonly layer: Layer.Layer<RIn, never, never> })

/**
 * Creates a `ReactHost` instance for NitroUI apps.
 */
export function make(options?: Options): Instance {
  return ReactHost.make(options)
}

/**
 * Registers an Effect UI root component with NitroUI (`registerApp`), building
 * the provided `layer` once in an app-lifetime `Scope` and wrapping the app in
 * a live `ColorSchemeProvider` fed by NitroUI's `useColorScheme()`.
 *
 * Because `ReactHost` relays `shares` owners generically across React bridge
 * boundaries, `ColorScheme` (and any user-defined `shares` providers) flow
 * transparently into `Stack.Screen`, `List` row renderers, and `h.component`
 * subtrees.
 */
export function registerApp<
  Name extends string,
  Props,
  Model,
  Msg,
  Events,
  R,
  V extends View.Elements
>(
  component: Component.Members<Name, Props, Model, Msg, Events, R, V, any> & NitroRoot<V>,
  ...rest: {} extends Props
    ? [Exclude<R, NitroProvided>] extends [never]
      ? [options?: RegisterAppOptions<Props, never>]
      : [options: RegisterAppOptions<Props, Exclude<R, NitroProvided>>]
    : [options: RegisterAppOptions<Props, Exclude<R, NitroProvided>>]
): void {
  const options = rest[0] as
    | {
        readonly props?: Props | undefined
        readonly layer?: Layer.Layer<any, never, never> | undefined
      }
    | undefined
  const renderer = make()
  const scope = Effect.runSync(Scope.make())
  const appProps = options?.props ?? {}

  const NitroAppShell = React.component({
    name: "NitroHost",
    props: Schema.Struct({
      scheme: ColorSchemeSchema,
      componentProps: Schema.Any
    }),
    model: Schema.Null,
    message: Schema.Never
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      ColorSchemeProvider(h, {
        props: { scheme: h.props.scheme },
        view: () => (component as any)(h, { props: h.props.componentProps })
      })
  })

  const BridgedShell = React.toComponent(NitroAppShell)

  let ready = false
  const listeners = new Set<() => void>()
  const subscribeReady = (listener: () => void) => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }
  const getReady = () => ready

  Effect.runFork(
    Effect.gen(function* () {
      const hostContext = yield* Layer.build(renderer.layer)
      const appContext =
        options?.layer !== undefined ? yield* Layer.build(options.layer) : Context.empty()
      const fullContext = Context.merge(appContext, hostContext)
      renderer.setContext(fullContext)
      ready = true
      for (const listener of listeners) listener()
    }).pipe(Scope.provide(scope))
  )

  function NitroRegisteredApp() {
    const isReady = useSyncExternalStore(subscribeReady, getReady, getReady)
    const scheme = useNitroColorScheme()
    if (!isReady) return null
    return createElement(
      renderer.Root,
      null,
      createElement(BridgedShell, { scheme, componentProps: appProps })
    )
  }

  registerNitroApp(NitroRegisteredApp)
}
