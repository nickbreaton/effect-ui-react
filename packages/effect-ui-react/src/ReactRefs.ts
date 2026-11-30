import { Renderer } from "@effect/ui"
import { Effect, Option } from "effect"
import * as React from "./React"

/**
 * Resolves an Effect UI ref to its mounted React instance (DOM element,
 * `useImperativeHandle` handle, Three.js object, etc.), waiting for both
 * Effect UI's commit (`Renderer.Refs.lookup`) and React's post-commit
 * (`React.Host.afterCommit`) to complete.
 */
export const lookup = Effect.fnUntraced(function* <Node>(
  ref: Renderer.Ref<Node>
): Effect.fn.Return<Option.Option<Node>, never, Renderer.Refs | React.Host> {
  const refs = yield* Renderer.Refs
  const found = yield* refs.lookup(ref)
  if (Option.isNone(found)) return Option.none()
  const reactHost = yield* React.Host
  yield* reactHost.afterCommit
  return reactHost.resolve(found.value)
})
