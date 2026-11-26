# Effect UI → React → DOM

A tiny client-only experiment. Effect UI reconciles a tree of plain objects;
one React root converts each committed tree to React elements and owns the DOM.
There is no component registry and no React wrapper around each host node.

```sh
pnpm install
pnpm dev
```

Open the URL printed by Vite. `pnpm build` type-checks and builds; `pnpm test`
checks actual React DOM updates, hook state preservation, and host node moves.

## Read the code

- `src/package/index.ts`: public entry point for the reusable library code.
- `src/package/react-host.ts`: host operations and snapshot publication.
- `src/package/react-element.ts`: generic `h.react(Component, props)` builder.
- `src/package/render-view.ts`: internal pure-view conversion used by the builders.
- `src/package/convertible-builder.ts`: local builder extensions for `.toReactElement()`.
- `src/package/component.ts`: component constructor reusing the HTML vocabulary.
- `src/app.ts`: shared counter, provider, and composition of the demos.
- `src/components/`: full Effect UI components, each with its own model, message
  schema, init, update, and view. The calendar owns its selection, Mantine owns
  its progress, and the dialog owns its open state. The dialog receives the
  shared count through props and emits `IncrementRequested` to the app.
- `src/main.ts`: Effect UI mount, single React root, and teardown on Vite reload.

```ts
h.react(AnyReactComponent, { /* inferred component props */ })
  .children(h.p.children("An Effect UI child"))
```

Pass React callbacks and component references directly in the props object.
For render callbacks, return a builder's `.toReactElement()` result.
Use `.on("callbackProp", message)` to dispatch an Effect UI
message from a React callback; callback handlers receive the arguments as an array.
Callbacks needing return values should be passed directly in props.
Callback names and their argument tuples are inferred from the component's props.
Supplied props narrow discriminated unions, so `mode: "single"` gives DayPicker's
single-date callback type without app-side casts. Compile-time checks in
`src/package/react-element.typecheck.ts` run as part of `pnpm build`.
React component-local state survives Effect UI updates because host node IDs
become stable React keys.

The demo also imports [React DayPicker](https://daypicker.dev/start) directly.
Its `selected` prop comes from the Effect UI model, and `onSelect` dispatches a
`DateSelected` message through the generic `.on()` bridge. Select or clear a date
to see both sides update. Calendar integration and its stylesheet stay in the
demo; `src/package` has no dependency on DayPicker.

The [Radix UI dialog](https://www.radix-ui.com/primitives/docs/components/dialog)
example uses `h.react(Dialog.Root)` and its compound components directly, with
Effect UI controlling `open` through `onOpenChange`. Its portal, context, focus
management, and `asChild` trigger/close buttons run inside React.

The [Mantine](https://mantine.dev/core/slider/) example adds a styled card,
slider, progress bar, button, badges, and accordion. `MantineProvider` wraps the
application through `h.react` and its bundled CSS is imported in `src/main.ts`. The slider value
lives in the Effect UI model; its `label` render callback is passed as a normal
prop and uses `.toReactElement()` to return an Effect UI view as React content:

```ts
label: (value: number) => h.strong.children(`${value}% complete`).toReactElement()
```

`.toReactElement()` is available on this package's HTML/SVG and `h.react` builders,
including chained and shorthand forms. Its conversion helper is internal to the
library. Upstream Effect UI builders and prototypes are not modified.

Converted content can include text, holes, arrays, element builders, and ordinary React
components declared with `h.react`. Conversion uses the same element rendering as the
host, without mounting another Effect UI root. Keys are preserved. Effect UI
child components, slot outlets, `.on` handlers, headless parts, refs, and `onMount`
are rejected explicitly because there is no owning runtime for this content.
React callback props remain ordinary functions and retain their return values.
The accordion keeps its own React state across model updates.
The demos are mounted as ordinary Effect UI children: `CalendarDemo(h, {})` and
`MantineDemo(h, {})`. Each instance has independent state and a runtime-managed
lifecycle. `DialogDemo` demonstrates props and `onEmit` for parent communication.
Mantine's polymorphic components are specialized at the call site (for example,
`h.react(Button<"button">, props)`) to retain their default element's prop types.
This is a TypeScript instantiation expression, with no runtime wrapper or custom
renderer mapping. The library code has no Mantine dependency.

All source files use `.ts`, and JSX is disabled in `tsconfig.json`. Application
code uses Effect UI builders exclusively; React `createElement` belongs inside
the library and its test fixtures. `renderer.renderInto(element)` mounts the
React root and returns an unmount function, keeping React element creation out
of application startup as well.

## Deliberately limited

This proves the rendering path, not full HTML-host compatibility. It reuses the
HTML vocabulary with a prototype host type instead of claiming to provide the
browser host's imperative services. It handles text, attributes (`class` and
`for` translated), properties, children, and basic HTML clicks. Click handlers
receive an empty payload; richer HTML event payloads, full HTML/SVG property
normalization, controlled inputs, DOM refs/commands, Effect UI mount callbacks,
stateful Effect UI components inside render callbacks, SSR, and hydration are not implemented.
The root is client-only and reconverts the full tree at each commit.

Effect UI is not published on npm yet. Its snapshot dependency is pinned to
upstream commit `22128c656d2aa86ced33a2d28abe1e226de52bad`, with compatible
Effect 4.1.7. The lockfile pins the rest.
