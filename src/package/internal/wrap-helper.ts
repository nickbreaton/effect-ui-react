import { createIntrinsicRoot } from "./react-element"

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
 * resolves to a cached React intrinsic element builder (`h.div.prop("className", "...")`,
 * `h.strong("bold")`, `h.input.ref(...).dispatch("onChange", ...)`).
 *
 * `HelperImpl.prototype.keepAlive` uses `Object.create(this)` and `lazy` invokes
 * `fn(this, ...args)`, so both inherit this Proxy automatically.
 */
export function wrapHelper<H extends object>(helper: H): H {
  return new Proxy(helper, {
    get(target, prop, receiver) {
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
