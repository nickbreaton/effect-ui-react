// @vitest-environment happy-dom
import { Input } from "@base-ui/react/input"
import { Command, Renderer, UiSchema } from "effect/ui"
import { HtmlCommand } from "effect/ui/html"
import { Effect, Exit, Layer, Option, Schema, Scope } from "effect"
import { StrictMode, act, createElement } from "react"
import { createRoot } from "react-dom/client"
import { expect, test, vi } from "vitest"
import { React } from "../index"
import { ReactDomCommand, ReactDomHost } from "./index"

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const flush = () => new Promise((resolve) => setTimeout(resolve, 10))

async function clickElement(target: HTMLElement, isReact: boolean) {
  const run = async () => {
    target.click()
    await flush()
  }
  if (isReact) await act(run)
  else await run()
}

test("HtmlCommand refs work on HTML elements, React components, keyed lists, and missing refs", async () => {
  const HtmlInput = Renderer.ref<HTMLInputElement>("HtmlInput")
  const ReactInput = Renderer.ref<HTMLInputElement>("ReactInput")
  const FormRef = Renderer.ref<HTMLFormElement>("FormRef")
  const RowButton = Renderer.ref<HTMLButtonElement>("RowButton")
  const MissingEl = Renderer.ref<HTMLDivElement>("MissingEl")

  const Msg = UiSchema.TaggedEnum({
    FocusReact: {},
    BlurReact: {},
    SelectHtml: {},
    FocusRow: { id: Schema.String },
    MeasureHtml: {},
    Measured: { width: Schema.Number, height: Schema.Number },
    RequestSubmit: {},
    SubmittedForm: {},
    FocusMissing: {},
    FocusMissingResult: { found: Schema.Boolean }
  })

  const RefApp = React.component({
    name: "RefApp",
    model: Schema.Struct({
      width: Schema.Number,
      height: Schema.Number,
      submits: Schema.Number,
      missingFound: Schema.optional(Schema.Boolean)
    }),
    message: Msg
  }).make({
    init: () => ({ width: 0, height: 0, submits: 0, missingFound: undefined }),
    update: {
      FocusReact: ($) => $.run(ReactDomCommand.Focus.make({ ref: ReactInput }).pipe(Command.asNoop)),
      BlurReact: ($) => $.run(ReactDomCommand.Blur.make({ ref: ReactInput }).pipe(Command.asNoop)),
      SelectHtml: ($) =>
        $.run(ReactDomCommand.Select.make({ ref: HtmlInput, options: { start: 1, end: 4 } }).pipe(Command.asNoop)),
      FocusRow: ($, { id }) => $.run(ReactDomCommand.Focus.make({ ref: RowButton.at(id) }).pipe(Command.asNoop)),
      MeasureHtml: ($) =>
        $.run(
          ReactDomCommand.measure(HtmlInput, (rect) =>
            Option.match(rect, {
              onNone: () => Msg.Measured({ width: -1, height: -1 }),
              onSome: (r) => Msg.Measured({ width: r.width, height: r.height })
            })
          )
        ),
      Measured: ($, { width, height }) => $.evolve({ width: () => width, height: () => height }),
      RequestSubmit: ($) => $.run(ReactDomCommand.RequestSubmit.make({ ref: FormRef }).pipe(Command.asNoop)),
      SubmittedForm: ($) => $.evolve({ submits: (n) => n + 1 }),
      FocusMissing: ($) =>
        $.run(ReactDomCommand.focus(MissingEl, ({ found }) => Msg.FocusMissingResult({ found }))),
      FocusMissingResult: ($, { found }) => $.evolve({ missingFound: () => found })
    },
    view: (h, model) =>
      h.div(
        h.form
          .ref(FormRef)
          .props({ onSubmit: h.event(Msg.SubmittedForm(), { preventDefault: true }) })
          .children(
            h.input.ref(HtmlInput).props({
              "data-id": "html-input",
              readOnly: true,
              value: "abcdef"
            })
          ),
        h.el(Input).ref(ReactInput).props({
          type: "text",
          readOnly: true,
          value: "react-value",
          id: "react-input"
        }),
        ...["one", "two"].map((id) =>
          h.button.key(id).ref(RowButton.at(id)).props({ "data-row": id }).children(id)
        ),
        h.button.props({ "data-action": "focus-react", onClick: h.event(Msg.FocusReact()) }).children("Focus React"),
        h.button.props({ "data-action": "blur-react", onClick: h.event(Msg.BlurReact()) }).children("Blur React"),
        h.button.props({ "data-action": "select-html", onClick: h.event(Msg.SelectHtml()) }).children("Select HTML"),
        h.button.props({ "data-action": "focus-row-two", onClick: h.event(Msg.FocusRow({ id: "two" })) }).children("Focus Row 2"),
        h.button.props({ "data-action": "measure", onClick: h.event(Msg.MeasureHtml()) }).children("Measure"),
        h.button.props({ "data-action": "request-submit", onClick: h.event(Msg.RequestSubmit()) }).children("Request Submit"),
        h.button.props({ "data-action": "missing", onClick: h.event(Msg.FocusMissing()) }).children("Missing"),
        h.span
          .props({ "data-status": "true" })
          .children(`${model.width}x${model.height}:${model.submits}:${String(model.missingFound)}`)
      )
  })

  const rectSpy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    x: 10,
    y: 20,
    width: 120,
    height: 40,
    top: 20,
    right: 130,
    bottom: 60,
    left: 10,
    toJSON: () => ({})
  })

  const renderer = ReactDomHost.makeHost()
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = Layer.effectDiscard(
    Effect.gen(function*() {
      yield* Renderer.mount(RefApp, {}, renderer.container).pipe(
        Effect.provide(renderer.layer)
      )
      const unmount = renderer.renderInto(element)
      yield* Effect.addFinalizer(() => Effect.sync(unmount))
    })
  )

  try {
    await act(async () => {
      await Effect.runPromise(Layer.buildWithScope(layer, scope))
      await flush()
    })

    const htmlInput = element.querySelector<HTMLInputElement>('[data-id="html-input"]')!
    const reactInput = element.querySelector<HTMLInputElement>("#react-input")!
    const rowTwo = element.querySelector<HTMLButtonElement>('[data-row="two"]')!

    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="focus-react"]')!, true)
    expect(document.activeElement).toBe(reactInput)

    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="blur-react"]')!, true)
    expect(document.activeElement).not.toBe(reactInput)

    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="select-html"]')!, true)
    expect(htmlInput.selectionStart).toBe(1)
    expect(htmlInput.selectionEnd).toBe(4)

    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="focus-row-two"]')!, true)
    expect(document.activeElement).toBe(rowTwo)

    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="measure"]')!, true)
    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="request-submit"]')!, true)
    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="missing"]')!, true)
    expect(element.querySelector('[data-status="true"]')?.textContent).toBe("120x40:1:false")
  } finally {
    rectSpy.mockRestore()
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("ReactDomCommand.focus focuses a newly mounted element in the same update, including under StrictMode", async () => {
  const RevealInput = Renderer.ref<HTMLInputElement>("RevealInput")
  const Msg = UiSchema.TaggedEnum({ Open: {} })

  const RevealApp = React.component({
    name: "RevealApp",
    model: Schema.Struct({ open: Schema.Boolean }),
    message: Msg
  }).make({
    init: () => ({ open: false }),
    update: {
      Open: ($) =>
        $.evolve({ open: () => true }).run(
          ReactDomCommand.Focus.make({ ref: RevealInput }).pipe(Command.asNoop)
        )
    },
    view: (h, model) =>
      h.div(
        h.button.props({ "data-open": "true", onClick: h.event(Msg.Open()) }).children("Open"),
        model.open && h.el(Input).ref(RevealInput).props({ type: "text", defaultValue: "" })
      )
  })

  const renderer = ReactDomHost.makeHost()
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = Layer.effectDiscard(
    Effect.gen(function*() {
      yield* Renderer.mount(RevealApp, {}, renderer.container).pipe(
        Effect.provide(renderer.layer)
      )
      const root = createRoot(element)
      root.render(createElement(StrictMode, null, createElement(renderer.Root)))
      yield* Effect.addFinalizer(() => Effect.sync(() => root.unmount()))
    })
  )

  try {
    await act(async () => {
      await Effect.runPromise(Layer.buildWithScope(layer, scope))
      await flush()
    })

    expect(element.querySelector("input")).toBeNull()
    await clickElement(element.querySelector<HTMLButtonElement>('[data-open="true"]')!, true)
    const revealed = element.querySelector<HTMLInputElement>("input")!
    expect(revealed).not.toBeNull()
    expect(document.activeElement).toBe(revealed)
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("ReactDomCommand.measure works on a newly mounted element in the same update", async () => {
  const Panel = Renderer.ref<HTMLDivElement>("Panel")
  const Msg = UiSchema.TaggedEnum({
    Open: {},
    Measured: { width: Schema.Number, height: Schema.Number }
  })

  const MeasureNewApp = React.component({
    name: "MeasureNewApp",
    model: Schema.Struct({ open: Schema.Boolean, width: Schema.Number, height: Schema.Number }),
    message: Msg
  }).make({
    init: () => ({ open: false, width: 0, height: 0 }),
    update: {
      Open: ($) =>
        $.evolve({ open: () => true }).run(
          ReactDomCommand.measure(Panel, (rect) =>
            Option.match(rect, {
              onNone: () => Msg.Measured({ width: -1, height: -1 }),
              onSome: (r) => Msg.Measured({ width: r.width, height: r.height })
            })
          )
        ),
      Measured: ($, { width, height }) => $.evolve({ width: () => width, height: () => height })
    },
    view: (h, model) =>
      h.div(
        h.button.props({ "data-open": "true", onClick: h.event(Msg.Open()) }).children("Open"),
        model.open && h.div.ref(Panel).children("Popover"),
        h.span.props({ "data-size": "true" }).children(`${model.width}x${model.height}`)
      )
  })

  const rectSpy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    x: 0,
    y: 0,
    width: 120,
    height: 40,
    top: 0,
    right: 120,
    bottom: 40,
    left: 0,
    toJSON: () => ({})
  })

  const renderer = ReactDomHost.makeHost()
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = Layer.effectDiscard(
    Effect.gen(function*() {
      yield* Renderer.mount(MeasureNewApp, {}, renderer.container).pipe(
        Effect.provide(renderer.layer)
      )
      const unmount = renderer.renderInto(element)
      yield* Effect.addFinalizer(() => Effect.sync(unmount))
    })
  )

  try {
    await act(async () => {
      await Effect.runPromise(Layer.buildWithScope(layer, scope))
      await flush()
    })

    await clickElement(element.querySelector<HTMLButtonElement>('[data-open="true"]')!, true)
    expect(element.querySelector('[data-size="true"]')?.textContent).toBe("120x40")
  } finally {
    rectSpy.mockRestore()
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("updating props and running ReactDomCommand.Select on an already-mounted input in the same update", async () => {
  const EmailInput = Renderer.ref<HTMLInputElement>("EmailInput")
  const Msg = UiSchema.TaggedEnum({
    PopulateAndSelect: {},
    Changed: { value: Schema.String }
  })

  const UpdateAndSelectApp = React.component({
    name: "UpdateAndSelectApp",
    model: Schema.Struct({ text: Schema.String }),
    message: Msg
  }).make({
    init: () => ({ text: "" }),
    update: {
      PopulateAndSelect: ($) =>
        $.evolve({ text: () => "hello world" }).run(
          ReactDomCommand.Select.make({ ref: EmailInput }).pipe(Command.asNoop)
        ),
      Changed: ($, { value }) => $.evolve({ text: () => value })
    },
    view: (h, model) =>
      h.div(
        h.input.ref(EmailInput).props({
          "data-id": "email",
          value: model.text,
          onChange: h.event((event) => Msg.Changed({ value: event.currentTarget.value }))
        }),
        h.button
          .props({
            "data-action": "select",
            onClick: h.event(Msg.PopulateAndSelect())
          })
          .children("Populate")
      )
  })

  const renderer = ReactDomHost.makeHost()
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = Layer.effectDiscard(
    Effect.gen(function*() {
      yield* Renderer.mount(UpdateAndSelectApp, {}, renderer.container).pipe(
        Effect.provide(renderer.layer)
      )
      const unmount = renderer.renderInto(element)
      yield* Effect.addFinalizer(() => Effect.sync(unmount))
    })
  )

  try {
    await act(async () => {
      await Effect.runPromise(Layer.buildWithScope(layer, scope))
      await flush()
    })

    const input = element.querySelector<HTMLInputElement>('[data-id="email"]')!
    await clickElement(element.querySelector<HTMLButtonElement>('[data-action="select"]')!, true)
    expect(input.value).toBe("hello world")
    expect(input.selectionStart).toBe(0)
    expect(input.selectionEnd).toBe("hello world".length)
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("HtmlCommand.waitForPaint sends its message once the browser has painted", async () => {
  const Msg = UiSchema.TaggedEnum({ Opened: {}, Painted: {} })
  const PaintApp = React.component({
    name: "PaintApp",
    model: Schema.Literals(["closed", "opening", "open"]),
    message: Msg
  }).make({
    init: () => "closed" as const,
    update: {
      Opened: ($) => $.set("opening").run(HtmlCommand.waitForPaint(() => Msg.Painted())),
      Painted: ($) => $.set("open")
    },
    view: (h, state) =>
      h.div(
        h.button.props({ "data-open": "true", onClick: h.event(Msg.Opened()) }).children("Open"),
        h.span.props({ "data-state": "true" }).children(state)
      )
  })

  const frames = vi.spyOn(globalThis, "requestAnimationFrame")
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)
  try {
    await act(async () => {
      await Effect.runPromise(ReactDomHost.mountEffect(PaintApp, {}, element).pipe(Scope.provide(scope)))
      await flush()
    })
    const before = frames.mock.calls.length
    await clickElement(element.querySelector<HTMLButtonElement>('[data-open="true"]')!, true)
    await act(flush)
    expect(element.querySelector('[data-state="true"]')?.textContent).toBe("open")
    expect(frames.mock.calls.length - before).toBeGreaterThanOrEqual(2)
  } finally {
    frames.mockRestore()
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})
