import type { View as UiView } from "effect/ui"
import { createElement, type ComponentType } from "react"
import {
  createListDataSource,
  List as NitroList,
  ListDataSource,
  type ColorValue,
  type ListDataSourceConfig,
  type ListItem,
  type ListProps as NitroListProps,
  type RefreshControl as NitroRefreshControl
} from "nitro-ui-renderer"
import type * as React from "../React"
import { isRenderMarker } from "../internal/react-component-bridge"
import type { ChildRequirements } from "../internal/react-element"

export type ListRendererInfo<Types, Type extends keyof Types & string> = {
  readonly item: ListItem<Types, Type>
  readonly index: number
}

export type ListRendererEntry<Types, Type extends keyof Types & string, Msg> =
  | ((info: ListRendererInfo<Types, Type>) => UiView.Input<Msg, unknown>)
  | UiView.Node<Msg, unknown>
  | UiView.ElementBuilder<Msg, unknown, any, any>

export type ListRenderers<Types, Msg> = {
  readonly [Type in keyof Types & string]: ListRendererEntry<Types, Type, Msg>
}

type ListRendererRequirements<T> = T extends (...args: ReadonlyArray<any>) => infer Out
  ? ChildRequirements<Out>
  : ChildRequirements<T>

type ListRenderersRequirements<Renderers> = {
  [K in keyof Renderers]: ListRendererRequirements<Renderers[K]>
}[keyof Renderers]

type RejectExcessRenderers<Renderers, Types> = [
  Exclude<keyof Renderers, keyof Types & string>
] extends [never]
  ? unknown
  : { readonly [K in Exclude<keyof Renderers, keyof Types & string>]: never }

export interface ListRefreshControl<Msg> {
  /** Keep the indicator visible until the refresh operation finishes. */
  readonly refreshing: boolean
  /** Message or callback dispatched when the user pulls far enough from the top and releases. */
  readonly onRefresh: Msg | (() => Msg | undefined)
  /** Vertical offset of the indicator from its default position, in points. */
  readonly progressViewOffset?: number | undefined
  readonly tintColor?: ColorValue | undefined
}

type BaseListProps<Types> = Omit<
  NitroListProps<Types>,
  "renderers" | "refreshControl" | "gestureRecognizers"
>

export type ListProps<Types, Msg = never> = BaseListProps<Types> & {
  readonly refreshControl?: ListRefreshControl<Msg> | undefined
}

export interface ListOptions<
  Types,
  Msg,
  Renderers extends ListRenderers<Types, Msg> = ListRenderers<Types, Msg>
> {
  readonly props: ListProps<Types, Msg>
  readonly renderers: Renderers
}

export type ListElement<Types, Msg, R = never> = React.ReactBuilder<
  BaseListProps<Types>,
  Msg,
  R,
  "$react"
>

interface NitroListBridgeProps<Types> extends Omit<NitroListProps<Types>, "refreshControl"> {
  readonly refreshControl?: Omit<NitroRefreshControl, "onRefresh"> | undefined
  readonly onRefresh?: (() => void) | undefined
}

function NitroListBridge<Types>(props: NitroListBridgeProps<Types>) {
  const { refreshControl, onRefresh, ...rest } = props
  return createElement(NitroList as ComponentType<NitroListProps<Types>>, {
    ...(rest as Omit<NitroListProps<Types>, "refreshControl">),
    ...(refreshControl !== undefined && onRefresh !== undefined
      ? { refreshControl: { ...refreshControl, onRefresh } }
      : {})
  })
}

/**
 * Stateless view function for NitroUI's recycling native `List` (root is the hole).
 * Bridges each `renderers[type]` entry into Effect UI's dynamic render runtime and
 * `props.refreshControl.onRefresh` into Effect UI's event dispatch, returning a
 * fluent `ReactBuilder` for chaining `.key(...)`, `.props(...)`, etc.
 */
export function List<
  Msg,
  Types,
  const Renderers extends ListRenderers<NoInfer<Types>, Msg>
>(
  h: {
    readonly el: React.ElHelper<Msg>
    readonly event: React.EventHelper<Msg>
    readonly render: React.RenderHelper<Msg>
  },
  options: ListOptions<Types, Msg, Renderers & RejectExcessRenderers<NoInfer<Renderers>, Types>>
): ListElement<Types, Msg, ListRenderersRequirements<Renderers>> {
  const bridgedRenderers: Record<string, unknown> = {}
  for (const [type, entry] of Object.entries(options.renderers)) {
    if (isRenderMarker(entry)) {
      bridgedRenderers[type] = entry
    } else if (typeof entry === "function") {
      bridgedRenderers[type] = h.render(
        entry as (...args: ReadonlyArray<unknown>) => UiView.Input<Msg, unknown>
      )
    } else {
      bridgedRenderers[type] = h.render(() => entry as UiView.Input<Msg, unknown>)
    }
  }

  const { refreshControl, ...restProps } = options.props
  const forwardedProps: Record<string, unknown> = {
    ...restProps,
    renderers: bridgedRenderers
  }

  if (refreshControl !== undefined) {
    const { onRefresh, ...refreshControlRest } = refreshControl
    forwardedProps.refreshControl = refreshControlRest
    forwardedProps.onRefresh = h.event(onRefresh as any)
  }

  return h
    .el(NitroListBridge as unknown as ComponentType<Record<string, unknown>>)
    .props(forwardedProps) as unknown as ListElement<
    Types,
    Msg,
    ListRenderersRequirements<Renderers>
  >
}

export { createListDataSource, ListDataSource, type ListDataSourceConfig, type ListItem }
