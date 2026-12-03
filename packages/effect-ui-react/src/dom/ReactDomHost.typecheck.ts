// Compile-time checks run by `pnpm build`; this file is not imported by the app.
import { Schema } from "effect"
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
