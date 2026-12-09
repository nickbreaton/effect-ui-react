import type * as View from "effect/ui/View"
import { createIntrinsicRoot } from "./react-element.js"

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
 * Wraps an Effect UI view helper `h` in a `Proxy` so any unknown string key
 * resolves to a cached React intrinsic element builder (`h.div.props({ ... }).children(...)`,
 * `h.strong("bold")`, `h.input.props({ ... }).ref(...)`).
 *
 * `HelperImpl.prototype.keepAlive` uses `Object.create(this)` and `lazy` invokes
 * `fn(this, ...args)`, so both inherit this Proxy automatically.
 */
// INTERNAL EFFECT UI API: Proxies `HelperImpl` relying on plain (non-`#private`)
// instance fields, `HelperImpl.prototype.lazy` forwarding `this` to `fn(this, ...args)`,
// and `prop in target` / `prop.startsWith("~")` to pass internal helper probes through.
// Needed to keep core `effect-ui-react` renderer-agnostic so type-augmented
// `IntrinsicElements` resolve lazily as `h.<tag>` without enumerating tags up front,
// and to track `h.lazy` elements for `child-placement.ts`'s skip cache.
export function wrapHelper<H extends object>(
  helper: H,
  onLazyElement?: (node: View.Element<any, any>) => void
): H {
  let wrappedLazy: ((...args: ReadonlyArray<unknown>) => unknown) | undefined
  return new Proxy(helper, {
    get(target, prop, receiver) {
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
