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
- `src/package/react-host.tsx`: host operations and snapshot publication.
- `src/package/react-element.ts`: generic `h.react(Component, props)` builder.
- `src/package/component.ts`: component constructor reusing the HTML vocabulary.
- `src/app.tsx`: standard HTML builders and an ordinary React component with hooks.
- `src/main.tsx`: Effect UI mount, single React root, and teardown on Vite reload.
- `src/route-examples.tsx`: ordinary React route components using router hooks.

```tsx
h.react(AnyReactComponent, { /* inferred component props */ })
  .children(h.p.children("An Effect UI child"))
```

Pass React callbacks, component references, or JSX render callbacks directly in
the props object. Use `.on("callbackProp", message)` to dispatch an Effect UI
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

[React Router](https://reactrouter.com/start/declarative/routing) wraps the
renderer root in `BrowserRouter`. The demo builds `NavLink`, `Routes`, and `Route`
elements using `h.react`; route components demonstrate `useParams` and
`useNavigate`. Try `/` and `/details/calendar`, including browser Back/Forward.
Effect UI state persists while routes change. This is React Router declarative
routing, not an integration with Effect UI's own Router. Production hosting must
serve `index.html` for client route URLs. All examples remain outside `src/package`.

## Deliberately limited

This proves the rendering path, not full HTML-host compatibility. It reuses the
HTML vocabulary with a prototype host type instead of claiming to provide the
browser host's imperative services. It handles text, attributes (`class` and
`for` translated), properties, children, and basic HTML clicks. Click handlers
receive an empty payload; richer HTML event payloads, full HTML/SVG property
normalization, controlled inputs, DOM refs/commands, Effect UI mount callbacks,
render callbacks returning Effect UI builders, SSR, and hydration are not implemented.
The root is client-only and reconverts the full tree at each commit.

Effect UI is not published on npm yet. Its snapshot dependency is pinned to
upstream commit `22128c656d2aa86ced33a2d28abe1e226de52bad`, with compatible
Effect 4.1.7. The lockfile pins the rest.
