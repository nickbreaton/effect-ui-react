# effect-ui-react

A React host for [Effect UI](https://ui.effect.website/). Write Effect UI, render React.

Take full advantage of the React ecosystem without your agents tripping over the rules and idiosyncrasies of hooks on every prompt.

**Note: Like Effect UI, this library is also still unstable.**

## Installation

```sh
npm install react effect effect-ui-react

# Browser rendering also requires React DOM
npm install react-dom
```

## Usage

Build components similar to Effect UI HTML, but targeting a React virtual DOM instead:

```ts
import { Effect, Layer, Schema } from "effect"
import { React } from "effect-ui-react"
import { ReactDomHost } from "effect-ui-react/dom"

const App = React.component({
  name: "App",
  model: Schema.Null,
  message: Schema.Never
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => h.h1.children("Hello, world!")
})

ReactDomHost.mount(App, {}, document.getElementById("root")!).pipe(
  Layer.launch,
  Effect.runFork
)
```

### Rendering a React component

Pass an imported React component to `h.el`, such as Base UI's `Button`:

```ts
import { Button } from "@base-ui/react/button"
import { Effect, Layer, Schema } from "effect"
import { React } from "effect-ui-react"
import { ReactDomHost } from "effect-ui-react/dom"

const App = React.component({
  name: "App",
  model: Schema.Null,
  message: Schema.Never
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => h.el(Button).children("Hello, world!")
})
```

### Passing Props

React does not differentiate attributes from props, so use `.props` for everything, on both intrinsic elements and React components:

```ts
view: (h) =>
  h.button
    .props({
      id: "hello",
      type: "button",
      className: "primary",
      style: { fontWeight: "bold" }
    })
    .children("Hello, world!")
```

### Sending Messages

Since React components do not differentiate props from events, the `h.event` adapter can be used to send messages:

```ts
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { React } from "effect-ui-react"

const Message = UiSchema.TaggedEnum({
  ClickedIncrement: {}
})

export const Counter = React.component({
  name: "Counter",
  model: Schema.Number,
  message: Message
}).make({
  init: () => 0,
  update: {
    ClickedIncrement: ($) => $.model + 1
  },
  view: (h, count) =>
    h.button
      .props({ onClick: h.event(Message.ClickedIncrement()) })
      .children(`Count: ${count}`)
})
```

### Component Composition

Effect UI component composition works as normal. The counter above can be included in a parent component:

```ts
import { Schema } from "effect"
import { React } from "effect-ui-react"
import { Counter } from "./Counter"

const App = React.component({
  name: "App",
  model: Schema.Null,
  message: Schema.Never
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => h.div.children(Counter(h, {}))
})
```

However, it's common within the React ecosystem for components to expose additional targets via [render props](https://react.dev/reference/react/cloneElement#passing-data-with-a-render-prop). The `h.render` helper can bridge that into Effect UI:

```ts
import { Button } from "@base-ui/react/button"
import { Schema } from "effect"
import { React } from "effect-ui-react"

const App = React.component({
  name: "App",
  model: Schema.Null,
  message: Schema.Never
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.el(Button)
      .props({
        nativeButton: false,
        render: h.render(h.a.props({ href: "/about" }))
      })
      .children("About")
})
```

Similarly, if a component prop is needed, the `h.component` utility can be used to pass an Effect UI component back as a React component:

```ts
import { Schema } from "effect"
import { React } from "effect-ui-react"
import { BrowserRouter, Route, Routes } from "react-router"
import { Counter } from "./Counter"

const App = React.component({
  name: "App",
  model: Schema.Null,
  message: Schema.Never
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.el(BrowserRouter).children(
      h.el(Routes).children(
        h.el(Route).props({ path: "/", Component: h.component(Counter) })
      )
    )
})
```

Under the hood, this is all still constructed as a React element tree, with Effect UI acting as an external state store.

### Refs

Create a typed ref with `Renderer.ref` and attach it with `.ref`. Use `ReactRefs.withRef` inside a command to access the mounted DOM element or imperative handle:

```ts
import { Input } from "@base-ui/react/input"
import { Schema } from "effect"
import { Command, Renderer } from "effect/ui"
import { React, ReactRefs } from "effect-ui-react"

const InputRef = Renderer.ref<HTMLInputElement>("Input")

const FocusInput = Command.make("FocusInput", {}, () =>
  ReactRefs.withRef(InputRef, (input) => input.focus())
)

const App = React.component({
  name: "App",
  model: Schema.Null,
  message: Schema.Never
}).make({
  init: ($) => $.set(null).run(FocusInput.make({}).pipe(Command.asNoop)),
  update: ($) => $.model,
  view: (h) => h.el(Input).ref(InputRef).props({ "aria-label": "Name" })
})
```

### Hooks Compatibility

Ideally, state is handled via Effect UI primitives. However, third-party libraries can still expose hooks in their APIs.

Wrap the hook in a small React component that passes its value to a render prop. Call the hook inside that React component, not inside the Effect UI view:

```ts
import { useDirection } from "@base-ui/react"
import { Schema } from "effect"
import { React } from "effect-ui-react"
import type { ReactNode } from "react"

function TextDirection(props: { children: (direction: "ltr" | "rtl") => ReactNode }) {
  return props.children(useDirection())
}

const App = React.component({
  name: "App",
  model: Schema.Null,
  message: Schema.Never
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.el(TextDirection).children((direction) =>
      h.p.props({ dir: direction }).children(
        direction === "ltr" ? "Left to right →" : "← Right to left"
      )
    )
})
```

### Embedding in React

Use `toReactComponent` (`ReactDomHost.toReactComponent` in the browser, or `ReactHost.toReactComponent` for other React renderers) to turn an Effect UI component into a regular React component.

Call `ReactDomHost.toReactComponent(Counter, layer)` once and render the returned component inside `<Suspense>` when the layer is asynchronous. Suspense retries use the returned component's identity to find its pending tree. If you render multiple instances of the same returned component concurrently, give each instance a stable, distinct ID through the `key` option.

```ts
const EmbeddedCounter = ReactDomHost.toReactComponent(Counter, layer, {
  key: (props) => props.id
})
```

React's element `key` still controls reconciliation. Change it to remount the instance.

Embedded components share their parent's `Layer.MemoMap`, so services are built once and released when the last mounted component using them unmounts.

#### Nested inside `mount`

When a `toReactComponent` is rendered inside an Effect UI tree mounted with `mount` (or inside another `toReactComponent`), even across plain React components in between, it automatically inherits the enclosing `Layer.MemoMap`. Passing the same `CartLayer` reference reuses the existing service instance instead of building a second one:

```tsx
import { Effect, Layer, Schema } from "effect"
import { React } from "effect-ui-react"
import { ReactDomHost } from "effect-ui-react/dom"
import { Suspense } from "react"
import { CartBadge, CartLayer } from "./Cart"

const EmbeddedCartBadge = ReactDomHost.toReactComponent(
  CartBadge,
  CartLayer
)

// Plain React component between the mounted root and the embedded component
function LegacyHeader() {
  return (
    <header>
      <Suspense fallback={<span>Loading…</span>}>
        <EmbeddedCartBadge />
      </Suspense>
    </header>
  )
}

const App = React.component({
  name: "App",
  model: Schema.Null,
  message: Schema.Never
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => h.div.children(h.el(LegacyHeader))
})

ReactDomHost.mount(App, {}, document.getElementById("root")!).pipe(
  Layer.provide(CartLayer),
  Layer.launch,
  Effect.runFork
)
```

#### Disparate embedded components with `ReactHost.Provider`

When an existing React app renders multiple independent `toReactComponent` islands in separate parts of the tree without an enclosing `mount`, wrap a shared ancestor in `ReactHost.Provider` so they share the same `Layer.MemoMap`:

```tsx
import { Suspense } from "react"
import { ReactHost } from "effect-ui-react"
import { ReactDomHost } from "effect-ui-react/dom"
import { CartBadge, CartDrawer, CartLayer } from "./Cart"

const EmbeddedCartBadge = ReactDomHost.toReactComponent(
  CartBadge,
  CartLayer
)

const EmbeddedCartDrawer = ReactDomHost.toReactComponent(
  CartDrawer,
  CartLayer
)

export function ExistingReactApp() {
  return (
    <ReactHost.Provider>
      <header>
        <Suspense fallback={<span>Loading…</span>}>
          <EmbeddedCartBadge />
        </Suspense>
      </header>
      <main>Existing React page</main>
      <aside>
        <Suspense fallback={<span>Loading…</span>}>
          <EmbeddedCartDrawer />
        </Suspense>
      </aside>
    </ReactHost.Provider>
  )
}
```

## Testing

- **Scene** — Test one component in isolation through its view without running its commands.
- **Story** — Unsupported.
- **Play** — Unsupported.
- **Test** — Render a component into a real or mocked DOM with `ReactDomTest`.

### ReactDomTest

Use `ReactDomTest.mount` to render the [counter above](#sending-messages). Use `act` to wait for React to commit updates after a click. When the test scope closes, the component unmounts and its container is removed.

```ts
import { ReactDomTest } from "effect-ui-react/dom/testing"
import { act } from "effect-ui-react/testing"
import { Counter } from "./Counter"

it.effect("increments the count on click", () =>
  Effect.gen(function*() {
    const { container } = yield* ReactDomTest.mount(Counter, {})
    expect(container.textContent).toBe("Count: 0")
    yield* act(() => container.querySelector("button")!.click())
    expect(container.textContent).toBe("Count: 1")
  }))
```

#### Testing Library

For convenience, `effect-ui-react/dom/testing/library` wraps [Testing Library](https://testing-library.com/) user actions and asynchronous queries in Effects. Install both optional peer dependencies to use these wrappers.

```sh
npm install --save-dev @testing-library/dom @testing-library/user-event
```

Use `yield*` for actions like `userEvent.click` and queries like `screen.findByRole`. Queries like `screen.getByRole` stay synchronous.

```ts
import { ReactDomTest } from "effect-ui-react/dom/testing"
import { screen, userEvent } from "effect-ui-react/dom/testing/library"
import { Counter } from "./Counter"

it.effect("increments the count on click", () =>
  Effect.gen(function*() {
    yield* ReactDomTest.mount(Counter, {})
    const button = screen.getByRole("button", { name: "Count: 0" })
    yield* userEvent.click(button)
    expect(button.textContent).toBe("Count: 1")
  }))
```

## API

### React.component and view helpers

- **`React.component`:** normal Effect UI components with a React vocabulary.
- **`h.el`:** imported React components with inferred props.
- **`h.event`:** fixed messages or callbacks mapping arguments to messages; supports default prevention. Return `undefined` to send nothing.
- **`React.event`:** `h.event` for a headless component's `parts`, taking the `p` helper first.
- **`h.render`:** element props and render callbacks. Function-as-child callbacks are adapted automatically.
- **`h.component`:** component props with stable wrapper identity and forwarded React props.

### Intrinsic elements

- **Shorthands:** `h.div`, `h.input`, `h.svg`, and other tags render intrinsic React elements. `h.el("div")` is the explicit form.
- **`.props()`:** accepts standard React props, including `className`, `htmlFor`, `style`, and event callbacks adapted with `h.event`.
- **`.children()`:** supplies text, elements, or Effect UI child components. Void elements such as `input` do not accept children.
- **`.key()` / `.ref()`:** identify an element and attach a ref.
- **Custom tags:** import `effect-ui-react/intrinsics` and augment its `IntrinsicElements` interface with your tag names and prop types. Add tags without children to `VoidIntrinsicElements`. The tags must be supported by your React renderer.

### Mounting and embedding

- **`mount`:** a scoped Layer; closing its scope unmounts the tree.
- **`mountEffect`:** a scoped Effect returning the mounted `Renderer.Root`.
- **`toReactComponent`:** turns an Effect UI component into a React component to embed in an existing React app.
- **`ReactHost.Provider`:** provides a shared `Layer.MemoMap` to disparate `toReactComponent` subtrees so shared layers are built once and ref-counted across their scopes.

### Refs

- **`ReactRefs.lookup`:** resolves a ref to an `Option` of its mounted target after Effect UI and React commit.
- **`ReactRefs.withRef`:** applies a callback when that target exists, returning an `Option` of its result.

Declare refs with `Renderer.ref`. Targets can be DOM elements or imperative handles; missing targets return `Option.none`.

### Browser APIs

Import `ReactDomCommand` from `effect-ui-react/dom` for focus, scrolling, measurement, and other element actions; it resolves React refs and waits for React to commit before accessing the DOM.

For browser utilities outside rendering, import directly from `effect/ui/html`, such as `HtmlKeyboard` for keyboard shortcuts.

### SSR and hydration

- **`ReactDomServer.renderToString`:** renders the first committed tree to HTML and closes its temporary scope. Import from `effect-ui-react/dom/server`.
- **`ReactDomHost.hydrate`:** a scoped Layer attaching to server-rendered markup.
- **`ReactDomHost.hydrateEffect`:** the scoped Effect form, returning the root.

### Advanced host integration

- **`ReactHost.mount` / `ReactHost.mountEffect`:** renderer-agnostic mounting into any React renderer via a `(element) => cleanup` callback.
- **`ReactHost.toReactComponent`:** wraps an Effect UI component as a React component so React manages its lifecycle.
- **`React.Host.afterCommit`:** waits for pending React commits before imperative work.
