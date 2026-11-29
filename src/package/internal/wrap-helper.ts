import type { ElementType } from "react"
import { reactElement } from "../react-element"

type IntrinsicFactory = (props?: Record<string, unknown>) => unknown

const intrinsicFactories = new Map<string, IntrinsicFactory>()

function getIntrinsicFactory(tag: string): IntrinsicFactory {
  let factory = intrinsicFactories.get(tag)
  if (factory === undefined) {
    factory = (props?: Record<string, unknown>) =>
      (reactElement as (type: ElementType, rawProps?: Record<string, unknown>) => unknown)(
        tag as ElementType,
        props
      )
    intrinsicFactories.set(tag, factory)
  }
  return factory
}

/**
 * Wraps an Effect UI view helper `h` in a `Proxy` so any unknown string key
 * resolves to a cached React intrinsic element factory (`h.div(props)` -> `$react("div", props)`).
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
      return getIntrinsicFactory(prop)
    }
  })
}
