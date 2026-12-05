# effect-ui-react

A React host for [Effect UI](https://ui.effect.website/). Write Effect UI, render as React.

Take full advantage of the React ecosystem without your agents tripping over the rules and idiosyncrasies of hooks on every prompt.

**Note: This library is still experimental.**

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
