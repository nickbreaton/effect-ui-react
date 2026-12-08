import * as Component from "effect/ui/Component"
import * as Context from "effect/Context"
import * as Schema from "effect/Schema"

// Effect UI has no public external-store API. Keep its synthetic shared-provider
// protocol (Effect 4.2.1) here, without importing internal modules.
// Like UiAtom, these providers are never mounted or recorded as components.
// We use our own store to avoid the Atom/AtomRegistry bundle cost. If maintaining
// this internal integration becomes problematic, we can return to public UiAtom
// APIs and let Effect own the runtime integration.
interface Tree {
  readonly follow?: (() => <A>(run: () => A) => A) | undefined
}

interface Environment {
  readonly ctx?: Context.Context<never> | undefined
  readonly parent?: Environment | undefined
}

interface Reader {
  readonly tree: Tree
  readonly env: Environment
}

interface Provider<A> {
  readonly tree: Tree
  readonly path: string
  readonly closed: false
  readonly component: unknown
  model: A
  readonly props: {}
  readonly providing: {
    value: A
    readonly readers: Set<Reader>
    seq: number | undefined | void
    round: boolean
    collected: ReadonlyArray<unknown>
    held: boolean
  }
}

interface Cell<A> {
  value: A
  readonly providers: Map<Tree, Provider<A>>
}

export interface ExternalStore<A> {
  readonly get: (key: string) => A
  readonly update: (key: string, update: (value: A) => A) => void
}

export interface ExternalStoreService<A> extends ExternalStore<A> {
  readonly provider: (key: string, reader: Reader) => Provider<A>
}

export interface ExternalStoreDefinition<Name extends string, A> {
  readonly Service: Context.Service<ExternalStoreService<A>, ExternalStoreService<A>>
  readonly make: () => ExternalStoreService<A>
  readonly read: (key: string) => Component.SharedKey<Name, A, never, never, ExternalStoreService<A>>
}

class Readers extends Set<Reader> {
  constructor(readonly release: () => void) {
    super()
  }

  override delete(reader: Reader): boolean {
    const removed = super.delete(reader)
    if (removed && this.size === 0) this.release()
    return removed
  }
}

/** Host-owned values, partitioned by key, with invisible Effect UI readers. */
export function externalStore<const Name extends string, A>(
  name: Name,
  initial: A,
  schema: Schema.Codec<A>
): ExternalStoreDefinition<Name, A> {
  const Service = Context.Service<ExternalStoreService<A>>(`effect-ui-react/internal/${name}`)

  // Only the component's synchronization hook is used. No instance is mounted,
  // so this definition introduces neither a scope nor a DevTools tree entry.
  const component = Component.define({
    name,
    model: schema,
    message: Schema.Never,
    shares: { value: ({ model }) => model, schema }
  }).make({ init: () => initial, update: ($) => $.model, parts: () => ({}) })
  const synchronize = (component as unknown as {
    readonly "~sync": (provider: Provider<A>) => void
  })["~sync"].bind(component)

  const make = (): ExternalStoreService<A> => {
    const cells = new Map<string, Cell<A>>()
    const cellFor = (key: string): Cell<A> => {
      let cell = cells.get(key)
      if (cell === undefined) {
        cell = { value: initial, providers: new Map() }
        cells.set(key, cell)
      }
      return cell
    }

    return {
      get: (key) => {
        const cell = cells.get(key)
        return cell === undefined ? initial : cell.value
      },
      update: (key, update) => {
        const existing = cells.get(key)
        const previous = existing === undefined ? initial : existing.value
        const value = update(previous)
        if (Object.is(previous, value)) return
        const cell = cellFor(key)
        cell.value = value
        for (const provider of Array.from(cell.providers.values())) {
          if (cell.providers.get(provider.tree) !== provider) continue
          const run = () => {
            provider.model = cell.value
            synchronize(provider)
          }
          const follow = provider.tree.follow?.()
          if (follow === undefined) run()
          else follow(run)
        }
        if (cell.providers.size === 0 && Object.is(value, initial)) cells.delete(key)
      },
      provider: (key, reader) => {
        const cell = cellFor(key)
        let provider = cell.providers.get(reader.tree)
        if (provider === undefined) {
          const shared: Provider<A>["providing"] = {
            value: cell.value,
            readers: new Readers(() => {
              cell.providers.delete(reader.tree)
              if (cell.providers.size === 0 && cells.get(key) === cell) cells.delete(key)
            }),
            seq: undefined,
            round: false,
            collected: [],
            held: false
          }
          provider = {
            tree: reader.tree,
            path: name,
            closed: false,
            component,
            model: cell.value,
            props: {},
            providing: shared
          }
          cell.providers.set(reader.tree, provider)
        }
        return provider
      }
    }
  }

  const keys = new Map<string, Component.SharedKey<Name, A, never, never, ExternalStoreService<A>>>()
  const read = (partition: string) => {
    let key = keys.get(partition)
    if (key === undefined) {
      const resolve = (reader: Reader) => {
        // The host always supplies this service. A component Layer that is
        // still building inherits the same store from its ready ancestor.
        let env: Environment | undefined = reader.env
        while (env !== undefined) {
          const store = env.ctx === undefined ? undefined : Context.getOrUndefined(env.ctx, Service)
          if (store !== undefined) return store.provider(partition, reader)
          env = env.parent
        }
        return undefined
      }
      key = Object.assign(Component.sharedKey({ name, schema }), {
        "~provider": resolve
      }) as unknown as Component.SharedKey<Name, A, never, never, ExternalStoreService<A>>
      keys.set(partition, key)
    }
    return key
  }

  return { Service, make, read }
}
