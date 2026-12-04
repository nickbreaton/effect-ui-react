# React Host Architecture & Export Plan

## Goals

1. **Keep the base package (`effect-ui-react`) 100% renderer-agnostic and minimal.**
   - Base (`packages/effect-ui-react/src/`, package `effect-ui-react`) depends **only** on `effect`, `effect/ui`, and `react`.
   - Zero imports from `react-dom`, `effect/ui/html`, or browser globals (`document`, `window`, `HTMLElement`), and **zero** hardcoded HTML/SVG tags or void-tag lists.
   - Its view vocabulary uses `effect/ui`'s fluent builder pattern: **`h.el(Component | tag)`**, **`h.<intrinsic>`** (Proxy-backed shorthands driven by the augmentable `effect-ui-react/intrinsics` registry, empty by default), **`h.event(handler, options?)`**, **`h.render(viewOrFn)`**, and **`h.component(effectComponentOrFn)`**.
   - Works identically across React DOM, NitroUI, React Native, React Three Fiber, Ink, custom React reconcilers, and SSR.
2. **Put anything DOM / React DOM-specific under `effect-ui-react/dom`.**
   - DOM subpath (`packages/effect-ui-react/src/dom/`, package `effect-ui-react/dom`) augments `effect-ui-react/intrinsics` with `JSX.IntrinsicElements` + HTML `VoidIntrinsicElements` (`input`, `img`, `br`, etc.) and layers `react-dom/client` mounting, controlled-input caret restoration, DOM commands (`ReactDomCommand`), and browser services on top of `effect-ui-react`.
   - Consumers **never** import directly from `effect/ui/html` (`Html`, `HtmlCommand`, `HtmlHead`, `HtmlSubscription`, `BrowserHost`, `BrowserRouter`, etc.). `effect-ui-react/dom` may depend on `effect/ui/html` internally where reuse makes sense, without leaking `BrowserHost` or the `"html"` vocabulary.
3. **Force React language everywhere.**
   - No HTML-to-React attribute translation (`ATTR_RENAMES`, `BOOLEAN_ATTRS`) and no custom DOM event payload re-serialization layer.
   - Use React props directly inside `.props({ ... })`, while keeping structural/lifecycle operations (`children`, `key`, `ref`, `onMount`, `pipe`) on the fluent `ReactElementBuilder` methods.

---

## Package & Module Structure

Follows `effect/ui`'s namespace-module convention (`Html.component`, `OpenTui.component`, `Native.component` → **`React.component`**):

```text
packages/
  effect-ui-react/src/
    index.ts                    # Base package barrel (effect-ui-react): exports React, ReactHost, ReactRefs
    Intrinsics.ts               # Empty augmentable `IntrinsicElements` & `VoidIntrinsicElements` registries (exported as `effect-ui-react/intrinsics`)
    React.ts                    # `React.component`, `React.toComponent`, `React.ref`, `React.Host`, `React.vocabulary`, `React.H`, `React.Elements`, `React.Tags` (`el`, `event`, `render`, `component`, plus `IntrinsicTags`)
    ReactHost.ts                # `ReactHost.make` (renderer-agnostic), `HostNode`, `Options`, `Instance`, `ReactHostContext` provider
    ReactRefs.ts                # `ReactRefs.lookup` (awaits Renderer.Refs.lookup + React.Host.afterCommit + unwraps HostNode)
    internal/
      react-component-bridge.ts # `ReactHostContext`, `ComponentBridgeCache`, `useSyncExternalStore` + SSR bridge
      react-element.ts          # `ReactElementBuilder`, `reactEl`, `createIntrinsicRoot`, `eventHandler`, `renderProp`, `componentProp`, `applyReactProps`, `ReactProps`
      render-view.ts            # Pure view conversion for `h.render` & function-as-child (returns `ReactElement`)
      to-react-element.ts       # Unified `HostNode` -> `React.createElement` (with `handlerCache` & `componentCache`)
      wrap-helper.ts            # `Proxy` wrapper resolving intrinsic shorthands (`h.div`, `h.span`, ...) with a `Map` cache
    dom/
      index.ts                  # DOM subpath barrel (effect-ui-react/dom): imports `./intrinsics` and exports ReactDomHost, ReactDomCommand, ReactDomHead, ReactDomSubscription, ReactDomRouter, ReactDomFiles, ReactDomImages, ReactDomKeyboard, ReactDomScheduler
      intrinsics.ts             # Augments `effect-ui-react/intrinsics` with `JSX.IntrinsicElements` and HTML `VoidIntrinsicElements`
      ReactDomHost.ts           # `ReactDomHost.make`, `ReactDomHost.mount`, `ReactDomHost.mountEffect`, `ReactRoot<V>`, caret restoration, scoped browser services
      ReactDomCommand.ts        # `ReactDomCommand` (`focus`, `blur`, `scrollIntoView`, `measure`, `select`, `requestSubmit`, `showPicker`, `waitForAnimations`)
      ReactDomHead.ts           # Re-export over `HtmlHead`
      ReactDomSubscription.ts   # Re-export over `HtmlSubscription`
      ReactDomRouter.ts         # Re-export over `BrowserRouter`
      ReactDomFiles.ts          # Re-export over `HtmlFiles`
      ReactDomImages.ts         # Re-export over `HtmlImages`
      ReactDomKeyboard.ts       # Re-export over `HtmlKeyboard`
      ReactDomScheduler.ts      # Re-export over `HtmlScheduler`
    react-host.test.ts          # ReactHost / ReactDomHost / refs / onMount / h.render / h.component tests
    render-view.test.ts         # Standalone pure renderView tests
    react-element.typecheck.ts  # Compile-time typechecks
  example-comparison/           # Side-by-side DOM (effect/ui/kit) vs React (@base-ui/react) todo app + comparison tests
  example-react-router/         # React Router v7 example using `h.component` on `<Route Component={...} />`
  example-nitro-ui/             # Native iOS NitroUI pizza menu app (`EffectPizza`) using renderer-agnostic `effect-ui-react`
```

---

## API Design

### Base Vocabulary (`effect-ui-react`)

Fluent `effect/ui`-aligned builder (`h.<tag>`, `h.el`, `h.event`, `h.render`, `h.component`):

```ts
// Intrinsic element shorthand (available once a renderer such as `effect-ui-react/dom` augments `effect-ui-react/intrinsics`)
h.div
  .props({
    style: { marginTop: "1rem" },
    onClick: h.event(() => Message.Pressed())
  })
  .children(h.hr)

// Custom React component (typed via ComponentType<P>)
h.el(Button)
  .props({
    render: h.render(h.a.props({ href: "/home" })),
    onClick: h.event(() => Message.Pressed())
  })
  .children("Save")

// React component taking a `Component` prop (stable identity cached on HostNode)
h.el(Route).props({
  path: "/todos",
  Component: h.component(TodoPage)
})

// Or adapting props via `(h, props) => view`
h.el(Route).props({
  path: "/todos",
  Component: h.component((ch, props) => TodoPage(ch, { props: { route: props.path } }))
})
```

### Extending Intrinsic Elements for Custom Renderers (`effect-ui-react/intrinsics`)

Because `@types/react` hardcodes all HTML/SVG tags on `React.JSX.IntrinsicElements` even in non-DOM projects (React Native, NitroUI, Ink), `effect-ui-react` reads intrinsic shorthands from its own empty `effect-ui-react/intrinsics` registry instead of `React.JSX.IntrinsicElements` directly.

- **`effect-ui-react/dom`** augments `effect-ui-react/intrinsics` with `JSX.IntrinsicElements` and HTML `VoidIntrinsicElements`, so DOM apps automatically get `h.div`, `h.span`, `h.input`, etc.
- **Non-DOM apps (e.g. `example-nitro-ui`)** never import `effect-ui-react/dom`, so `IntrinsicElements` stays `{}` and zero HTML/SVG tags pollute `h.` autocomplete.
- **Other custom renderers** (React Three Fiber, Ink, custom web components, etc.) can register their own intrinsic elements and void tags via module augmentation:

```ts
declare module "effect-ui-react/intrinsics" {
  interface IntrinsicElements {
    "my-widget": { readonly label: string; readonly onSelect?: () => void }
  }

  interface VoidIntrinsicElements {
    "my-widget": true
  }
}
```

Once declared, `h["my-widget"]` and `h.el("my-widget")` are typed across that TypeScript project.

---

## Status

### Completed
- [x] **Phase 1 (`effect-ui-react`):** Fluent `ReactElementBuilder` (`h.<tag>`, `h.el`, `h.event`, `h.render`, `h.component`, `.props`, `.prop`, `.spread`, `.key`, `.ref`, `.onMount`, `.children`), augmentable `effect-ui-react/intrinsics` registry, `React.toComponent`, `React.ref`, `React.Host`, renderer-agnostic `ReactHost.make` (symbol-branded `HostNode`, `Options` hooks, `afterCommit`, `resolveRef` for init-time refs, `runsMounts` for `Mount.make`/`Mount.makeStream` via `onMount`, runtime-backed `h.render` via `$prop` lifting + per-node `DynamicNodeBridge`, and `ReactHostContext` subtree mounting), `ReactRefs.lookup` & `ReactRefs.withRef`, unified `to-react-element.ts`, zero `react-dom` / `effect/ui/html` / DOM globals / `WeakMap` / `WeakSet`.
- [x] **Phase 2 (`effect-ui-react/dom`):** `dom/intrinsics.ts` (`JSX.IntrinsicElements` + HTML `VoidIntrinsicElements` augmentation), `ReactDomHost` (`make`, `mount`, `mountEffect`, `renderInto`, `ReactRoot`, Effect `Context` capture for bridged subtrees, controlled input caret preservation, scoped browser services omitting `Renderer` and `Html.Host`), `ReactDomCommand`, and browser module re-exports (`ReactDomHead`, `ReactDomSubscription`, `ReactDomRouter`, `ReactDomFiles`, `ReactDomImages`, `ReactDomKeyboard`, `ReactDomScheduler`).
- [x] **Phase 3 (Apps, Tests, Docs):** Reorganized into `packages/` monorepo (`effect-ui-react`, `example-comparison`, `example-react-router`, `example-nitro-ui`), migrated all components to the fluent builder, typechecks, unit/integration tests (`measure`, `Select`, `init`-time ref auto-focus, `ReactRefs.lookup`/`withRef`, `useImperativeHandle`, `onMount` lifecycle/`changes`/`Mount.makeStream`/SSR/`StrictMode`, static & dynamic runtime-backed `h.render` + function-as-child + Base UI `render` props, React Router `Component`-prop mounting + SSR + `StrictMode`), and `AGENTS.md`.

### Phase 4: Planned / Future Features
1. **Documentation for custom renderers & `effect-ui-react/intrinsics`**: Write a user-facing guide (README / docs) showing how to build a custom React renderer integration on `effect-ui-react` — including `ReactHost.make` hooks, augmenting `declare module "effect-ui-react/intrinsics"` for custom intrinsic elements / void tags (e.g. React Three Fiber, Ink, custom web components), and following `effect/ui`'s higher-level component patterns (stateless view functions, `slots`, headless `parts` + `view`).
2. **Higher-level NitroUI package (`effect-ui-nitro`)**: Layer ergonomic NitroUI wrappers (`View`, `List`, etc.) following `effect/ui`'s higher-level component guidance on top of `h.el(...)`. Now its own workspace package that imports only the public `effect-ui-react` API.
3. **Optional `effect/ui/html`-parity fluent DOM helpers (`effect-ui-react/dom`)**: Evaluate whether to add curated DOM convenience methods (`.className` with variadic falsy filtering, `.modal`, `.popover`, `.draggable`, `.dropTarget` post-commit hooks) on top of the fluent `ReactElementBuilder`.
4. **`Head` / `ReactDomHead` syncing to `document.head`**: Wire a default `document.head` applier in `ReactDomHost.make` (mirroring `BrowserHost`'s `documentHead` syncing of `<title>`, `<meta>`, `<link>`) so defining `head:` on a `React.component` updates the live document automatically without manually passing `options.head`.
5. **`$.viewTransition`**: Implement `host.viewTransition` in `ReactDomHost` via `document.startViewTransition(() => Effect.runPromise(reactHost.afterCommit))` (no `flushSync`).
6. **Full SSR & Hydration (`HtmlServer` / `HtmlHydrate` equivalents)**: `ReactDomServer.renderToString` (`effect-ui-react/dom/server`) and `ReactDomHost.hydrate` / `hydrateEffect` cover the basic case (see `example-ssr`), with props shipped by the app. Still to do: `renderToPipeableStream`, shipping Effect UI Model state rather than re-running `init` from props, and `Query` hydration window helpers.
7. **`h.keepAlive` preserving React local `useState`**: Effect UI `Model`, `Subscriptions`, and `Queries` survive `keepAlive` via `createContainer`, but detaching a `HostNode` unmounts the underlying React subtree and resets local React `useState`. Preserve React subtree state with React 19.2 `<Activity mode="hidden">`.
8. **Headless `Component` `parts` & HMR (`host.hot`)**: Expose a way to attach `effect/ui` headless component `parts` (`View.ElementBuilder.part`) through `ReactElementBuilder`, and wire Effect UI's `host.hot` swap hook with React Fast Refresh boundary stability.
9. **Bridged `h.component` root isolation (`shares`/`reads`/`collects` & `head`)**: Each bridged `h.component` currently mounts its own `Renderer.mount(...)` root — Effect `Context` services inherit, but tree-level `shares`/`reads`/`collects` and `head` folding do not cross a React component boundary back to the enclosing Effect UI tree. Decide whether to bridge parent owner/head context across `ReactHostContext` or explicitly document the boundary semantics.
10. **Analyze and reduce public exports**: Audit everything `effect-ui-react`, `effect-ui-react/dom`, `effect-ui-react/intrinsics` and `effect-ui-nitro` export, and cut the surface to what applications and renderer adapters actually need. Candidates include `React.renderView`, `React.ReactElementBuilder`, the builder and helper types re-exported from `React`, the thin `ReactDom*` re-exports over `effect/ui/html`, and the adapter hooks `React.isEffectComponent`, `React.isRenderMarker`, `React.BridgedComponent` and `React.ComponentPropMarker` that were made public so `effect-ui-nitro` could leave `internal/`. Decide whether adapter-only APIs belong in a separate, clearly named entry point rather than on `React`.
11. **Mixed Effect UI and React element children**: `.children()` accepts both Effect UI views and raw React elements in its types, but one call mixing them (e.g. `h.div.children(h.button(...), reactElementFromALibrary)`) passes the whole list to React as-is, so the Effect UI builders reach React unconverted and it throws "Objects are not valid as a React child". Either convert mixed lists (lift each React element into its own node next to the Effect UI views) or reject the mix in the types.
12. **Embedding an Effect UI tree in an existing React app**: Today a tree enters React only through a host `Root` that the app mounts itself (`ReactHost.mount` / `ReactDomHost.mount`, built and run as a Layer by hand), or through `h.component` from inside another Effect UI tree. Add an API that turns a component, its Layer and its props into a plain React component an existing React app can render anywhere in its own tree, e.g. `const Widget = ReactHost.toComponent(App, AppLayer)` then `<Widget {...props} />`. Starting the Layer and mounting the tree is async, so the component would suspend with `use()` on a promise until the first commit is ready, letting the surrounding app show a `<Suspense>` fallback. Open questions: who owns the Effect runtime and `Scope` (one per instance, or shared through a React context provider), how the scope closes on unmount without the `useEffect` this repo forbids in the host, how prop changes reach the mounted root (`setProps`), how errors reach React error boundaries, and how it fits with `ReactDomServer.renderToString` and hydration.
13. **`h.event` nested inside object or array props**: Only top-level `h.event(...)` props are turned into React callbacks (`isEventMarker` is checked per prop in `internal/react-element.ts`). An event marker inside a nested value, such as Cloudscape's `Flashbar` `items={[{ ..., onDismiss: h.event(...) }]}`, reaches React as the raw marker object, so the library calls it and throws `TypeError: onDismiss is not a function`. Walk plain objects and arrays in props and convert nested markers too (keeping callback identity stable across commits), or reject nested markers in the types. The `example-cloudscape` e2e test "notifications can be dismissed" is `test.fixme` until this lands.
14. **No `Schema.Any` anywhere**: Replace every `Schema.Any` in library, adapter, test and example code with a schema that describes the value. Data gets a real `Schema.Struct` / `Schema.Union`; live objects that cannot be decoded (React components and props, render functions, navigation objects, list data sources) get a `Schema.declare` guard with the precise TypeScript type, as `example-nitro-ui` now does for its `ListDataSource` and stack navigation prop. Remaining today: the bridge components' `props` / `message` in `packages/effect-ui-react/src/ReactHost.ts` (`render`, `reactProps`, `source`, `target`, `message: Schema.Any`), `props` in `packages/effect-ui-nitro/src/NitroHost.ts`, and `navigation` in `packages/effect-ui-nitro/src/navigation.test.ts`. Once they are gone, add a lint rule or a `git grep` check to CI so new ones fail the build.
