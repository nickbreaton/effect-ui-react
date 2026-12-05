import { Command, Renderer } from "effect/ui"
import { BrowserHost, type Html, HtmlCommand } from "effect/ui/html"
import { Effect, Option, Schema } from "effect"
import * as ReactRefs from "../ReactRefs.js"

export type FocusOptions = Html.FocusOptions
export type ScrollOptions = Html.ScrollOptions
export type SelectOptions = Html.SelectOptions
export type Rect = Html.Rect

export interface Found {
  readonly found: boolean
}

export interface Submitted extends Found {
  readonly submitted: boolean
}

export interface Opened extends Found {
  readonly opened: boolean
}

const FocusOptionsSchema = Schema.Struct({
  preventScroll: Schema.optional(Schema.Boolean)
})

const ScrollOptionsSchema = Schema.Struct({
  behavior: Schema.optional(Schema.Literals(["auto", "instant", "smooth"])),
  block: Schema.optional(Schema.Literals(["center", "end", "nearest", "start"])),
  inline: Schema.optional(Schema.Literals(["center", "end", "nearest", "start"]))
})

const SelectOptionsSchema = Schema.Struct({
  start: Schema.Number,
  end: Schema.optional(Schema.Number)
})

const withElement = Effect.fnUntraced(function* <A>(
  ref: Renderer.Ref<any>,
  f: (element: Element) => A
) {
  const element = yield* ReactRefs.lookup(ref)
  if (Option.isNone(element) || !(element.value instanceof Element)) {
    return Option.none<A>()
  }
  return Option.some(f(element.value))
})

const found = Effect.fnUntraced(function* (
  ref: Renderer.Ref<any>,
  f: (element: Element) => void
) {
  const result = yield* withElement(ref, f)
  return { found: Option.isSome(result) } satisfies Found
})

export const Focus = Command.make(
  "ReactDomCommand.focus",
  {
    args: {
      ref: Renderer.Ref,
      options: Schema.optional(FocusOptionsSchema)
    }
  },
  ({ options, ref }) => found(ref, (el) => BrowserHost.htmlHost.focus(el, options ?? {}))
)

export const Blur = Command.make(
  "ReactDomCommand.blur",
  { args: { ref: Renderer.Ref } },
  ({ ref }) => found(ref, (el) => BrowserHost.htmlHost.blur(el))
)

export const ScrollIntoView = Command.make(
  "ReactDomCommand.scrollIntoView",
  {
    args: {
      ref: Renderer.Ref,
      options: Schema.optional(ScrollOptionsSchema)
    }
  },
  ({ options, ref }) => found(ref, (el) => BrowserHost.htmlHost.scrollIntoView(el, options ?? {}))
)

export const Measure = Command.make(
  "ReactDomCommand.measure",
  { args: { ref: Renderer.Ref } },
  ({ ref }) => withElement(ref, (el) => BrowserHost.htmlHost.measure(el))
)

export const Select = Command.make(
  "ReactDomCommand.select",
  {
    args: {
      ref: Renderer.Ref,
      options: Schema.optional(SelectOptionsSchema)
    }
  },
  ({ options, ref }) => found(ref, (el) => BrowserHost.htmlHost.select(el, options))
)

export const RequestSubmit = Command.make(
  "ReactDomCommand.requestSubmit",
  { args: { ref: Renderer.Ref } },
  ({ ref }) =>
    Effect.map(
      withElement(ref, (el) => BrowserHost.htmlHost.requestSubmit(el)),
      (done): Submitted => ({
        found: Option.isSome(done),
        submitted: Option.getOrElse(done, () => false)
      })
    )
)

export const ShowPicker = Command.make(
  "ReactDomCommand.showPicker",
  { args: { ref: Renderer.Ref } },
  ({ ref }) =>
    Effect.map(
      withElement(ref, (el) => BrowserHost.htmlHost.showPicker(el)),
      (done): Opened => ({
        found: Option.isSome(done),
        opened: Option.getOrElse(done, () => false)
      })
    )
)

function isFiniteAnimation(animation: Animation): boolean {
  const timing = animation.effect?.getComputedTiming()
  return timing !== undefined && Number.isFinite(timing.endTime)
}

const settled: Found = { found: true }

const animationsSettled = (element: Element): Effect.Effect<Found> =>
  Effect.suspend(() => {
    const running =
      element.isConnected && typeof element.getAnimations === "function"
        ? element.getAnimations({ subtree: true }).filter(isFiniteAnimation)
        : []
    if (running.length === 0) return Effect.succeed(settled)
    return Effect.flatMap(
      Effect.promise(() =>
        Promise.all(running.map((animation) => animation.finished)).then(
          () => true,
          () => false
        )
      ),
      (finished) => (finished || !element.isConnected ? Effect.succeed(settled) : animationsSettled(element))
    )
  })

export const WaitForAnimations = Command.make(
  "ReactDomCommand.waitForAnimations",
  { args: { ref: Renderer.Ref } },
  ({ ref }) =>
    Effect.flatMap(ReactRefs.lookup(ref), (element) =>
      Option.isNone(element) || !(element.value instanceof Element)
        ? Effect.succeed<Found>({ found: false })
        : animationsSettled(element.value)
    )
)

export const focus = <N extends HTMLElement | SVGElement, Msg>(
  ref: Renderer.Ref<N>,
  f: (result: Found) => Msg,
  options?: FocusOptions
) => Command.map(Focus.make({ ref, ...(options !== undefined ? { options } : {}) }), f)

export const blur = <N extends HTMLElement | SVGElement, Msg>(
  ref: Renderer.Ref<N>,
  f: (result: Found) => Msg
) => Command.map(Blur.make({ ref }), f)

export const scrollIntoView = <N extends HTMLElement | SVGElement, Msg>(
  ref: Renderer.Ref<N>,
  f: (result: Found) => Msg,
  options?: ScrollOptions
) => Command.map(ScrollIntoView.make({ ref, ...(options !== undefined ? { options } : {}) }), f)

export const measure = <N extends Element, Msg>(
  ref: Renderer.Ref<N>,
  f: (rect: Option.Option<Rect>) => Msg
) => Command.map(Measure.make({ ref }), f)

export const select = <N extends HTMLInputElement | HTMLTextAreaElement, Msg>(
  ref: Renderer.Ref<N>,
  f: (result: Found) => Msg,
  options?: SelectOptions
) => Command.map(Select.make({ ref, ...(options !== undefined ? { options } : {}) }), f)

export const requestSubmit = <N extends HTMLFormElement, Msg>(
  ref: Renderer.Ref<N>,
  f: (result: Submitted) => Msg
) => Command.map(RequestSubmit.make({ ref }), f)

export const showPicker = <N extends HTMLInputElement | HTMLSelectElement, Msg>(
  ref: Renderer.Ref<N>,
  f: (result: Opened) => Msg
) => Command.map(ShowPicker.make({ ref }), f)

export const waitForAnimations = <N extends Element, Msg>(
  ref: Renderer.Ref<N>,
  f: (result: Found) => Msg
) => Command.map(WaitForAnimations.make({ ref }), f)

/**
 * Waits two animation frames after the render commit. It needs no element,
 * only the browser's animation frames, which `ReactDomHost` provides, so this
 * is `effect/ui/html`'s own command.
 */
export const WaitForPaint = HtmlCommand.WaitForPaint

export const waitForPaint = HtmlCommand.waitForPaint
