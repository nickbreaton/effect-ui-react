import type * as Component from "effect/ui/Component"
import * as View from "effect/ui/View"
import * as UiAtom from "effect/ui/UiAtom"
import * as Atom from "effect/reactivity/Atom"
import type * as AtomRegistry from "effect/reactivity/AtomRegistry"
import {
  makeListeners,
  makeSource,
  type BoundaryStore,
  type BridgeTarget,
  type EffectComponentAny,
  type HostBridgeContext,
  type SubtreeHandle
} from "./react-component-bridge.js"

export interface PlacementHandle extends SubtreeHandle {
  readonly attach: (store: BoundaryStore | undefined) => void
}

interface Entry {
  readonly id: string
  readonly component: EffectComponentAny
  readonly props: unknown
  readonly handle: PlacementHandle
}

type Owners = ReadonlyMap<string, ReadonlyArray<Entry>>

const EMPTY: ReadonlyArray<Entry> = []
const NO_OWNERS: Owners = new Map()

// React-created children waiting to be declared by their Effect owner, grouped
// by the owner's component name, then by the owner instance's `h.id`. Values
// live in the host's AtomRegistry, so each registry (and each test) starts
// empty, and a member is dropped once its last reader unmounts.
const placementsAtom = Atom.family((_name: string) => Atom.make<Owners>(NO_OWNERS))

const Placements = UiAtom.family(placementsAtom, { name: "ReactPlacements" })

function setEntries(
  registry: AtomRegistry.AtomRegistry,
  name: string,
  owner: string,
  update: (entries: ReadonlyArray<Entry>) => ReadonlyArray<Entry>
) {
  const atom = placementsAtom(name)
  const owners = new Map(registry.get(atom))
  const next = update(owners.get(owner) ?? EMPTY)
  if (next.length === 0) owners.delete(owner)
  else owners.set(owner, next)
  registry.set(atom, owners)
}

/** The hidden `reads` entry every `React.component` declares. */
export const placementsReadKey = "~reactPlacements"

export function placementsRead(name: string): Component.SharedRead {
  // Optional, so Scenes and direct `view` calls see no placements instead of
  // requiring a value for this internal key.
  return { provider: Placements, optional: true, select: () => name }
}

const ownerIdName = "~react-placements"

let nextEntryId = 0

/**
 * The bridge a component's `$boundary` provides to React descendants. Mounts
 * become entries the owner's view declares as ordinary Effect children, so
 * they keep the owner's environment, shared owners and collected reports.
 */
export function makePlacementBridge(
  name: string,
  owner: string,
  parent: HostBridgeContext,
  registry: AtomRegistry.AtomRegistry,
  shell: EffectComponentAny
): HostBridgeContext {
  // The owner re-renders only when a placement is added or removed. Props
  // React passes later go through the placement's own source to the shell:
  // re-rendering the owner for them would hand React libraries fresh inline
  // props, which would update the placement again, forever.
  const mount = (target: BridgeTarget, initialProps: unknown): PlacementHandle => {
    const id = String(nextEntryId++)
    const props = makeSource(initialProps)
    let store: BoundaryStore | undefined
    let unsubscribe: (() => void) | undefined
    let closed = false
    const listeners = makeListeners()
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
        if (!closed) props.set(next)
      },
      close: () => {
        if (closed) return
        closed = true
        unsubscribe?.()
        unsubscribe = undefined
        store = undefined
        setEntries(registry, name, owner, (entries) => entries.filter((entry) => entry.id !== id))
      }
    }
    const entry: Entry = { id, component: shell, props: { target, props }, handle }
    setEntries(registry, name, owner, (entries) => [...entries, entry])
    return handle
  }
  return {
    mount,
    // Server rendering never subscribes, so placements never register there.
    renderServer: parent.renderServer
  }
}

function placedChildren(h: View.Helper<any, any>, entries: ReadonlyArray<Entry>) {
  return entries.map((entry) =>
    new View.ContainerBuilder<any, any, Record<string, unknown>>("$placement")
      .key(entry.id)
      .prop("$placementHandle", entry.handle)
      .children((entry.component as any)(h, { key: entry.id, props: entry.props }))
  )
}

// Per-owner set of immutable `h.lazy` Element nodes verified to hold no
// headless `view` or `slots` descendants on the previous render. Replaced on
// each render (and deleted when a render uses no lazy nodes) so removed rows
// are never retained, and bounded so unmounted owners cannot accumulate.
const MAX_CLEAN_OWNERS = 64
const cleanLazyByOwner = new Map<string, Set<View.Element<any, any>>>()

interface LazyVisitState {
  readonly prevClean: ReadonlySet<View.Element<any, any>> | undefined
  readonly candidates: ReadonlySet<View.Element<any, any>>
  nextClean: Set<View.Element<any, any>> | undefined
}

function makePlacementContainer(
  name: string,
  h: View.Helper<any, any>,
  owners: Owners | undefined,
  tag: "$boundary" | "$placementScope",
  owner: string,
  inner: View.Input<any, any>,
  lazyState?: LazyVisitState | undefined
): View.Content<any, any> {
  const visited = visitPlacementNodes(name, h, owners, inner, owner, lazyState)
  const placed = owners?.get(owner)
  const builder = View.withFields(
    new View.ContainerBuilder<any, any, Record<string, unknown>>(tag),
    { elementProps: { $name: name, $placementOwner: owner } }
  )
  return placed === undefined || placed.length === 0
    ? View.withContent(builder, visited)
    : builder.children(...visited, ...placedChildren(h, placed))
}

// Scope ids follow the view's shape (`parent.index` and `parent.index:slot`),
// so a child calling its `view` again on its own gets the same ids.
function visitPlacementNodes(
  name: string,
  h: View.Helper<any, any>,
  owners: Owners | undefined,
  inner: View.Input<any, any>,
  parent: string,
  lazyState?: LazyVisitState | undefined
): Array<View.Node<any, any>> {
  let index = 0
  const prevClean = lazyState?.prevClean
  const candidates = lazyState?.candidates

  const visit = (node: View.Node<any, any>): View.Node<any, any> => {
    if (node._tag === "Element") {
      const rawChildren = node.children
      if (rawChildren.length === 0) return node
      // Lazy views return the same immutable Element on a cache hit. Skip
      // descending into subtrees already verified to contain no scoped Child.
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
      if (children === undefined) {
        if (candidates !== undefined && candidates.has(node)) {
          ;(lazyState!.nextClean ??= new Set()).add(node)
        }
        return node
      }
      return { ...node, children }
    }
    if (node._tag !== "Child" || (node.view === undefined && node.slots === undefined)) return node
    const at = `${parent}.${index++}`
    const view = node.view
    return {
      ...node,
      view: view === undefined
        ? undefined
        : (parts: unknown) => makePlacementContainer(name, h, owners, "$placementScope", at, view(parts)),
      slots: node.slots === undefined ? undefined : Object.fromEntries(
        Object.entries(node.slots).map(([slot, value]) => [
          slot,
          makePlacementContainer(name, h, owners, "$placementScope", `${at}:${slot}`, value)
        ])
      )
    }
  }

  const nodes = View.children([inner])
  for (let i = 0; i < nodes.length; i++) {
    nodes[i] = visit(nodes[i]!)
  }
  return nodes
}

/**
 * Wraps a `React.component` view in its `$boundary`, appending the children
 * React descendants placed through this instance's bridge.
 *
 * Content this view hands to a child (a headless `view` or `slots`) renders
 * inside that child, so it gets a `$placementScope` with its own owner id:
 * React mounts inside it are declared there and owned by the child instance,
 * keeping the child's shared state and Layers in scope.
 */
export function boundaryView(
  name: string,
  h: View.Helper<any, any> & { readonly reads?: Record<string, unknown> },
  content: View.Input<any, any>,
  lazyCandidates?: ReadonlySet<View.Element<any, any>> | undefined
): View.Content<any, any> {
  const owners = h.reads?.[placementsReadKey] as Owners | undefined
  const rootOwner = h.id(ownerIdName)
  const lazyState: LazyVisitState | undefined = lazyCandidates !== undefined
    ? {
        prevClean: cleanLazyByOwner.get(rootOwner),
        candidates: lazyCandidates,
        nextClean: undefined
      }
    : undefined

  const result = makePlacementContainer(name, h, owners, "$boundary", rootOwner, content, lazyState)

  const nextClean = lazyState?.nextClean
  if (nextClean !== undefined) {
    if (cleanLazyByOwner.has(rootOwner)) {
      cleanLazyByOwner.delete(rootOwner)
    } else if (cleanLazyByOwner.size >= MAX_CLEAN_OWNERS) {
      const oldest = cleanLazyByOwner.keys().next().value
      if (oldest !== undefined) cleanLazyByOwner.delete(oldest)
    }
    cleanLazyByOwner.set(rootOwner, nextClean)
  } else if (cleanLazyByOwner.has(rootOwner)) {
    cleanLazyByOwner.delete(rootOwner)
  }

  return result
}
