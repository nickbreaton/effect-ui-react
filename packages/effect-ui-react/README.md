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

export const Message = UiSchema.TaggedEnum({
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

Start with [Story](#story) for update logic or [ReactDomScene](#reactdomscene) for one component's view. Both run without React or a DOM.

When you need React to render, use [ReactDomPlay](#reactdomplay) for built-in interactions and assertions or [ReactDomTest](#reactdomtest) to bring your own tools. Both run in a browser or a DOM environment such as `happy-dom`.

The examples use [`@effect/vitest`](https://www.npmjs.com/package/@effect/vitest) and the `Counter` from [Sending Messages](#sending-messages).

### Story

Use Effect UI's `Story` to send messages to `update` and check the resulting Model.

```ts
import { it } from "@effect/vitest"
import { Effect } from "effect"
import { Story } from "effect/ui/testing"
import { expect } from "vitest"
import { Counter, Message } from "./Counter"

it.effect("counts up", () =>
  Effect.gen(function*() {
    const story = yield* Story.make(Counter, {})
    story.send(Message.ClickedIncrement())
    expect(story.model).toBe(1)
  }))
```

### ReactDomScene

Interact with one component's view and check what it shows. Use `childEmit` to simulate an event from a child. A scene can find a React component with `ReactDomScene.component(Button)` and inspect the props you passed it without rendering it.

```ts
import { it } from "@effect/vitest"
import { Effect } from "effect"
import { ReactDomScene } from "effect-ui-react/dom/testing"
import { HtmlLocator } from "effect/ui/html/testing"
import { Counter } from "./Counter"

it.effect("counts clicks", () =>
  Effect.gen(function*() {
    const scene = yield* ReactDomScene.make(Counter, {})
    const button = HtmlLocator.role("button")
    scene.click(button)
    scene.expect(button).toHaveText("Count: 1")
  }))
```

### ReactDomPlay

Use a Play when your test depends on a Command running, a child rendering or a React component managing its own state. `TestHost.layer()` runs the component and its Commands.

Effect UI's `HtmlPlay` renders to a tree in memory. `ReactDomPlay` uses React DOM so React components can run effects and open portals.

```ts
import { it } from "@effect/vitest"
import { Effect } from "effect"
import { ReactDomPlay } from "effect-ui-react/dom/testing"
import { HtmlLocator } from "effect/ui/html/testing"
import { TestHost } from "effect/ui/testing"
import { Counter } from "./Counter"

it.effect("counts clicks", () =>
  Effect.gen(function*() {
    const play = yield* ReactDomPlay.make(Counter, {})
    const button = HtmlLocator.role("button")
    yield* play.click(button)
    yield* play.expect(button).toHaveText("Count: 1")
  }).pipe(Effect.provide(TestHost.layer())))
```

Like `HtmlPlay`, `play.type(field, "hello")` replaces the value in one input event. To test individual keystrokes, focus the field and use `play.press(key)`.

### ReactDomTest

Mount the component and pass its container to your own testing tools. This example checks for accessibility violations with [axe](https://github.com/dequelabs/axe-core).

```ts
import { it } from "@effect/vitest"
import axe from "axe-core"
import { Effect } from "effect"
import { ReactDomTest } from "effect-ui-react/dom/testing"
import { expect } from "vitest"
import { Counter } from "./Counter"

it.effect("has no violations reported by axe", () =>
  Effect.gen(function*() {
    const { container } = yield* ReactDomTest.mount(Counter, {})
    const results = yield* Effect.promise(() => axe.run(container))
    expect(results.violations).toEqual([])
  }))
```

With `ReactDomTest`, wrap interactions that update React in `act` from `effect-ui-react/testing`. `ReactDomPlay` does this for you.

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
