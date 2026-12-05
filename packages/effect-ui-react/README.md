# effect-ui-react

A React host for [Effect UI](https://ui.effect.website/). Write Effect UI, render React.

Take full advantage of the React ecosystem without your agents tripping over the rules and idiosyncrasies of hooks on every prompt.

**Note: This library is still experimental.**

## Installation

```sh
npm install effect-ui-react effect@~4.2.0 react@^19.3.0
# Browser rendering and SSR also require React DOM:
npm install react-dom@^19.3.0
```

React and Effect are peer dependencies. React DOM is an optional peer, needed only
for `effect-ui-react/dom` and `effect-ui-react/dom/server`.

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

## API

### React.component and view helpers

- **`React.component`:** normal Effect UI components with a React vocabulary.
- **`h.el`:** imported React components with inferred props.
- **`h.event`:** fixed messages or callbacks mapping arguments to messages; supports default prevention. Return `undefined` to send nothing.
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
- **`make`:** starts a tree for embedding in React. Returns `Component`, a `root` Promise, and asynchronous `dispose`.

The returned `Component` uses Suspense while mounting and error boundaries for mounting failures. Every rendered instance shares one Effect tree. Call `make` outside rendering and call `dispose` when its owner ends; React unmounting alone does not dispose it.

`ReactHost` is renderer-agnostic; its mounting functions take a host instance. `ReactDomHost` adds browser services and takes a DOM container. Both accept application props and mount options: `key`, `fallback`, `query`, `head`, and `onEmit`. `make` takes a service Layer instead of a container.

### Refs

- **`ReactRefs.lookup`:** resolves a ref to an `Option` of its mounted target after Effect UI and React commit.
- **`ReactRefs.withRef`:** applies a callback when that target exists, returning an `Option` of its result.

Declare refs with `Renderer.ref`. Targets can be DOM elements or imperative handles; missing targets return `Option.none`.

### Browser APIs

Import these from `effect-ui-react/dom`:

- **`ReactDomCommand`:** focus, scrolling, measurement, and other DOM actions.
- **`ReactDomSubscription`:** browser events, media queries, visibility, and connectivity.
- **`ReactDomKeyboard`:** keyboard helpers.
- **`ReactDomRouter`:** Effect UI browser routing, separate from React Router.
- **`ReactDomHead`:** document head entries.
- **`ReactDomFiles` / `ReactDomImages`:** files and image loading.
- **`ReactDomScheduler`:** browser scheduling.

These expose the corresponding Effect UI browser facilities for the React host.

### SSR and hydration

- **`ReactDomServer.renderToString`:** renders the first committed tree to HTML and closes its temporary scope. Import from `effect-ui-react/dom/server`.
- **`ReactDomHost.hydrate`:** a scoped Layer attaching to server-rendered markup.
- **`ReactDomHost.hydrateEffect`:** the scoped Effect form, returning the root.

Match initial component output and props on both sides. Provide services separately; server Models and resources are not transferred to the client.

### Advanced host integration

- **`ReactHost.makeHost`:** creates a host with a React `Root`, virtual `container`, and renderer `layer` for manual mounting.
- **`ReactDomHost.makeHost`:** adds browser services and `renderInto` / `hydrateInto`. Manage both React unmounting and the Effect scope.
- **`React.Host.afterCommit`:** waits for pending React commits before imperative work.

Host options include `onBeforeDispatch`, `onAfterCommit`, `head`, and `controlled`; DOM hosts also accept `document`.

## Package preparation

From the repository root:

```sh
pnpm --filter effect-ui-react check
pnpm --filter effect-ui-react test
pnpm pack:react
```

`pack:react` builds and creates `dist/effect-ui-react-<version>.tgz` locally; it does
not publish. The archive contains compiled ESM, TypeScript declarations, the
README and the MIT license. Tests and typecheck fixtures are excluded.

Workspace exports target source files for development. Use **pnpm** to pack or
publish: `publishConfig.exports` switches the archive's exports to compiled
files, including the separate DOM and server entry points. `prepack` rebuilds
the package, and `prepublishOnly` runs typechecking and unit tests.
