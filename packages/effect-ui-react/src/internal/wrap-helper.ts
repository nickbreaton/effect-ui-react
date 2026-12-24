import type * as View from "effect/ui/View"
import { componentProp, createIntrinsicRoot, eventHandler, reactEl, renderProp } from "./react-element"

// Take the place of Effect UI's own, such as its `h.el`, which only takes tag names.
const helpers: ReadonlyMap<string | symbol, unknown> = new Map<string | symbol, unknown>([
  ["el", reactEl],
  ["event", eventHandler],
  ["render", renderProp],
  ["component", componentProp]
])

const intrinsicRoots = new Map<string, unknown>()

function getIntrinsicRoot(tag: string): unknown {
  let root = intrinsicRoots.get(tag)
  if (root === undefined) {
    root = createIntrinsicRoot(tag)
    intrinsicRoots.set(tag, root)
  }
  return root
}

/**
 * Wraps an Effect UI view helper `h` in a `Proxy` that adds React's `h.el`,
 * `h.event`, `h.render` and `h.component`, and so any unknown string key
 * resolves to a cached React intrinsic element builder (`h.div.props({ ... }).children(...)`,
 * `h.strong("bold")`, `h.input.props({ ... }).ref(...)`).
 *
 * `HelperImpl.prototype.keepAlive` uses `Object.create(this)` and `lazy` invokes
 * `fn(this, ...args)`, so both inherit this Proxy automatically.
 */
export function wrapHelper<H extends object>(
  helper: H,
  onLazyElement?: (node: View.Element<any, any>) => void
): H {
  let wrappedLazy: ((...args: ReadonlyArray<unknown>) => unknown) | undefined
  return new Proxy(helper, {
    get(target, prop, receiver) {
      const own = helpers.get(prop)
      if (own !== undefined) return own
      if (prop === "lazy" && onLazyElement !== undefined) {
        if (wrappedLazy === undefined) {
          const baseLazy = Reflect.get(target, "lazy", target) as Function
          wrappedLazy = function (this: unknown, ...args: ReadonlyArray<unknown>) {
            const node = Reflect.apply(baseLazy, this, args) as View.Node<any, any>
            if (node._tag === "Element" && node.children.length > 0) {
              onLazyElement(node)
            }
            return node
          }
        }
        return wrappedLazy
      }
      if (
        typeof prop !== "string" ||
        prop in target ||
        prop.startsWith("~") ||
        prop === "then"
      ) {
        return Reflect.get(target, prop, receiver)
      }
      return getIntrinsicRoot(prop)
    }
  })
}
