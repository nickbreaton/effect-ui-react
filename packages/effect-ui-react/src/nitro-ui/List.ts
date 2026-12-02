import type { View as UiView } from "effect/ui"
import type { ComponentType } from "react"
import {
  createListDataSource,
  List as NitroList,
  ListDataSource,
  type ListDataSourceConfig,
  type ListItem,
  type ListProps as NitroListProps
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

export type ListProps<Types> = Omit<
  NitroListProps<Types>,
  "renderers" | "refreshControl" | "gestureRecognizers"
>

export interface ListOptions<
  Types,
  Msg,
  Renderers extends ListRenderers<Types, Msg> = ListRenderers<Types, Msg>
> {
  readonly props: ListProps<Types>
  readonly renderers: Renderers
}

export type ListElement<Types, Msg, R = never> = React.ReactBuilder<
  ListProps<Types>,
  Msg,
  R,
  "$react"
>

/**
 * Stateless view function for NitroUI's recycling native `List` (root is the hole).
 * Bridges each `renderers[type]` entry into Effect UI's dynamic render runtime so
 * callers can return Effect UI views or child components directly without `h.render`,
 * and returns a fluent `ReactBuilder` for chaining `.key(...)`, `.props(...)`, etc.
 */
export function List<
  Msg,
  Types,
  const Renderers extends ListRenderers<NoInfer<Types>, Msg>
>(
  h: { readonly el: React.ElHelper<Msg>; readonly render: React.RenderHelper<Msg> },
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
  return h
    .el(NitroList as unknown as ComponentType<Record<string, unknown>>)
    .props({
      ...options.props,
      renderers: bridgedRenderers
    }) as unknown as ListElement<Types, Msg, ListRenderersRequirements<Renderers>>
}

export { createListDataSource, ListDataSource, type ListDataSourceConfig, type ListItem }
