import * as Renderer from "effect/ui/Renderer"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as React from "./React.js"

/**
 * Resolves an Effect UI ref to its mounted React instance (DOM element,
 * `useImperativeHandle` handle, Three.js object, etc.), waiting for both
 * Effect UI's commit (`Renderer.Refs.lookup`) and React's post-commit
 * (`React.Host.resolveRef`) to complete.
 */
export const lookup = Effect.fnUntraced(function* <Node>(
  ref: Renderer.Ref<Node>
): Effect.fn.Return<Option.Option<Node>, never, Renderer.Refs | React.Host> {
  const refs = yield* Renderer.Refs
  const found = yield* refs.lookup(ref)
  if (Option.isNone(found)) return Option.none()
  const reactHost = yield* React.Host
  return yield* reactHost.resolveRef(found.value)
})

/**
 * Looks up a ref and applies `f` to the mounted React instance if present.
 * Renderer-agnostic: works with DOM elements, imperative handles, or any custom
 * React reconciler node.
 */
export const withRef = <Node, A>(
  ref: Renderer.Ref<Node>,
  f: (instance: Node) => A
): Effect.Effect<Option.Option<A>, never, Renderer.Refs | React.Host> =>
  Effect.map(lookup(ref), Option.map(f))
