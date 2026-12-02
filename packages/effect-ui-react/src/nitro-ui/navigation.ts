import type { Component, View } from "effect/ui"
import {
  createStackNavigator as createNitroStackNavigator,
  NavigationContainer as NitroNavigationContainer,
  type ScreenPresentation,
  type StackNavigationOptions as NitroStackNavigationOptions,
  type StackNavigationProp
} from "nitro-ui-navigation"
import type { ComponentProps, ComponentType, ReactNode } from "react"
import type * as React from "../React"
import {
  isEffectComponent,
  type BridgedComponent,
  type ComponentPropMarker
} from "../internal/react-component-bridge"

export type ParamListBase = Record<string, object | undefined>
export type InitialState = ComponentProps<typeof NitroNavigationContainer>["initialState"]

export interface NavigationContainerProps {
  readonly initialState?: InitialState | undefined
}

export interface NavigationContainerOptions {
  readonly props?: NavigationContainerProps | undefined
}

export type NavigationContainerElement<Msg, R = never> = React.ReactBuilder<
  { readonly children?: ReactNode },
  Msg,
  R,
  "$react"
>

/**
 * Stateless view function for `nitro-ui-navigation`'s `NavigationContainer`
 * (root is the hole). Exposes data-only container props and returns a fluent
 * `ReactBuilder` for `.children(...)`.
 */
export function NavigationContainer<Msg>(
  h: { readonly el: React.ElHelper<Msg> },
  options?: NavigationContainerOptions
): NavigationContainerElement<Msg> {
  const builder = h.el(
    NitroNavigationContainer as unknown as ComponentType<Record<string, unknown>>
  )
  if (options?.props !== undefined && Object.keys(options.props).length > 0) {
    return builder.props(
      options.props as Record<string, unknown>
    ) as unknown as NavigationContainerElement<Msg>
  }
  return builder as unknown as NavigationContainerElement<Msg>
}

export type StackScreenOptions = Omit<
  NitroStackNavigationOptions,
  "onAndroidBackPress" | "androidBackTransition"
>

export interface StackNavigatorProps<ParamList extends ParamListBase> {
  readonly initialRouteName?: (keyof ParamList & string) | undefined
  readonly screenOptions?: StackScreenOptions | undefined
}

export interface StackNavigatorOptions<ParamList extends ParamListBase> {
  readonly props?: StackNavigatorProps<ParamList> | undefined
}

export type StackNavigatorElement<Msg, R = never> = React.ReactBuilder<
  { readonly children?: ReactNode },
  Msg,
  R,
  "$react"
>

export type EffectScreenComponent<R = any> = Component.Members<
  any,
  any,
  any,
  any,
  any,
  R,
  View.Elements & { readonly Host: React.Host },
  any
>

export type StackScreenComponent<R = never> =
  | EffectScreenComponent<R>
  | ComponentPropMarker<any, R>
  | BridgedComponent<any, R>
  | ComponentType<any>

type ScreenComponentRequirements<C> =
  C extends Component.Members<any, any, any, any, any, infer R, any, any>
    ? R
    : C extends ComponentPropMarker<any, infer R>
      ? R
      : C extends BridgedComponent<any, infer R>
        ? R
        : never

export interface StackScreenProps<
  ParamList extends ParamListBase,
  RouteName extends keyof ParamList & string,
  Comp extends StackScreenComponent<any> = StackScreenComponent<any>
> {
  readonly name: RouteName
  readonly component: Comp
  readonly navigationKey?: string | undefined
  readonly initialParams?: Partial<ParamList[RouteName]> | undefined
  readonly options?: StackScreenOptions | undefined
}

export interface StackScreenOptionsArg<
  ParamList extends ParamListBase,
  RouteName extends keyof ParamList & string,
  Comp extends StackScreenComponent<any> = StackScreenComponent<any>
> {
  readonly props: StackScreenProps<ParamList, RouteName, Comp>
}

export type StackScreenElement<Msg, R = never> = React.ReactBuilder<{}, Msg, R, "$react">

export interface StackNavigator<ParamList extends ParamListBase> {
  readonly Navigator: <Msg>(
    h: { readonly el: React.ElHelper<Msg> },
    options?: StackNavigatorOptions<ParamList>
  ) => StackNavigatorElement<Msg>
  readonly Screen: <
    Msg,
    RouteName extends keyof ParamList & string,
    const Comp extends StackScreenComponent<any>
  >(
    h: {
      readonly el: React.ElHelper<Msg>
      readonly component: React.ComponentHelper<React.Host, React.H<never>>
    },
    options: StackScreenOptionsArg<ParamList, RouteName, Comp>
  ) => StackScreenElement<Msg, ScreenComponentRequirements<Comp>>
}

/**
 * Creates Effect UI stateless view functions (`Navigator` and `Screen`) backed
 * by `nitro-ui-navigation`'s `createStackNavigator`. `Screen` automatically
 * bridges `React.component` screens via `h.component(...)` and bubbles their
 * Effect service requirements.
 */
export function createStackNavigator<
  ParamList extends ParamListBase
>(): StackNavigator<ParamList> {
  const NitroStack = createNitroStackNavigator<ParamList>()

  return {
    Navigator<Msg>(
      h: { readonly el: React.ElHelper<Msg> },
      options?: StackNavigatorOptions<ParamList>
    ): StackNavigatorElement<Msg> {
      const builder = h.el(
        NitroStack.Navigator as unknown as ComponentType<Record<string, unknown>>
      )
      if (options?.props !== undefined && Object.keys(options.props).length > 0) {
        return builder.props(
          options.props as Record<string, unknown>
        ) as unknown as StackNavigatorElement<Msg>
      }
      return builder as unknown as StackNavigatorElement<Msg>
    },

    Screen<
      Msg,
      RouteName extends keyof ParamList & string,
      const Comp extends StackScreenComponent<any>
    >(
      h: {
        readonly el: React.ElHelper<Msg>
        readonly component: React.ComponentHelper<React.Host, React.H<never>>
      },
      options: StackScreenOptionsArg<ParamList, RouteName, Comp>
    ): StackScreenElement<Msg, ScreenComponentRequirements<Comp>> {
      const { component, ...rest } = options.props
      const bridgedComponent = isEffectComponent(component)
        ? h.component(component as any)
        : component
      return h
        .el(NitroStack.Screen as unknown as ComponentType<Record<string, unknown>>)
        .props({
          ...rest,
          component: bridgedComponent
        }) as unknown as StackScreenElement<Msg, ScreenComponentRequirements<Comp>>
    }
  }
}

export type { ScreenPresentation, StackNavigationProp }
