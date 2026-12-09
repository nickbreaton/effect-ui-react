// Compile-time checks run by `pnpm build`; this file is not imported by the app.
import { Context, Effect, Layer, Schema } from "effect"
import { Command, UiSchema } from "effect/ui"
import { createElement } from "react"
import * as React from "../React"
import * as ReactHost from "../ReactHost"
import * as ReactDomHost from "./ReactDomHost"

function Optional(_props: { label?: string; onClick?: () => void }) {
  return null
}

class ReadGreeting extends Command.Service<ReadGreeting>()("typecheck/ReadGreeting", {
  args: {},
  success: Schema.String
}) {}
class Other extends Context.Service<Other, { readonly count: number }>()("typecheck/Other") {}

export function checkReactDomHostMount(container: HTMLElement) {
  // ReactDomHost mounts React.component directly.
  const Widget = React.component({
    name: "Widget",
    model: Schema.Void,
    message: Schema.Never
  }).make({
    init: () => undefined,
    update: {},
    view: (rh) =>
      rh.div
        .props({ className: "ok" })
        .children(
          "hi",
          rh.el("span").props({ className: "nested" }).children("ok"),
          rh.el(Optional).props({ label: "comp" })
        )
  })
  ReactDomHost.mount(Widget, {}, container)

  const Root = ReactHost.makeRoot()
  createElement(Root)
  ReactHost.mount(Widget, {}, Root)
  // @ts-expect-error arbitrary React components are not ReactHost roots
  ReactHost.mount(Widget, {}, Optional)
}

export function checkReactDomHostToReactComponent() {
  const Widget = React.component({ name: "Widget", model: Schema.Void, message: Schema.Never }).make({
    init: () => undefined,
    update: {},
    view: (h) => h.div
  })
  const Labeled = React.component({
    name: "Labeled",
    props: Schema.Struct({ label: Schema.String }),
    model: Schema.Void,
    message: Schema.Never
  }).make({
    init: () => undefined,
    update: {},
    view: (h) => h.span.children(h.props.label)
  })
  const Msg = UiSchema.TaggedEnum({ Loaded: { text: Schema.String } })
  const NeedsGreeting = React.component({
    name: "NeedsGreeting",
    model: Schema.String,
    message: Msg
  }).make({
    init: ($) => $.set("").run(Command.map(ReadGreeting.make({}), (text) => Msg.Loaded({ text }))),
    update: { Loaded: (_, { text }) => text },
    view: (h, text) => h.span.children(text)
  })

  // React props are the component's props, or none when it takes none.
  // `layer` is optional when the component has no service requirements.
  const EmbeddedWidget = ReactDomHost.toReactComponent(Widget, { key: () => "widget" })
  const EmbeddedLabeled = ReactDomHost.toReactComponent(Labeled, { key: ({ label }) => label })
  const EmbeddedWithLayer = ReactDomHost.toReactComponent(NeedsGreeting, {
    key: () => "greeting",
    layer: ReadGreeting.toLayer(Effect.succeed(() => Effect.succeed("hi")))
  })
  createElement(EmbeddedWidget)
  createElement(EmbeddedLabeled, { label: "Products" })
  createElement(EmbeddedWithLayer)
  // @ts-expect-error a component's required props are required in React too
  createElement(EmbeddedLabeled, {})
  // @ts-expect-error layer is required when the component needs services
  ReactDomHost.toReactComponent(NeedsGreeting, { key: () => "missing" })
  ReactDomHost.toReactComponent(NeedsGreeting, {
    key: () => "wrong",
    // @ts-expect-error layer must satisfy the component's service requirements
    layer: Layer.succeed(Other, { count: 1 })
  })
}
