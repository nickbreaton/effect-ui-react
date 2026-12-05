// @vitest-environment happy-dom
import { Renderer, UiSchema } from "effect/ui"
import { Context, Effect, Exit, Layer, Predicate, Schema, Scope } from "effect"
import { act, Children, createElement, isValidElement, type ComponentType, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import { expect, test, vi } from "vitest"
import { React, ReactHost } from "effect-ui-react"
// Loads the DOM intrinsics (`h.div`, `h.button`, ...) these fixtures render in happy-dom.
import type {} from "effect-ui-react/dom"

vi.mock("nitro-ui-navigation", () => {
  const MockNavigationContainer = ({ children }: { readonly children?: ReactNode }) =>
    createElement("div", { "data-nav-container": "true" }, children)

  const createMockStackNavigator = () => {
    const Screen = (_props: {
      readonly name: string
      readonly component: ComponentType<any>
      readonly options?: { readonly title?: string }
    }) => null

    const Navigator = ({
      initialRouteName,
      children
    }: {
      readonly initialRouteName?: string
      readonly children?: ReactNode
    }) => {
      const screenEls = Children.toArray(children).filter(isValidElement)
      const active =
        screenEls.find((el) => (el.props as { name?: string }).name === initialRouteName) ??
        screenEls[0]
      if (!active) return null
      const props = active.props as {
        name: string
        component: ComponentType<any>
        options?: { title?: string }
      }
      const ScreenComp = props.component
      return createElement(
        "div",
        {
          "data-stack-navigator": "true",
          "data-route": props.name,
          "data-title": props.options?.title
        },
        createElement(ScreenComp, {
          route: { name: props.name, params: undefined },
          navigation: { push: () => {} }
        })
      )
    }

    return { Navigator, Screen }
  }

  return {
    NavigationContainer: MockNavigationContainer,
    createStackNavigator: createMockStackNavigator
  }
})

const { createStackNavigator, NavigationContainer } = await import("./navigation")

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const flush = () => new Promise((resolve) => setTimeout(resolve, 10))

test("NavigationContainer and createStackNavigator bridge Effect UI screens without h.component", async () => {
  class Greeting extends Context.Service<Greeting, { readonly text: string }>()("TestGreeting") {}

  const HomeMsg = UiSchema.TaggedEnum({ Clicked: {} })

  const HomeScreen = React.component({
    name: "HomeScreen",
    props: Schema.Struct({
      navigation: Schema.declare(
        (input): input is { readonly push: (...args: ReadonlyArray<unknown>) => void } =>
          Predicate.hasProperty(input, "push") && Predicate.isFunction(input.push)
      )
    }),
    model: Schema.Struct({ count: Schema.Number }),
    message: HomeMsg
  }).make({
    init: () => ({ count: 0 }),
    update: {
      Clicked: ($) => $.evolve({ count: (n) => n + 1 })
    },
    view: (h, model) =>
      h.button
        .props({
          type: "button",
          "data-home-button": "true",
          onClick: h.event(HomeMsg.Clicked())
        })
        .children(`count:${model.count}`)
  })

  type Routes = {
    Home: undefined
    Details: { id: number }
  }

  const Stack = createStackNavigator<Routes>()

  const App = React.component({
    name: "NavApp",
    model: Schema.Struct({}),
    message: Schema.Never
  }).make({
    init: () => ({}),
    update: {},
    view: (h) =>
      NavigationContainer(h).children(
        Stack.Navigator(h, { props: { initialRouteName: "Home" } }).children(
          Stack.Screen(h, {
            props: {
              name: "Home",
              component: HomeScreen,
              options: { title: "Effect Home" }
            }
          })
        )
      )
  })

  const host = ReactHost.makeHost()
  const scope = Effect.runSync(Scope.make())
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)

  try {
    await act(async () => {
      root.render(createElement(host.Root))
    })

    await act(async () => {
      const ctx = await Effect.runPromise(
        Layer.build(Layer.merge(host.layer, Layer.succeed(Greeting, { text: "hi" }))).pipe(
          Scope.provide(scope)
        )
      )
      host.setContext(ctx)
      await Effect.runPromise(
        Renderer.mount(App, {}, host.container).pipe(
          Effect.provide(ctx),
          Effect.provideService(Scope.Scope, scope)
        )
      )
      await flush()
    })

    const nav = container.querySelector("[data-stack-navigator='true']")
    expect(nav?.getAttribute("data-route")).toBe("Home")
    expect(nav?.getAttribute("data-title")).toBe("Effect Home")

    const button = container.querySelector("[data-home-button='true']") as HTMLButtonElement
    expect(button.textContent).toBe("count:0")

    await act(async () => {
      button.click()
      await flush()
    })
    expect(button.textContent).toBe("count:1")
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
      root.unmount()
    })
    container.remove()
  }
})
