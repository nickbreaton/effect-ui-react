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

// What JavaScript, `JSON.stringify` and test matchers look up on any object to
// see if it's a Promise, serializes itself or is a matcher.
const PROTOCOL_KEYS: ReadonlySet<string> = new Set(["then", "toJSON", "asymmetricMatch"])

// The tag names React accepts, custom elements included.
const isTagName = (key: string): boolean => /^[a-z][\w:.-]*$/i.test(key) && !PROTOCOL_KEYS.has(key)

/**
 * Wraps an Effect UI view helper `h` in a `Proxy` that adds React's `h.el`,
 * `h.event`, `h.render` and `h.component`, and so any other tag name
 * resolves to a cached React intrinsic element builder (`h.div.props({ ... }).children(...)`,
 * `h.strong("bold")`, `h.input.props({ ... }).ref(...)`).
 *
 * `h.lazy` passes the helper it's called on to the view, so lazy views get
 * this Proxy too.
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
      if (typeof prop !== "string" || prop in target || !isTagName(prop)) {
        return Reflect.get(target, prop, receiver)
      }
      return getIntrinsicRoot(prop)
    }
  })
}
