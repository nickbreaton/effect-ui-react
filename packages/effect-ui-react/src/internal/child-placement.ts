import * as View from "effect/ui/View"
import * as UiAtom from "effect/ui/UiAtom"
import * as Atom from "effect/reactivity/Atom"
import type * as AtomRegistry from "effect/reactivity/AtomRegistry"
import {
  makeSource,
  type BoundaryStore,
  type DynamicNodeSource,
  type EffectComponentAny,
  type HostBridgeContext,
  type RenderSource,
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

export function placementsRead(name: string) {
  // Optional, so Scenes and direct `view` calls see no placements instead of
  // requiring a value for this internal key.
  return { owner: Placements, optional: true, select: () => name }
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
  const mount = (target: PlacementTarget, initialProps: unknown): PlacementHandle => {
    const id = String(nextEntryId++)
    const props = makeSource(initialProps)
    let store: BoundaryStore | undefined
    let unsubscribe: (() => void) | undefined
    let closed = false
    const listeners = new Set<() => void>()
    const publish = () => {
      for (const listener of listeners) listener()
    }
    const handle: PlacementHandle = {
      attach: (next) => {
        unsubscribe?.()
        store = next
        unsubscribe = store?.subscribe(publish)
      },
      boundary: {
        subscribe: (listener) => {
          listeners.add(listener)
          return () => {
            listeners.delete(listener)
          }
        },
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
    mountComponent: (target, initialProps) => mount({ kind: "component", component: target }, initialProps),
    mountRender: (render, reactProps) => mount({ kind: "render", source: render }, reactProps),
    mountDynamicNode: (node) => mount({ kind: "node", source: node }, undefined),
    // Server rendering never subscribes, so placements never register there.
    renderServerComponent: parent.renderServerComponent,
    renderServerRender: parent.renderServerRender,
    renderServerDynamicNode: parent.renderServerDynamicNode
  }
}

export type PlacementTarget =
  | { readonly kind: "component"; readonly component: EffectComponentAny }
  | { readonly kind: "render"; readonly source: RenderSource }
  | { readonly kind: "node"; readonly source: DynamicNodeSource }

function placedChildren(h: View.Helper<any, any>, entries: ReadonlyArray<Entry>) {
  return entries.map((entry) =>
    new View.ContainerBuilder<any, any, Record<string, unknown>>("$placement")
      .key(entry.id)
      .prop("$placementHandle", entry.handle)
      .children((entry.component as any)(h, { key: entry.id, props: entry.props }))
  )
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
  content: View.Input<any, any>
): View.Content<any, any> {
  const owners = h.reads?.[placementsReadKey] as Owners | undefined

  const container = (tag: "$boundary" | "$placementScope", owner: string, inner: View.Input<any, any>) =>
    new View.ContainerBuilder<any, any, Record<string, unknown>>(tag)
      .prop("$name", name)
      .prop("$placementOwner", owner)
      .children(...visitAll(inner, owner), ...placedChildren(h, owners?.get(owner) ?? EMPTY))

  // Scope ids follow the view's shape (`parent.index` and `parent.index:slot`),
  // so a child calling its `view` again on its own gets the same ids.
  const visitAll = (inner: View.Input<any, any>, parent: string) => {
    let index = 0
    const visit = (node: View.Node<any, any>): View.Node<any, any> => {
      if (node._tag === "Element") {
        // Lazy views return the same node on a cache hit. Preserve that
        // identity unless a descendant actually needs a placement scope.
        let children: Array<View.Node<any, any>> | undefined
        for (let i = 0; i < node.children.length; i++) {
          const child = node.children[i]!
          const next = visit(child)
          if (next !== child) {
            children ??= node.children.slice()
            children[i] = next
          }
        }
        return children === undefined ? node : { ...node, children }
      }
      if (node._tag !== "Child" || (node.view === undefined && node.slots === undefined)) return node
      const at = `${parent}.${index++}`
      const view = node.view
      return {
        ...node,
        view: view === undefined ? undefined : (parts: unknown) => container("$placementScope", at, view(parts)),
        slots: node.slots === undefined ? undefined : Object.fromEntries(
          Object.entries(node.slots).map(([slot, value]) => [slot, container("$placementScope", `${at}:${slot}`, value)])
        )
      }
    }
    return View.children([inner]).map(visit)
  }

  return container("$boundary", h.id(ownerIdName), content)
}
