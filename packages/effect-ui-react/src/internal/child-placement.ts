import * as Component from "effect/ui/Component"
import * as UiSchema from "effect/ui/UiSchema"
import * as View from "effect/ui/View"
import * as Predicate from "effect/Predicate"
import * as Schema from "effect/Schema"
import {
  hasRenderHandler,
  makeListeners,
  type BoundaryStore,
  type BridgeTarget,
  type EffectComponentAny,
  type HostBridge,
  type SubtreeHandle
} from "./react-component-bridge"

export interface PlacementHandle extends SubtreeHandle {
  /** Connects the output the host renders for this placement, or disconnects it. */
  readonly attach: (store: BoundaryStore | undefined) => void
}

/** An Effect component and the props that show a `BridgeTarget`. */
export interface PlacedComponent {
  readonly component: EffectComponentAny
  readonly props: unknown
}

/** Effect content one mounted React element shows. A new object replaces it when its props change. */
export interface Placement extends PlacedComponent {
  readonly id: string
  readonly handle: PlacementHandle
}

const PlacementSchema = Schema.declare((input): input is Placement =>
  Predicate.hasProperty(input, "id") && Predicate.isString(input.id) &&
  Predicate.hasProperty(input, "component") && Component.isComponent(input.component) &&
  Predicate.hasProperty(input, "handle")
)

const PlacementsMessage = UiSchema.TaggedEnum({
  Placed: { placement: PlacementSchema },
  Removed: { id: Schema.String }
})

/** The tag of the host node through which the React host reports to `Placements`. */
export const OUTLET_TAG = "$placements"
export const PLACED_EVENT = "$placed"
export const REMOVED_EVENT = "$removed"

const placementView = (h: View.Helper<any, unknown>, placement: Placement) =>
  new View.ContainerBuilder<any, any, Record<string, unknown>>("$placement")
    .key(placement.id)
    .prop("$placementHandle", placement.handle)
    .children((placement.component as any)(h, { key: placement.id, props: placement.props }))

/**
 * The Effect children React mounts through one part of a component's view: the
 * host sends a message when React mounts, updates or unmounts one. Being an
 * ordinary child of that component, it keeps its environment, shared owners
 * and collected reports in scope for the children it places.
 *
 * Its Model changes with React, so placing a child or passing it new props
 * never renders the component again. That would hand React libraries fresh
 * inline props, which would update the placement again, forever.
 */
const Placements = Component.define({
  name: "React.Placements",
  model: Schema.Array(PlacementSchema),
  message: PlacementsMessage,
  // React mounts everything again, and live objects can't be saved.
  restore: false
}).make({
  init: () => [],
  update: {
    Placed: ($, { placement }) => {
      const known = $.model.some((placed) => placed.id === placement.id)
      return known
        ? $.model.map((placed) => placed.id === placement.id ? placement : placed)
        : [...$.model, placement]
    },
    Removed: ($, { id }) => $.model.filter((placed) => placed.id !== id)
  },
  view: (h, placements) =>
    new View.ContainerBuilder<any>(OUTLET_TAG)
      .on(PLACED_EVENT, (placement: Placement) => PlacementsMessage.Placed({ placement }))
      .on(REMOVED_EVENT, (id: string) => PlacementsMessage.Removed({ id }))
      .children(placements.map((placement) => h.lazy(placementView, placement)))
})

/** Whether a node is the outlet a view declares for its React-created children. */
export const isPlacementOutlet = (node: View.Node<any, any>): boolean =>
  node._tag === "Child" && node.component === (Placements as unknown)

let nextPlacementId = 0

/**
 * The bridge React wrappers use to mount Effect content through the outlet of
 * the view that declared them. `send` dispatches to that outlet's host node.
 */
export function makePlacementBridge(options: {
  readonly send: (event: typeof PLACED_EVENT | typeof REMOVED_EVENT, payload: unknown) => void
  readonly track: (target: BridgeTarget, initialProps: unknown, onChange: () => void) => TrackedTarget
  readonly renderServer: HostBridge["renderServer"]
}): HostBridge {
  return {
    mount: (target, initialProps): SubtreeHandle => {
      const id = String(nextPlacementId++)
      const listeners = makeListeners()
      let store: BoundaryStore | undefined
      let unsubscribe: (() => void) | undefined
      let closed = false
      const handle: PlacementHandle = {
        attach: (next) => {
          unsubscribe?.()
          store = next
          unsubscribe = store?.subscribe(listeners.notify)
        },
        boundary: {
          subscribe: listeners.subscribe,
          getSnapshot: () => store?.getSnapshot() ?? null
        },
        setProps: (next) => {
          if (!closed) tracked.setProps(next)
        },
        close: () => {
          if (closed) return
          closed = true
          tracked.close()
          handle.attach(undefined)
          options.send(REMOVED_EVENT, id)
        }
      }
      const place = () => options.send(PLACED_EVENT, { id, handle, ...tracked.current() } satisfies Placement)
      const tracked = options.track(target, initialProps, place)
      place()
      return handle
    },
    // Server rendering never subscribes, so it has no outlet to place into.
    renderServer: options.renderServer
  }
}

/** A `BridgeTarget` with the props React last passed it, followed until closed. */
export interface TrackedTarget {
  readonly current: () => PlacedComponent
  readonly setProps: (props: unknown) => void
  readonly close: () => void
}

// Per-owner set of immutable `h.lazy` Element nodes verified to hold no
// placement markers and no children to scope (see `scopesContent`) on the
// previous render. Replaced on each render (and deleted when a render uses no
// lazy nodes) so removed rows are never retained, and bounded so unmounted
// owners cannot accumulate.
const MAX_CLEAN_OWNERS = 64
const cleanLazyByOwner = new Map<string, Set<View.Element<any, any>>>()
const ownerIdName = "react-boundary"

interface LazyVisitState {
  readonly prevClean: ReadonlySet<View.Element<any, any>> | undefined
  readonly candidates: ReadonlySet<View.Element<any, any>>
  nextClean: Set<View.Element<any, any>> | undefined
}

const isContainerTag = (tag: string): boolean => tag === "$boundary" || tag === "$placementScope"

/** Whether React can mount Effect content through an element's own props. */
const placesContent = (node: View.Element<any, any>): boolean =>
  node.props.$hasComponent === true || hasRenderHandler(node.handlers)

/** Whether a view hands a child content that renders in the child's place. */
const scopesContent = (child: View.Child<any, any>): boolean =>
  child.view !== undefined || child.slots !== undefined || child.fallback !== undefined

/**
 * Content a component's view declares: its own, or what it hands one part of a
 * child. Children of the same component share a place, so a sibling that comes
 * or goes never moves another's, and a list whose keys keep changing adds none.
 * The most that costs is an outlet that stays empty.
 */
interface Place {
  readonly id: number
  /**
   * Set once the content has let React mount Effect components. It stays set
   * when a later render drops the marker, since React may still show what it
   * mounted, such as during an exit animation.
   */
  hasOutlet: boolean
  readonly children: Map<object, Map<string, Place>>
}

/**
 * Makes the function that wraps a `React.component` view in its `$boundary`.
 *
 * Content the view hands to a child (a headless `view`, `slots` or a
 * `fallback`) renders in that child's place, so it gets a `$placementScope` of
 * its own. A boundary or scope whose content lets React mount Effect components
 * (`h.component`, or a dynamic `h.render`) ends with a `Placements` child,
 * which owns them: inside a scope, that keeps the headless child's shared state
 * and Layers in reach.
 */
export function makeBoundaryView(name: string) {
  let nextId = 0
  const makePlace = (): Place => ({ id: nextId++, hasOutlet: false, children: new Map() })
  const root = makePlace()

  const placeOf = (parent: Place, child: View.Child<any, any>, part: string): Place => {
    let parts = parent.children.get(child.component)
    if (parts === undefined) parent.children.set(child.component, parts = new Map())
    let place = parts.get(part)
    if (place === undefined) parts.set(part, place = makePlace())
    return place
  }

  function makeContainer(
    h: View.Helper<any, any>,
    tag: "$boundary" | "$placementScope",
    place: Place,
    inner: View.Input<any, any>,
    options?: { readonly key?: string; readonly lazyState?: LazyVisitState | undefined }
  ): View.Content<any, any> {
    const lazyState = options?.lazyState
    let markers = 0
    const prevClean = lazyState?.prevClean
    const candidates = lazyState?.candidates

    const visit = (node: View.Node<any, any>): View.Node<any, any> => {
      if (node._tag === "Element") {
        // Another component's view, whose own containers hold its placements.
        if (isContainerTag(node.tag)) return node
        const markersBefore = markers
        if (placesContent(node)) markers++
        const rawChildren = node.children
        if (rawChildren.length === 0) return node
        // Lazy views return the same immutable Element on a cache hit. Skip
        // descending into subtrees already verified to need no changes.
        if (prevClean !== undefined && prevClean.has(node)) {
          ;(lazyState!.nextClean ??= new Set()).add(node)
          return node
        }
        let children: Array<View.Node<any, any>> | undefined
        for (let i = 0; i < rawChildren.length; i++) {
          const child = rawChildren[i]!
          const next = visit(child)
          if (next !== child) {
            children ??= rawChildren.slice()
            children[i] = next
          }
        }
        if (children !== undefined) return { ...node, children }
        if (markers === markersBefore && candidates !== undefined && candidates.has(node)) {
          ;(lazyState!.nextClean ??= new Set()).add(node)
        }
        return node
      }
      if (node._tag !== "Child" || !scopesContent(node)) return node
      const { fallback, slots, view } = node
      return {
        ...node,
        view: view === undefined
          ? undefined
          : (parts: unknown) => makeContainer(h, "$placementScope", placeOf(place, node, "view"), view(parts)),
        slots: slots === undefined ? undefined : Object.fromEntries(
          Object.entries(slots).map(([slot, value]) => [
            slot,
            makeContainer(h, "$placementScope", placeOf(place, node, `slot:${slot}`), value)
          ])
        ),
        // The fallback's children belong to this view, next to its own outlet,
        // so the fallback's outlet takes a key.
        fallback: fallback === undefined ? undefined : (result) => {
          const at = placeOf(place, node, "fallback")
          return makeContainer(h, "$placementScope", at, fallback(result), { key: `${at.id}:${node.key}` })
        }
      }
    }

    const nodes = View.children([inner])
    for (let i = 0; i < nodes.length; i++) nodes[i] = visit(nodes[i]!)
    if (markers > 0) place.hasOutlet = true

    const builder = View.withFields(
      new View.ContainerBuilder<any, any, Record<string, unknown>>(tag),
      { elementProps: { $name: name } }
    )
    return place.hasOutlet
      ? builder.children(...nodes, (Placements as any)(h, { key: options?.key }))
      : View.withContent(builder, nodes)
  }

  return (
    h: View.Helper<any, any>,
    content: View.Input<any, any>,
    lazyCandidates?: ReadonlySet<View.Element<any, any>> | undefined
  ): View.Content<any, any> => {
    const owner = h.id(ownerIdName)
    const lazyState: LazyVisitState | undefined = lazyCandidates !== undefined
      ? {
          prevClean: cleanLazyByOwner.get(owner),
          candidates: lazyCandidates,
          nextClean: undefined
        }
      : undefined

    const result = makeContainer(h, "$boundary", root, content, { lazyState })

    const nextClean = lazyState?.nextClean
    if (nextClean !== undefined) {
      if (cleanLazyByOwner.has(owner)) {
        cleanLazyByOwner.delete(owner)
      } else if (cleanLazyByOwner.size >= MAX_CLEAN_OWNERS) {
        const oldest = cleanLazyByOwner.keys().next().value
        if (oldest !== undefined) cleanLazyByOwner.delete(oldest)
      }
      cleanLazyByOwner.set(owner, nextClean)
    } else if (cleanLazyByOwner.has(owner)) {
      cleanLazyByOwner.delete(owner)
    }

    return result
  }
}
