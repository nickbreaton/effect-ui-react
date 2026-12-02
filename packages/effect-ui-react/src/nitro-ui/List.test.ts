// @vitest-environment happy-dom
import { Renderer, UiSchema } from "effect/ui"
import { Effect, Exit, Schema, Scope } from "effect"
import { act, createElement, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import { expect, test, vi } from "vitest"
import { React, ReactHost } from "../index"

interface MockListItem<Types> {
  readonly key: string
  readonly type: keyof Types & string
  readonly data: Types[keyof Types & string]
}

class MockListDataSource<Types> {
  items: ReadonlyArray<MockListItem<Types>> = []

  replaceData(items: ReadonlyArray<MockListItem<Types>>) {
    this.items = items
  }
}

vi.mock("nitro-ui-renderer", () => {
  const MockNitroView = ({ children }: { readonly children?: ReactNode }) =>
    createElement("div", { "data-nitro-view": "true" }, children)

  const MockNitroList = <Types,>({
    dataSource,
    renderers,
    contentPadding
  }: {
    readonly dataSource: MockListDataSource<Types>
    readonly renderers: Record<string, (info: { item: unknown; index: number }) => ReactNode>
    readonly contentPadding?: Record<string, number>
  }) =>
    createElement(
      "div",
      {
        "data-nitro-list": "true",
        "data-padding": contentPadding ? JSON.stringify(contentPadding) : undefined
      },
      dataSource.items.map((item, index) =>
        createElement(
          "div",
          { key: `${item.type}:${item.key}`, "data-row-type": item.type },
          renderers[item.type]({ item, index })
        )
      )
    )

  return {
    View: MockNitroView,
    List: MockNitroList,
    ListDataSource: MockListDataSource,
    createListDataSource: <Types,>() => new MockListDataSource<Types>()
  }
})

vi.mock("nitro-ui-navigation", () => ({
  NavigationContainer: () => null,
  createStackNavigator: () => ({ Navigator: () => null, Screen: () => null })
}))

const { List, View, createListDataSource } = await import("./index")

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const flush = () => new Promise((resolve) => setTimeout(resolve, 10))

test("nitro-ui List bridges Effect UI child components, elements, static renderers, and builder chaining without h.render", async () => {
  const RowEvents = UiSchema.TaggedEnum({
    Selected: { id: Schema.String }
  })
  const RowMsg = UiSchema.TaggedEnum({
    Clicked: {}
  })

  const Row = React.component({
    name: "TestRow",
    props: Schema.Struct({
      id: Schema.String,
      title: Schema.String,
      prefix: Schema.String
    }),
    model: Schema.Struct({}),
    message: RowMsg,
    events: RowEvents
  }).make({
    init: () => ({}),
    update: {
      Clicked: ($) => $.emit(RowEvents.Selected({ id: $.props.id }))
    },
    view: (h) =>
      View(h).children(
        h.button
          .props({
            type: "button",
            "data-row-button": h.props.id,
            onClick: h.event(RowMsg.Clicked())
          })
          .children(`${h.props.prefix}:${h.props.title}`)
      )
  })

  type Rows = {
    readonly header: { readonly label: string }
    readonly item: { readonly id: string; readonly title: string }
    readonly divider: undefined
  }

  const dataSource = createListDataSource<Rows>()
  dataSource.replaceData([
    { key: "h1", type: "header", data: { label: "Posts" } },
    { key: "1", type: "item", data: { id: "1", title: "Alpha" } },
    { key: "d1", type: "divider", data: undefined },
    { key: "2", type: "item", data: { id: "2", title: "Beta" } }
  ])

  const ScreenMsg = UiSchema.TaggedEnum({
    Picked: { id: Schema.String },
    HeaderClicked: { label: Schema.String }
  })

  const Screen = React.component({
    name: "ListScreen",
    model: Schema.Struct({
      selected: Schema.String,
      prefix: Schema.String
    }),
    message: ScreenMsg
  }).make({
    init: () => ({ selected: "none", prefix: "v1" }),
    update: {
      Picked: ($, { id }) => $.evolve({ selected: () => id }),
      HeaderClicked: ($) => $.evolve({ prefix: () => "v2" })
    },
    view: (h, model) =>
      View(h).children(
        h.div.props({ "data-selected": "true" }).children(model.selected),
        List(h, {
          props: {
            dataSource,
            contentPadding: { top: 44, bottom: 20 }
          },
          renderers: {
            header: ({ item }) =>
              View(h).children(
                h.button
                  .props({
                    type: "button",
                    "data-header-button": "true",
                    onClick: h.event(() => ScreenMsg.HeaderClicked({ label: item.data.label }))
                  })
                  .children(item.data.label)
              ),
            item: ({ item }) =>
              Row(h, {
                props: {
                  id: item.data.id,
                  title: item.data.title,
                  prefix: model.prefix
                },
                onEmit: {
                  Selected: ({ id }) => ScreenMsg.Picked({ id })
                }
              }),
            divider: View(h).children("---")
          }
        }).key("main-list")
      )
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
        Renderer.mount(Screen, {}, host.container).pipe(
          Effect.provide(host.layer),
          Effect.provideService(Scope.Scope, scope)
        )
      )
      await flush()
    })

    const listEl = container.querySelector("[data-nitro-list='true']")
    expect(listEl?.getAttribute("data-padding")).toBe(JSON.stringify({ top: 44, bottom: 20 }))
    expect(container.querySelector("[data-row-type='divider']")?.textContent).toBe("---")
    expect(container.querySelector("[data-row-button='1']")?.textContent).toBe("v1:Alpha")
    expect(container.querySelector("[data-row-button='2']")?.textContent).toBe("v1:Beta")
    expect(container.querySelector("[data-selected='true']")?.textContent).toBe("none")

    // Emit from Effect UI child component inside List renderer
    await act(async () => {
      ;(container.querySelector("[data-row-button='2']") as HTMLButtonElement).click()
      await flush()
    })
    expect(container.querySelector("[data-selected='true']")?.textContent).toBe("2")

    // Dispatch from direct element renderer and verify parent state flows back into child rows
    await act(async () => {
      ;(container.querySelector("[data-header-button='true']") as HTMLButtonElement).click()
      await flush()
    })
    expect(container.querySelector("[data-row-button='1']")?.textContent).toBe("v2:Alpha")
    expect(container.querySelector("[data-row-button='2']")?.textContent).toBe("v2:Beta")
  } finally {
    await act(async () => {
      root.unmount()
    })
    await Effect.runPromise(Scope.close(scope, Exit.void))
    container.remove()
  }
})
