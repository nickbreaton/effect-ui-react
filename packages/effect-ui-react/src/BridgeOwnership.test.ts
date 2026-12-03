// @vitest-environment happy-dom
import "./dom/intrinsics"
import { Renderer, UiSchema } from "effect/ui"
import { Effect, Exit, Schema, Scope } from "effect"
import { act, createElement, type ComponentType, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import { expect, test } from "vitest"
import { React, ReactHost } from "./index"

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const flush = () => new Promise((resolve) => setTimeout(resolve, 10))

function ReactSlotHost(props: {
  readonly screen?: ComponentType<{}>
  readonly renderItem?: (id: string) => ReactNode
}) {
  return createElement(
    "div",
    { "data-react-slot": "true" },
    props.screen !== undefined ? createElement(props.screen) : null,
    props.renderItem !== undefined ? props.renderItem("row-1") : null
  )
}

test("user-defined shares owner preserves reads and $.send across h.component and h.render boundaries", async () => {
  const UserMsg = UiSchema.TaggedEnum({
    Renamed: { name: Schema.String }
  })

  const UserProvider = React.component({
    name: "UserProvider",
    props: Schema.Struct({
      initialName: Schema.String
    }),
    model: Schema.Struct({
      name: Schema.String
    }),
    message: UserMsg,
    shares: {
      value: ({ model }) => ({ name: model.name }),
      schema: Schema.Struct({ name: Schema.String }),
      receives: ["Renamed"]
    }
  }).make({
    init: ($) => ({ name: $.props.initialName }),
    update: {
      Renamed: ($, { name }) => $.evolve({ name: () => name })
    }
  })

  const RowReader = React.component({
    name: "RowReader",
    props: Schema.Struct({ id: Schema.String }),
    model: Schema.Null,
    message: Schema.Never,
    reads: { user: UserProvider }
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => h.span.attr("data-row", h.props.id).children(`row:${h.reads.user.name}`)
  })

  const ScreenMsg = UiSchema.TaggedEnum({
    ClickedRename: {}
  })

  const BridgedProfileScreen = React.component({
    name: "BridgedProfileScreen",
    model: Schema.Null,
    message: ScreenMsg,
    reads: { user: UserProvider }
  }).make({
    init: () => null,
    update: {
      ClickedRename: ($) => $.send(UserProvider, UserMsg.Renamed({ name: "Alice" }))
    },
    view: (h) =>
      h.div.children(
        h.span.attr("data-screen-user", "true").children(`screen:${h.reads.user.name}`),
        h.button
          .attr("data-rename-btn", "true")
          .props({ onClick: h.event(ScreenMsg.ClickedRename()) })
          .children("Rename"),
        h.el(ReactSlotHost).props({
          renderItem: h.render((id: string) => RowReader(h, { props: { id } }))
        })
      )
  })

  const DirectBadge = React.component({
    name: "DirectBadge",
    model: Schema.Null,
    message: Schema.Never,
    reads: { user: UserProvider }
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => h.span.attr("data-direct-user", "true").children(`direct:${h.reads.user.name}`)
  })

  const App = React.component({
    name: "BridgeOwnershipApp",
    model: Schema.Null,
    message: Schema.Never
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      UserProvider(h, {
        props: { initialName: "Nick" },
        view: () =>
          h.div.children(
            DirectBadge(h, {}),
            h.el(ReactSlotHost).props({ screen: h.component(BridgedProfileScreen) })
          )
      })
  })

  const host = ReactHost.make()
  const scope = Effect.runSync(Scope.make())
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)

  try {
    await act(async () => {
      root.render(createElement(host.Root))
    })

    await act(async () => {
      await Effect.runPromise(
        Renderer.mount(App, {}, host.container).pipe(
          Effect.provide(host.layer),
          Effect.provideService(Scope.Scope, scope)
        )
      )
      await flush()
    })

    expect(container.querySelector("[data-direct-user='true']")?.textContent).toBe("direct:Nick")
    expect(container.querySelector("[data-screen-user='true']")?.textContent).toBe("screen:Nick")
    expect(container.querySelector("[data-row='row-1']")?.textContent).toBe("row:Nick")

    const button = container.querySelector("[data-rename-btn='true']") as HTMLButtonElement | null
    expect(button).not.toBeNull()

    await act(async () => {
      button!.click()
      await flush()
    })

    expect(container.querySelector("[data-direct-user='true']")?.textContent).toBe("direct:Alice")
    expect(container.querySelector("[data-screen-user='true']")?.textContent).toBe("screen:Alice")
    expect(container.querySelector("[data-row='row-1']")?.textContent).toBe("row:Alice")
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
      root.unmount()
    })
    container.remove()
  }
})

test("nested user-defined shares owner overrides its bridged subtree without affecting siblings", async () => {
  const TenantProvider = React.component({
    name: "TenantProvider",
    props: Schema.Struct({
      tenant: Schema.optional(Schema.String)
    }),
    model: Schema.Null,
    message: Schema.Never,
    shares: {
      value: ({ props, reads }) => props.tenant ?? reads.parent ?? "default",
      schema: Schema.String
    },
    reads: { parent: { owner: "self", optional: true } }
  }).make({
    init: () => null,
    update: ($) => $.model
  })

  const TenantLabel = React.component({
    name: "TenantLabel",
    props: Schema.Struct({ id: Schema.String }),
    model: Schema.Null,
    message: Schema.Never,
    reads: { tenant: TenantProvider }
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => h.span.attr("data-tenant", h.props.id).children(h.reads.tenant)
  })

  const InnerBridged = React.component({
    name: "InnerBridged",
    model: Schema.Null,
    message: Schema.Never,
    reads: { tenant: TenantProvider }
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => TenantLabel(h, { props: { id: "inner-bridged" } })
  })

  const OuterBridged = React.component({
    name: "OuterBridged",
    model: Schema.Null,
    message: Schema.Never,
    reads: { tenant: TenantProvider }
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => TenantLabel(h, { props: { id: "outer-bridged" } })
  })

  const App = React.component({
    name: "NestedTenantApp",
    model: Schema.Null,
    message: Schema.Never
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      TenantProvider(h, {
        props: { tenant: "acme" },
        view: () =>
          h.div.children(
            h.el(ReactSlotHost).props({ screen: h.component(OuterBridged) }),
            TenantProvider(h, {
              props: { tenant: "beta" },
              view: () => h.el(ReactSlotHost).props({ screen: h.component(InnerBridged) })
            })
          )
      })
  })

  const host = ReactHost.make()
  const scope = Effect.runSync(Scope.make())
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)

  try {
    await act(async () => {
      root.render(createElement(host.Root))
    })

    await act(async () => {
      await Effect.runPromise(
        Renderer.mount(App, {}, host.container).pipe(
          Effect.provide(host.layer),
          Effect.provideService(Scope.Scope, scope)
        )
      )
      await flush()
    })

    expect(container.querySelector("[data-tenant='outer-bridged']")?.textContent).toBe("acme")
    expect(container.querySelector("[data-tenant='inner-bridged']")?.textContent).toBe("beta")
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
      root.unmount()
    })
    container.remove()
  }
})
