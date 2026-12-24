import * as Component from "effect/ui/Component"
import type * as View from "effect/ui/View"
import * as Context from "effect/Context"
import type * as Effect from "effect/Effect"
import type * as Option from "effect/Option"
import type { IntrinsicElements } from "./Intrinsics"
import {
  eventHandler,
  type ComponentHelper,
  type ElHelper,
  type EventHelper,
  type IntrinsicBuilder,
  type RenderHelper
} from "./internal/react-element"
import { wrapHelper } from "./internal/wrap-helper"
import { boundaryView, placementsRead, placementsReadKey } from "./internal/child-placement"

export interface HostService {
  /** Completes once any pending React commit has finished. */
  readonly afterCommit: Effect.Effect<void>
  /** Unwraps a virtual `HostNode` into its mounted React ref target (DOM node, imperative handle, etc.). */
  readonly resolve: <Node>(node: Node) => Option.Option<Node>
  /**
   * Awaits any pending or initial React commit for `node`'s owning boundary,
   * then unwraps `node` into its mounted React ref target.
   */
  readonly resolveRef: <Node>(node: Node) => Effect.Effect<Option.Option<Node>>
}

/**
 * The renderer-agnostic React host marker service. Registered in `effect/ui/Command`
 * `FrameworkServices` so commands using it add no requirements to components.
 */
export class Host extends Context.Service<Host, HostService>()(
  "effect-ui-react/React/Host"
) {}

declare module "effect/ui/Command" {
  interface FrameworkServices {
    readonly ReactHost: Host
  }
}

type ReservedHelperKeys =
  | "props"
  | "el"
  | "text"
  | "isRunning"
  | "id"
  | "lazy"
  | "queries"
  | "reads"
  | "slots"
  | "keepAlive"
  | "event"
  | "render"
  | "component"

export type IntrinsicElement<
  K extends keyof IntrinsicElements & string,
  Msg
> = IntrinsicBuilder<K, IntrinsicElements[K], Msg>

export type IntrinsicTags<Msg> = {
  readonly [K in Exclude<keyof IntrinsicElements & string, ReservedHelperKeys>]: IntrinsicElement<
    K,
    Msg
  >
}

export type Tags<Msg> = IntrinsicTags<Msg> & {
  readonly el: ElHelper<Msg>
  readonly event: EventHelper<Msg>
  readonly render: RenderHelper<Msg>
  readonly component: ComponentHelper<Host, H<never>>
}

export interface Elements extends View.Elements {
  readonly Tags: Tags<this["Msg"]>
  readonly Host: Host
}

/**
 * The view helper type for reusable pure React view functions.
 */
export type H<Msg> = Omit<View.Helper<Msg, unknown>, "el"> & Tags<Msg>

export const name = "react" as const

/** What `vocabulary` declares by itself: no names on `h`. */
export interface VocabularyElements extends View.Elements {
  readonly Tags: {}
  readonly Host: Host
}

/**
 * The vocabulary Effect UI knows React components by.
 *
 * **Gotchas**
 *
 * It adds nothing to `h`. The names on `h` (`h.div`, `h.event`, `h.render`,
 * `h.component` and an `h.el` that takes React components) come from
 * `component`, so define components with that and not
 * `Component.withElements(React.vocabulary)`.
 */
export const vocabulary: View.Vocabulary<VocabularyElements> = { name, tags: {} }

const defineBase = Component.withElements<Elements>({ name, tags: {} })

/**
 * Defines a component using the renderer-agnostic React vocabulary
 * (`h.el`, intrinsic JSX tag shorthands like `h.div`, `h.event`, `h.render`,
 * `h.component`), wrapping `h` with the `Proxy` that adds them, each view in a
 * `$boundary` host node for per-component React subscriptions. React-created
 * placements remain children of their originating Effect UI tree, preserving
 * shared owners, collected reports and locally provided services.
 */
export const component: Component.Define<Elements> = ((
  options: Parameters<Component.Define<Elements>>[0] | Component.Any,
  extra?: object
) => {
  const isLogic = Component.isComponent(options) && "~logic" in options
  const definition = isLogic ? options.definition : options as Parameters<Component.Define<Elements>>[0]
  const name = definition.name
  // Every component reads the placements React descendants registered for it,
  // so it can declare them as its own children without a wrapper component.
  const withPlacements = {
    ...definition,
    reads: { ...definition.reads, [placementsReadKey]: placementsRead(name) }
  }
  // Logic carries non-enumerable markers. Inherit them without changing the
  // original component, which other hosts can still finish independently.
  const input = isLogic
    ? Object.create(options, { definition: { value: withPlacements } })
    : withPlacements
  const def = (defineBase as unknown as (options: unknown, extra?: object) => {
    make: (rest: Record<string, unknown>) => unknown
  })(input, extra)
  const makeBase = def.make as (rest: Record<string, unknown>) => unknown
  ;(def as { make: unknown }).make = (rest: Record<string, unknown>) => {
    if (typeof rest.view !== "function") {
      const made = makeBase(rest)
      return made
    }
    const userView = rest.view as (h: unknown, model: unknown) => View.Input<unknown, unknown>
    return makeBase({
      ...rest,
      view: (h: unknown, model: unknown) => {
        let lazyCandidates: Set<View.Element<any, any>> | undefined
        const wrapped = wrapHelper(h as object, (node) => {
          ;(lazyCandidates ??= new Set()).add(node)
        })
        return boundaryView(name, h as View.Helper<any, any>, userView(wrapped, model), lazyCandidates)
      }
    })
  }
  return def
}) as unknown as Component.Define<Elements>

/**
 * Turns a message, or a function of the callback's arguments, into an event
 * prop inside a headless component's `parts`, as `h.event` does in `view`.
 *
 * **Details**
 *
 * `p` is the helper `parts` receives. It's only read for its message type, so
 * a message the component doesn't declare is a type error.
 *
 * **Example** (A part that sends a message)
 *
 * ```ts
 * parts: (p, open) => ({
 *   open,
 *   trigger: p.part("button", (b) =>
 *     b.props({ type: "button", onClick: React.event(p, Message.Toggled()) })
 *   )
 * })
 * ```
 */
export const event: {
  <Msg>(
    p: Component.PartsHelper<Msg, any, Elements>,
    msg: NoInfer<Msg>,
    options?: View.EventOptions | undefined
  ): () => void
  <Msg, Args extends ReadonlyArray<any>, const Out extends NoInfer<Msg> | undefined>(
    p: Component.PartsHelper<Msg, any, Elements>,
    handler: (...args: Args) => Out,
    options?: View.EventOptions | undefined
  ): (...args: Args) => void
} = (_p: unknown, handler: unknown, options?: View.EventOptions | undefined) => eventHandler(handler, options)
