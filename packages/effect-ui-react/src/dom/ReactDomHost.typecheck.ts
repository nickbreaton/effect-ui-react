// Compile-time checks run by `pnpm build`; this file is not imported by the app.
import { Layer, Schema } from "effect"
import { createElement } from "react"
import * as React from "../React"
import * as ReactDomHost from "./ReactDomHost"

function Optional(_props: { label?: string; onClick?: () => void }) {
  return null
}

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
  // React props are the component's props, or none when it takes none.
  const EmbeddedWidget = ReactDomHost.toReactComponent(Widget, () => "widget", Layer.empty)
  const EmbeddedLabeled = ReactDomHost.toReactComponent(Labeled, ({ label }) => label, Layer.empty)
  createElement(EmbeddedWidget)
  createElement(EmbeddedLabeled, { label: "Products" })
  // @ts-expect-error a component's required props are required in React too
  createElement(EmbeddedLabeled, {})
}
