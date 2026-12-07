import { Fragment, isValidElement, type ReactNode } from "react"
import { jsx, jsxs } from "react/jsx-runtime"

export interface ChildBatch {
  readonly key: number
  readonly children: ReadonlyArray<ReactNode>
}

/** Minimum sibling count before newly replaced keyed children are wrapped in a batch Fragment. */
export const CHILD_BATCH_THRESHOLD = 32

/**
 * Batch a completely new set of keyed siblings into one React placement.
 * Keep the group's key whenever any keyed child survives, so ordinary edits
 * and reorders never change a surviving child's React ancestry.
 */
export function batchReplacedChildren(
  previous: ReactNode,
  children: ReadonlyArray<ReactNode>,
  batchKey: number | undefined
): ChildBatch | undefined {
  if (children.length === 0) return undefined
  if (batchKey === undefined && (
    children.length < CHILD_BATCH_THRESHOLD || children.some((child) => !isValidElement(child) || child.key === null)
  )) return undefined

  if (isValidElement<{ children?: ReactNode }>(previous) &&
    previous.type === Fragment && previous.key === `child-batch:${batchKey}`) {
    previous = previous.props.children
  }
  const previousChildren = Array.isArray(previous) ? previous : [previous]
  // Updates and appends usually keep the first child. Avoid constructing a
  // key set for the common case; a prepended new child takes the full scan.
  const first = children[0]
  let retained = isValidElement(first) && first.key !== null && previousChildren.some(
    (child) => isValidElement(child) && child.key === first.key
  )
  if (!retained) {
    const previousKeys = new Set<string>()
    for (const child of previousChildren) {
      if (isValidElement(child) && child.key !== null) previousKeys.add(String(child.key))
    }
    retained = previousKeys.size > 0 && children.some((child) => isValidElement(child) &&
      child.key !== null && previousKeys.has(String(child.key)))
  }
  if (retained && batchKey === undefined) return undefined

  const key = batchKey === undefined ? 0 : retained ? batchKey : batchKey + 1
  const fragment = children.length === 1
    ? jsx(Fragment, { children: children[0] }, `child-batch:${key}`)
    : jsxs(Fragment, { children }, `child-batch:${key}`)
  return {
    key,
    children: [fragment]
  }
}
