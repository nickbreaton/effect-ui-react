import * as Renderer from "effect/ui/Renderer"
import * as BrowserHost from "effect/ui/html/BrowserHost"
import * as Html from "effect/ui/html/Html"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Predicate from "effect/Predicate"
import { makeInternalHost, type InternalHost } from "../../internal/host"

interface PendingSelection {
  readonly element: HTMLInputElement | HTMLTextAreaElement
  readonly value: string
  readonly start: number
  readonly end: number
  readonly direction: "forward" | "backward" | "none" | undefined
}

function isComposingEvent(value: unknown): boolean {
  if (!Predicate.isObject(value)) return false
  return (
    value.isComposing === true ||
    (Predicate.isObject(value.nativeEvent) && value.nativeEvent.isComposing === true) ||
    (Predicate.isObject(value.event) && isComposingEvent(value.event))
  )
}

const isComposingPayload = (payload: unknown): boolean =>
  Array.isArray(payload) ? payload.some(isComposingEvent) : isComposingEvent(payload)

function offsetIn(current: string, next: string, offset: number): number {
  const max = Math.min(current.length, next.length)
  let prefix = 0
  while (prefix < max && current.charCodeAt(prefix) === next.charCodeAt(prefix)) prefix++
  if (offset <= prefix) return offset
  let suffix = 0
  while (
    suffix < max - prefix &&
    current.charCodeAt(current.length - 1 - suffix) === next.charCodeAt(next.length - 1 - suffix)
  ) {
    suffix++
  }
  const fromEnd = current.length - offset
  return fromEnd <= suffix ? next.length - fromEnd : Math.min(offset, next.length - suffix)
}

function createCaretPreserver(doc: Document | undefined) {
  let pending: PendingSelection | undefined

  function capture(payload: unknown) {
    if (doc === undefined || isComposingPayload(payload)) return
    const active = doc.activeElement
    if (!(active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement)) return
    if (active.selectionStart === null || active.selectionEnd === null) return
    pending = {
      element: active,
      value: active.value,
      start: active.selectionStart,
      end: active.selectionEnd,
      direction: active.selectionDirection ?? undefined
    }
  }

  function restore() {
    const saved = pending
    if (saved === undefined) return
    pending = undefined
    const target = saved.element
    if (!target.isConnected || doc?.activeElement !== target) return
    if (target.value === "") return
    const start = offsetIn(saved.value, target.value, saved.start)
    const end = offsetIn(saved.value, target.value, saved.end)
    if (target.selectionStart !== start || target.selectionEnd !== end) {
      target.setSelectionRange(start, end, saved.direction)
    }
  }

  return { capture, restore }
}

/**
 * Builds the scoped browser document services (GlobalEvents, AnimationFrames,
 * MediaQueries, Files, Images, Visibility, Connectivity) without leaking
 * `BrowserHost`'s `Renderer` or `Html.Host`.
 */
function browserServicesLayer(doc: Document | undefined): Layer.Layer<never> {
  if (doc === undefined) return Layer.empty
  return Layer.effectContext(
    Effect.map(Layer.build(BrowserHost.layer({ document: doc })), (context) =>
      Context.omit(Renderer.Renderer, Html.Host, Layer.CurrentMemoMap)(context) as Context.Context<never>
    )
  )
}

/** The React host with caret preservation and browser services for `doc`, the global document by default. */
export function makeDomHost(doc: Document | undefined): InternalHost {
  const resolvedDoc = doc ?? (typeof document !== "undefined" ? document : undefined)
  const caret = createCaretPreserver(resolvedDoc)
  return makeInternalHost({
    onBeforeDispatch: caret.capture,
    onAfterCommit: caret.restore,
    services: browserServicesLayer(resolvedDoc)
  })
}
