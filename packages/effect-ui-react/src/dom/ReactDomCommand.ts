import * as Command from "effect/ui/Command"
import * as Renderer from "effect/ui/Renderer"
import * as BrowserHost from "effect/ui/html/BrowserHost"
import type * as Html from "effect/ui/html/Html"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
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

const isDomElement = (node: unknown): node is Element => node instanceof Element

const lookupElement = (ref: Renderer.Ref<any>) =>
  Effect.map(ReactRefs.lookup(ref), Option.filter(isDomElement))

const withElement = <A>(ref: Renderer.Ref<any>, f: (element: Element) => A) =>
  Effect.map(lookupElement(ref), Option.map(f))

const found = (ref: Renderer.Ref<any>, f: (element: Element) => void) =>
  Effect.map(withElement(ref, f), (result): Found => ({ found: Option.isSome(result) }))

const foundFlag = <K extends string>(
  ref: Renderer.Ref<any>,
  key: K,
  f: (element: Element) => boolean
) =>
  Effect.map(
    withElement(ref, f),
    Option.match({
      onNone: () => ({ found: false, [key]: false }) as Found & Readonly<Record<K, boolean>>,
      onSome: (value) => ({ found: true, [key]: value }) as Found & Readonly<Record<K, boolean>>
    })
  )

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
  ({ ref }) => foundFlag(ref, "submitted", (el) => BrowserHost.htmlHost.requestSubmit(el))
)

export const ShowPicker = Command.make(
  "ReactDomCommand.showPicker",
  { args: { ref: Renderer.Ref } },
  ({ ref }) => foundFlag(ref, "opened", (el) => BrowserHost.htmlHost.showPicker(el))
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
      Effect.isSuccess(Effect.tryPromise(() => Promise.all(running.map((animation) => animation.finished)))),
      (finished) => (finished || !element.isConnected ? Effect.succeed(settled) : animationsSettled(element))
    )
  })

export const WaitForAnimations = Command.make(
  "ReactDomCommand.waitForAnimations",
  { args: { ref: Renderer.Ref } },
  ({ ref }) =>
    Effect.flatMap(
      lookupElement(ref),
      Option.match({
        onNone: () => Effect.succeed<Found>({ found: false }),
        onSome: animationsSettled
      })
    )
)

const refArgs = <N, O>(ref: Renderer.Ref<N>, options?: O) =>
  options !== undefined ? { ref, options } : { ref }

export const focus = <N extends HTMLElement | SVGElement, Msg>(
  ref: Renderer.Ref<N>,
  f: (result: Found) => Msg,
  options?: FocusOptions
) => Command.map(Focus.make(refArgs(ref, options)), f)

export const blur = <N extends HTMLElement | SVGElement, Msg>(
  ref: Renderer.Ref<N>,
  f: (result: Found) => Msg
) => Command.map(Blur.make({ ref }), f)

export const scrollIntoView = <N extends HTMLElement | SVGElement, Msg>(
  ref: Renderer.Ref<N>,
  f: (result: Found) => Msg,
  options?: ScrollOptions
) => Command.map(ScrollIntoView.make(refArgs(ref, options)), f)

export const measure = <N extends Element, Msg>(
  ref: Renderer.Ref<N>,
  f: (rect: Option.Option<Rect>) => Msg
) => Command.map(Measure.make({ ref }), f)

export const select = <N extends HTMLInputElement | HTMLTextAreaElement, Msg>(
  ref: Renderer.Ref<N>,
  f: (result: Found) => Msg,
  options?: SelectOptions
) => Command.map(Select.make(refArgs(ref, options)), f)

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
