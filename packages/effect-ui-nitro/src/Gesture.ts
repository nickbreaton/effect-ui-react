import * as Component from "effect/ui/Component"
import * as Mount from "effect/ui/Mount"
import * as Effect from "effect/Effect"
import * as Queue from "effect/Queue"
import * as Schema from "effect/Schema"
import * as Stream from "effect/Stream"
import {
  type GestureRecognizerState,
  LongPressGestureRecognizer,
  PanGestureRecognizer,
  TapGestureRecognizer,
  type Point,
  type ViewSpec
} from "nitro-ui-renderer"

type AnyNativeRecognizer =
  | TapGestureRecognizer
  | LongPressGestureRecognizer
  | PanGestureRecognizer

const GestureStateSchema = Schema.Literals([
  0 as GestureRecognizerState.Possible,
  1 as GestureRecognizerState.Began,
  2 as GestureRecognizerState.Changed,
  3 as GestureRecognizerState.Ended,
  4 as GestureRecognizerState.Cancelled,
  5 as GestureRecognizerState.Failed
])

const PointSchema = Schema.Struct({
  x: Schema.Number,
  y: Schema.Number
})

export const TapEventSchema = Schema.Struct({
  _tag: Schema.Literal("Tap"),
  state: GestureStateSchema,
  numberOfTouches: Schema.Number
})

export const LongPressEventSchema = Schema.Struct({
  _tag: Schema.Literal("LongPress"),
  state: GestureStateSchema,
  numberOfTouches: Schema.Number
})

export const PanEventSchema = Schema.Struct({
  _tag: Schema.Literal("Pan"),
  state: GestureStateSchema,
  numberOfTouches: Schema.Number,
  translation: PointSchema,
  velocity: PointSchema
})

export const GestureEventSchema = Schema.Union([
  TapEventSchema,
  LongPressEventSchema,
  PanEventSchema
])

export type TapEvent = Schema.Schema.Type<typeof TapEventSchema>
export type LongPressEvent = Schema.Schema.Type<typeof LongPressEventSchema>
export type PanEvent = Schema.Schema.Type<typeof PanEventSchema>
export type GestureEvent = Schema.Schema.Type<typeof GestureEventSchema>

export const CoordinateSpaceSchema = Schema.Literals(["parent", "self"])
export type CoordinateSpace = Schema.Schema.Type<typeof CoordinateSpaceSchema>

export const PanAxisSchema = Schema.Literals(["horizontal", "vertical"])
export type PanAxis = Schema.Schema.Type<typeof PanAxisSchema>

export const TapSpecSchema = Schema.Struct({
  key: Schema.String,
  kind: Schema.Literal("tap"),
  isEnabled: Schema.optionalKey(Schema.Boolean),
  numberOfTapsRequired: Schema.optionalKey(Schema.Number),
  numberOfTouchesRequired: Schema.optionalKey(Schema.Number)
})

export const LongPressSpecSchema = Schema.Struct({
  key: Schema.String,
  kind: Schema.Literal("longPress"),
  isEnabled: Schema.optionalKey(Schema.Boolean),
  minimumPressDuration: Schema.optionalKey(Schema.Number),
  allowableMovement: Schema.optionalKey(Schema.Number),
  numberOfTapsRequired: Schema.optionalKey(Schema.Number),
  numberOfTouchesRequired: Schema.optionalKey(Schema.Number),
  states: Schema.optionalKey(Schema.Array(GestureStateSchema))
})

export const PanSpecSchema = Schema.Struct({
  key: Schema.String,
  kind: Schema.Literal("pan"),
  isEnabled: Schema.optionalKey(Schema.Boolean),
  minimumNumberOfTouches: Schema.optionalKey(Schema.Number),
  maximumNumberOfTouches: Schema.optionalKey(Schema.Number),
  coordinateSpace: Schema.optionalKey(CoordinateSpaceSchema),
  axis: Schema.optionalKey(PanAxisSchema),
  states: Schema.optionalKey(Schema.Array(GestureStateSchema))
})

export const GestureSpecSchema = Schema.Union([
  TapSpecSchema,
  LongPressSpecSchema,
  PanSpecSchema
])

export type TapSpec = Schema.Schema.Type<typeof TapSpecSchema>
export type LongPressSpec = Schema.Schema.Type<typeof LongPressSpecSchema>
export type PanSpec = Schema.Schema.Type<typeof PanSpecSchema>
export type GestureSpec = Schema.Schema.Type<typeof GestureSpecSchema>

export interface GestureEmission {
  readonly key: string
  readonly event: GestureEvent
}

export type GestureHandler<E, Msg> = Msg | ((event: E) => Msg | undefined)

export interface TapOptions {
  readonly key?: string | undefined
  readonly isEnabled?: boolean | undefined
  readonly numberOfTapsRequired?: number | undefined
  readonly numberOfTouchesRequired?: number | undefined
}

export interface LongPressOptions {
  readonly key?: string | undefined
  readonly isEnabled?: boolean | undefined
  readonly minimumPressDuration?: number | undefined
  readonly allowableMovement?: number | undefined
  readonly numberOfTapsRequired?: number | undefined
  readonly numberOfTouchesRequired?: number | undefined
  readonly states?: ReadonlyArray<GestureRecognizerState> | undefined
}

export interface PanOptions {
  readonly key?: string | undefined
  readonly isEnabled?: boolean | undefined
  readonly minimumNumberOfTouches?: number | undefined
  readonly maximumNumberOfTouches?: number | undefined
  readonly coordinateSpace?: CoordinateSpace | undefined
  /**
   * Restricts pan recognition to the dominant axis via `gestureRecognizerShouldBegin`,
   * allowing perpendicular gestures (such as vertical `List` / `ScrollView` scrolling)
   * to proceed uninterrupted.
   */
  readonly axis?: PanAxis | undefined
  readonly states?: ReadonlyArray<GestureRecognizerState> | undefined
}

const RecognizerSymbol = Symbol.for("effect-ui-nitro/GestureRecognizer")

export interface Recognizer<Msg> {
  readonly [RecognizerSymbol]: true
  readonly kind: GestureSpec["kind"]
  readonly key?: string | undefined
  readonly options?: Readonly<Record<string, unknown>> | undefined
  readonly handler: (event: GestureEvent) => Msg | undefined
}

export type RecognizerInput<Msg> = Recognizer<Msg> | false | null | undefined

function normalizeHandler<E extends GestureEvent, Msg>(
  msgOrHandler: GestureHandler<E, Msg>
): (event: GestureEvent) => Msg | undefined {
  return typeof msgOrHandler === "function"
    ? (msgOrHandler as (event: GestureEvent) => Msg | undefined)
    : () => msgOrHandler
}

function isOptionsArg(value: unknown, restLength: number): boolean {
  return restLength === 2 && typeof value === "object" && value !== null
}

/**
 * Declares a native tap gesture recognizer for NitroUI `View`-backed components.
 */
export function tap<Msg>(msgOrHandler: GestureHandler<TapEvent, Msg>): Recognizer<Msg>
export function tap<Msg>(
  options: TapOptions,
  msgOrHandler: GestureHandler<TapEvent, Msg>
): Recognizer<Msg>
export function tap<Msg>(...args: ReadonlyArray<unknown>): Recognizer<Msg> {
  if (isOptionsArg(args[0], args.length)) {
    const options = args[0] as TapOptions
    const msgOrHandler = args[1] as GestureHandler<TapEvent, Msg>
    return {
      [RecognizerSymbol]: true,
      kind: "tap",
      key: options.key,
      options: options as Readonly<Record<string, unknown>>,
      handler: normalizeHandler(msgOrHandler)
    }
  }
  return {
    [RecognizerSymbol]: true,
    kind: "tap",
    handler: normalizeHandler(args[0] as GestureHandler<TapEvent, Msg>)
  }
}

/**
 * Declares a native long-press gesture recognizer for NitroUI `View`-backed components.
 */
export function longPress<Msg>(msgOrHandler: GestureHandler<LongPressEvent, Msg>): Recognizer<Msg>
export function longPress<Msg>(
  options: LongPressOptions,
  msgOrHandler: GestureHandler<LongPressEvent, Msg>
): Recognizer<Msg>
export function longPress<Msg>(...args: ReadonlyArray<unknown>): Recognizer<Msg> {
  if (isOptionsArg(args[0], args.length)) {
    const options = args[0] as LongPressOptions
    const msgOrHandler = args[1] as GestureHandler<LongPressEvent, Msg>
    return {
      [RecognizerSymbol]: true,
      kind: "longPress",
      key: options.key,
      options: options as Readonly<Record<string, unknown>>,
      handler: normalizeHandler(msgOrHandler)
    }
  }
  return {
    [RecognizerSymbol]: true,
    kind: "longPress",
    handler: normalizeHandler(args[0] as GestureHandler<LongPressEvent, Msg>)
  }
}

/**
 * Declares a native pan gesture recognizer for NitroUI `View`-backed components.
 */
export function pan<Msg>(msgOrHandler: GestureHandler<PanEvent, Msg>): Recognizer<Msg>
export function pan<Msg>(
  options: PanOptions,
  msgOrHandler: GestureHandler<PanEvent, Msg>
): Recognizer<Msg>
export function pan<Msg>(...args: ReadonlyArray<unknown>): Recognizer<Msg> {
  if (isOptionsArg(args[0], args.length)) {
    const options = args[0] as PanOptions
    const msgOrHandler = args[1] as GestureHandler<PanEvent, Msg>
    return {
      [RecognizerSymbol]: true,
      kind: "pan",
      key: options.key,
      options: options as Readonly<Record<string, unknown>>,
      handler: normalizeHandler(msgOrHandler)
    }
  }
  return {
    [RecognizerSymbol]: true,
    kind: "pan",
    handler: normalizeHandler(args[0] as GestureHandler<PanEvent, Msg>)
  }
}

function buildSpec(recognizer: Recognizer<unknown>, index: number): GestureSpec {
  const key = recognizer.key ?? `${recognizer.kind}:${index}`
  const opts = recognizer.options ?? {}

  if (recognizer.kind === "tap") {
    const spec: {
      key: string
      kind: "tap"
      isEnabled?: boolean
      numberOfTapsRequired?: number
      numberOfTouchesRequired?: number
    } = { key, kind: "tap" }
    if (opts.isEnabled !== undefined) spec.isEnabled = opts.isEnabled as boolean
    if (opts.numberOfTapsRequired !== undefined) {
      spec.numberOfTapsRequired = opts.numberOfTapsRequired as number
    }
    if (opts.numberOfTouchesRequired !== undefined) {
      spec.numberOfTouchesRequired = opts.numberOfTouchesRequired as number
    }
    return spec
  }

  if (recognizer.kind === "longPress") {
    const spec: {
      key: string
      kind: "longPress"
      isEnabled?: boolean
      minimumPressDuration?: number
      allowableMovement?: number
      numberOfTapsRequired?: number
      numberOfTouchesRequired?: number
      states?: ReadonlyArray<GestureRecognizerState>
    } = { key, kind: "longPress" }
    if (opts.isEnabled !== undefined) spec.isEnabled = opts.isEnabled as boolean
    if (opts.minimumPressDuration !== undefined) {
      spec.minimumPressDuration = opts.minimumPressDuration as number
    }
    if (opts.allowableMovement !== undefined) {
      spec.allowableMovement = opts.allowableMovement as number
    }
    if (opts.numberOfTapsRequired !== undefined) {
      spec.numberOfTapsRequired = opts.numberOfTapsRequired as number
    }
    if (opts.numberOfTouchesRequired !== undefined) {
      spec.numberOfTouchesRequired = opts.numberOfTouchesRequired as number
    }
    if (opts.states !== undefined) {
      spec.states = opts.states as ReadonlyArray<GestureRecognizerState>
    }
    return spec
  }

  const spec: {
    key: string
    kind: "pan"
    isEnabled?: boolean
    minimumNumberOfTouches?: number
    maximumNumberOfTouches?: number
    coordinateSpace?: CoordinateSpace
    axis?: PanAxis
    states?: ReadonlyArray<GestureRecognizerState>
  } = { key, kind: "pan" }
  if (opts.isEnabled !== undefined) spec.isEnabled = opts.isEnabled as boolean
  if (opts.minimumNumberOfTouches !== undefined) {
    spec.minimumNumberOfTouches = opts.minimumNumberOfTouches as number
  }
  if (opts.maximumNumberOfTouches !== undefined) {
    spec.maximumNumberOfTouches = opts.maximumNumberOfTouches as number
  }
  if (opts.coordinateSpace !== undefined) {
    spec.coordinateSpace = opts.coordinateSpace as CoordinateSpace
  }
  if (opts.axis !== undefined) {
    spec.axis = opts.axis as PanAxis
  }
  if (opts.states !== undefined) {
    spec.states = opts.states as ReadonlyArray<GestureRecognizerState>
  }
  return spec
}

interface ManagedRecognizer {
  readonly kind: GestureSpec["kind"]
  readonly recognizer: AnyNativeRecognizer
  readonly defaults: Readonly<Record<string, unknown>>
  spec: GestureSpec
}

function captureDefaults(recognizer: AnyNativeRecognizer, kind: GestureSpec["kind"]) {
  if (kind === "tap") {
    const r = recognizer as TapGestureRecognizer
    return {
      isEnabled: r.isEnabled ?? true,
      numberOfTapsRequired: r.numberOfTapsRequired ?? 1,
      numberOfTouchesRequired: r.numberOfTouchesRequired ?? 1
    }
  }
  if (kind === "longPress") {
    const r = recognizer as LongPressGestureRecognizer
    return {
      isEnabled: r.isEnabled ?? true,
      minimumPressDuration: r.minimumPressDuration ?? 0.5,
      allowableMovement: r.allowableMovement ?? 10,
      numberOfTapsRequired: r.numberOfTapsRequired ?? 0,
      numberOfTouchesRequired: r.numberOfTouchesRequired ?? 1
    }
  }
  const r = recognizer as PanGestureRecognizer
  return {
    isEnabled: r.isEnabled ?? true,
    minimumNumberOfTouches: r.minimumNumberOfTouches ?? 1,
    maximumNumberOfTouches: r.maximumNumberOfTouches
  }
}

function syncRecognizerProps(
  managed: ManagedRecognizer,
  nextSpec: GestureSpec,
  prevSpec?: GestureSpec
) {
  const { recognizer, defaults } = managed

  const applyProp = <K extends string>(
    prop: K,
    nextVal: unknown,
    prevVal: unknown
  ) => {
    if (prevSpec === undefined) {
      if (nextVal !== undefined) {
        ;(recognizer as unknown as Record<string, unknown>)[prop] = nextVal
      }
      return
    }
    if (nextVal !== prevVal) {
      const target = nextVal !== undefined ? nextVal : defaults[prop]
      if (target !== undefined) {
        ;(recognizer as unknown as Record<string, unknown>)[prop] = target
      }
    }
  }

  applyProp("isEnabled", nextSpec.isEnabled, prevSpec?.isEnabled)

  if (nextSpec.kind === "tap") {
    const prev = prevSpec?.kind === "tap" ? prevSpec : undefined
    applyProp("numberOfTapsRequired", nextSpec.numberOfTapsRequired, prev?.numberOfTapsRequired)
    applyProp(
      "numberOfTouchesRequired",
      nextSpec.numberOfTouchesRequired,
      prev?.numberOfTouchesRequired
    )
    return
  }

  if (nextSpec.kind === "longPress") {
    const prev = prevSpec?.kind === "longPress" ? prevSpec : undefined
    applyProp("minimumPressDuration", nextSpec.minimumPressDuration, prev?.minimumPressDuration)
    applyProp("allowableMovement", nextSpec.allowableMovement, prev?.allowableMovement)
    applyProp("numberOfTapsRequired", nextSpec.numberOfTapsRequired, prev?.numberOfTapsRequired)
    applyProp(
      "numberOfTouchesRequired",
      nextSpec.numberOfTouchesRequired,
      prev?.numberOfTouchesRequired
    )
    return
  }

  const prev = prevSpec?.kind === "pan" ? prevSpec : undefined
  applyProp("minimumNumberOfTouches", nextSpec.minimumNumberOfTouches, prev?.minimumNumberOfTouches)
  applyProp("maximumNumberOfTouches", nextSpec.maximumNumberOfTouches, prev?.maximumNumberOfTouches)

  const panRecognizer = recognizer as PanGestureRecognizer
  if (nextSpec.axis !== undefined) {
    if (prev?.axis === undefined) {
      panRecognizer.gestureRecognizerShouldBegin = (r, view) => {
        const current = managed.spec as PanSpec
        if (current.axis === undefined) return true
        const target = current.coordinateSpace === "self" ? view : (view.parent ?? view)
        const { x, y } = r.translation(target)
        if (x === 0 && y === 0) {
          const velocity = r.velocity(target)
          return current.axis === "horizontal"
            ? Math.abs(velocity.x) > Math.abs(velocity.y)
            : Math.abs(velocity.y) > Math.abs(velocity.x)
        }
        return current.axis === "horizontal"
          ? Math.abs(x) > Math.abs(y)
          : Math.abs(y) > Math.abs(x)
      }
    }
  } else if (prev?.axis !== undefined) {
    panRecognizer.gestureRecognizerShouldBegin = undefined
  }
}

function createManagedRecognizer(
  spec: GestureSpec,
  queue: Queue.Queue<GestureEmission, any>
): ManagedRecognizer {
  if (spec.kind === "tap") {
    const recognizer = new TapGestureRecognizer()
    const managed: ManagedRecognizer = {
      kind: "tap",
      recognizer,
      defaults: captureDefaults(recognizer, "tap"),
      spec
    }
    syncRecognizerProps(managed, spec)
    recognizer.onTap = (r) => {
      Queue.offerUnsafe(queue, {
        key: managed.spec.key,
        event: {
          _tag: "Tap",
          state: r.state,
          numberOfTouches: r.numberOfTouches
        }
      })
    }
    return managed
  }

  if (spec.kind === "longPress") {
    const recognizer = new LongPressGestureRecognizer()
    const managed: ManagedRecognizer = {
      kind: "longPress",
      recognizer,
      defaults: captureDefaults(recognizer, "longPress"),
      spec
    }
    syncRecognizerProps(managed, spec)
    recognizer.onLongPress = (r) => {
      const current = managed.spec as LongPressSpec
      if (current.states !== undefined && !current.states.includes(r.state)) {
        return
      }
      Queue.offerUnsafe(queue, {
        key: current.key,
        event: {
          _tag: "LongPress",
          state: r.state,
          numberOfTouches: r.numberOfTouches
        }
      })
    }
    return managed
  }

  const recognizer = new PanGestureRecognizer()
  const managed: ManagedRecognizer = {
    kind: "pan",
    recognizer,
    defaults: captureDefaults(recognizer, "pan"),
    spec
  }
  syncRecognizerProps(managed, spec)
  recognizer.onPan = (r, view) => {
    const current = managed.spec as PanSpec
    if (current.states !== undefined && !current.states.includes(r.state)) {
      return
    }
    const target = current.coordinateSpace === "self" ? view : (view.parent ?? view)
    const translation: Point = r.translation(target)
    const velocity: Point = r.velocity(target)
    Queue.offerUnsafe(queue, {
      key: current.key,
      event: {
        _tag: "Pan",
        state: r.state,
        numberOfTouches: r.numberOfTouches,
        translation: { x: translation.x, y: translation.y },
        velocity: { x: velocity.x, y: velocity.y }
      }
    })
  }
  return managed
}

/**
 * Effect UI stream mount that attaches, reconciles, and disposes native NitroUI
 * gesture recognizers on a `View` ref without requiring a custom host.
 */
export const Attach = Mount.makeStream(
  "NitroGestureAttach",
  { args: { recognizers: Schema.Array(GestureSpecSchema) } },
  (view: ViewSpec, initialArgs, changes) =>
    Stream.callback<GestureEmission>((queue) =>
      Effect.gen(function* () {
        const active = new Map<string, ManagedRecognizer>()
        let currentOrder: ReadonlyArray<string> = []

        const reconcile = (specs: ReadonlyArray<GestureSpec>, initial: boolean) => {
          const nextKeys = new Set<string>()
          const nextOrder: Array<string> = []
          let listChanged = initial

          for (const spec of specs) {
            nextKeys.add(spec.key)
            nextOrder.push(spec.key)
            const existing = active.get(spec.key)
            if (existing !== undefined && existing.kind === spec.kind) {
              const prevSpec = existing.spec
              existing.spec = spec
              syncRecognizerProps(existing, spec, prevSpec)
            } else {
              if (existing !== undefined) {
                existing.recognizer.dispose()
              }
              active.set(spec.key, createManagedRecognizer(spec, queue))
              listChanged = true
            }
          }

          for (const [key, managed] of active) {
            if (!nextKeys.has(key)) {
              managed.recognizer.dispose()
              active.delete(key)
              listChanged = true
            }
          }

          if (
            !listChanged &&
            (nextOrder.length !== currentOrder.length ||
              nextOrder.some((key, i) => currentOrder[i] !== key))
          ) {
            listChanged = true
          }

          currentOrder = nextOrder

          if (listChanged) {
            const list: Array<AnyNativeRecognizer> = []
            for (const key of currentOrder) {
              const entry = active.get(key)
              if (entry !== undefined) {
                list.push(entry.recognizer)
              }
            }
            view.setGestureRecognizers(list)
          }
        }

        yield* Effect.acquireRelease(
          Effect.sync(() => {
            const prevUserInteractionEnabled = view.isUserInteractionEnabled
            view.isUserInteractionEnabled = true
            reconcile(initialArgs.recognizers, true)
            return prevUserInteractionEnabled
          }),
          (prevUserInteractionEnabled) =>
            Effect.sync(() => {
              view.setGestureRecognizers([])
              for (const managed of active.values()) {
                managed.recognizer.dispose()
              }
              active.clear()
              currentOrder = []
              view.isUserInteractionEnabled = prevUserInteractionEnabled
            })
        )

        yield* Effect.forkScoped(
          Stream.runForEach(changes, ({ recognizers }) =>
            Effect.sync(() => {
              reconcile(recognizers, false)
            })
          )
        )
      })
    )
)

/**
 * Shared helper for NitroUI `View`-backed wrappers (`View`, `Text`, `Image`, etc.).
 * Filters falsy entries and attaches `Gesture.Attach` via `.onMount(...)` only when
 * at least one recognizer is present, leaving `.onMount(...)` untouched otherwise.
 */
export function applyGestureRecognizers<Msg, B>(
  builder: B,
  recognizers: ReadonlyArray<RecognizerInput<Msg>> | undefined
): B {
  if (recognizers === undefined || recognizers.length === 0) {
    return builder
  }

  const specs: Array<GestureSpec> = []
  const handlers = new Map<string, (event: GestureEvent) => Msg | undefined>()

  let index = 0
  for (const entry of recognizers) {
    if (!entry) continue
    const spec = buildSpec(entry, index)
    index += 1
    specs.push(spec)
    handlers.set(spec.key, entry.handler)
  }

  if (specs.length === 0) {
    return builder
  }

  return (builder as any).onMount(
    Attach({ recognizers: specs }).pipe(
      Mount.map(({ key, event }) => {
        const handler = handlers.get(key)
        if (handler === undefined) return Component.noop
        const msg = handler(event)
        return msg === undefined ? Component.noop : msg
      })
    )
  ) as B
}
