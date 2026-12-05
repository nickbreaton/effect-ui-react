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
    React.ts                    # `React.component`, `React.Host`, `React.vocabulary`, `React.H`, `React.Elements`, `React.Tags` (`el`, `event`, `render`, `component`, plus `IntrinsicTags`)
    ReactHost.ts                # `ReactHost.makeHost` (renderer-agnostic), `HostNode`, `Options`, `Instance`, `ReactHostContext` provider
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
      ReactDomHost.ts           # `ReactDomHost.makeHost`, `ReactDomHost.mount`, `ReactDomHost.mountEffect`, `ReactRoot<V>`, caret restoration, scoped browser services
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

### Phase 4: Planned / Future Features
1. **Documentation for custom renderers & `effect-ui-react/intrinsics`**: Write a user-facing guide (README / docs) showing how to build a custom React renderer integration on `effect-ui-react` — including `ReactHost.makeHost` hooks, augmenting `declare module "effect-ui-react/intrinsics"` for custom intrinsic elements / void tags (e.g. React Three Fiber, Ink, custom web components), and following `effect/ui`'s higher-level component patterns (stateless view functions, `slots`, headless `parts` + `view`). Also document, for app authors: resolve refs with `ReactRefs.lookup` / `ReactRefs.withRef`, not `Renderer.Refs.lookup`, which under a React host returns the virtual `HostNode` rather than what React mounted.
2. **Optional `effect/ui/html`-parity fluent DOM helpers (`effect-ui-react/dom`)**: Evaluate whether to add curated DOM convenience methods (`.className` with variadic falsy filtering, `.modal`, `.popover`, `.draggable`, `.dropTarget` post-commit hooks) on top of the fluent `ReactElementBuilder`.
3. **`Head` / `ReactDomHead` syncing to `document.head`**: Wire a default `document.head` applier in `ReactDomHost.makeHost` (mirroring `BrowserHost`'s `documentHead` syncing of `<title>`, `<meta>`, `<link>`) so defining `head:` on a `React.component` updates the live document automatically without manually passing `options.head`.
4. **`$.viewTransition`**: Implement `host.viewTransition` in `ReactDomHost` via `document.startViewTransition(() => Effect.runPromise(reactHost.afterCommit))` (no `flushSync`).
5. **Full SSR & Hydration (`HtmlServer` / `HtmlHydrate` equivalents)**: `ReactDomServer.renderToString` (`effect-ui-react/dom/server`) and `ReactDomHost.hydrate` / `hydrateEffect` cover the basic case (see `example-ssr`), with props shipped by the app. Still to do: `renderToPipeableStream`, shipping Effect UI Model state rather than re-running `init` from props, and `Query` hydration window helpers.
6. **`h.keepAlive` preserving React local `useState`**: Effect UI `Model`, `Subscriptions`, and `Queries` survive `keepAlive` via `createContainer`, but detaching a `HostNode` unmounts the underlying React subtree and resets local React `useState`. Preserve React subtree state with React 19.2 `<Activity mode="hidden">`.
7. **Headless `Component` `parts` & HMR (`host.hot`)**: Expose a way to attach `effect/ui` headless component `parts` (`View.ElementBuilder.part`) through `ReactElementBuilder`, and wire Effect UI's `host.hot` swap hook with React Fast Refresh boundary stability.
8. **Bridged `h.component` root isolation (`shares`/`reads`/`collects` & `head`)**: Each bridged `h.component` currently mounts its own `Renderer.mount(...)` root — Effect `Context` services inherit, but tree-level `shares`/`reads`/`collects` and `head` folding do not cross a React component boundary back to the enclosing Effect UI tree. Decide whether to bridge parent owner/head context across `ReactHostContext` or explicitly document the boundary semantics.
9. **Analyze and reduce public exports**: Audit everything `effect-ui-react`, `effect-ui-react/dom`, `effect-ui-react/intrinsics` and `effect-ui-nitro` export, and cut the surface to what applications actually need. Adapter-only pieces already moved behind `effect-ui-react/internal/*`. Still to decide: the thin `ReactDom*` re-exports over `effect/ui/html` (which would mean letting apps import `effect/ui/html` directly), whether hydration moves to its own `ReactDomHydrate` module to match `HtmlHydrate`, whether `ReactDomServer.renderToString` becomes `renderToHtml` to match `HtmlServer`, and which `ReactHost` types (`HostNode`, `RootProps`, `Options`) apps need.
10. **Audit `Effect.run*` calls and `ManagedRuntime`**: Find every `Effect.runSync` / `runPromise` / `runFork` / `runCallback` (and `Runtime.run*`) in the library, `effect-ui-nitro` and the examples that is not at an application's top-level entry point, and replace each with an Effect that runs inside the caller's fiber or with the captured `Context`. Evaluate whether `ManagedRuntime` should be used anywhere at all. The goal: services, `Scope`s, fiber refs and memoized Layers built by the app are never lost or rebuilt because some code started a fresh run with an empty or stale context.
11. **Re-evaluate the `ReactDom*` re-exports**: `ReactDomHead`, `ReactDomFiles`, `ReactDomImages`, `ReactDomKeyboard`, `ReactDomScheduler`, `ReactDomSubscription` and `ReactDomRouter` are each `export * from` an `effect/ui/html` module under a new name. For each, check whether it works unchanged under a React host or needs React-specific behaviour (for example `HtmlHead` with no `document.head` syncing, item 3, or `BrowserRouter`'s link handling). Keep a `ReactDom*` module only where it adds or changes something; otherwise decide how apps should reach it, given that React apps never import `effect/ui/html`.
12. **Strong testing support**: Apps should be able to test React Effect UI components at every level without a browser driver. Base `Scene` / `TestHost` from `effect/ui/testing` already run `React.component` logic. Add the React counterparts of `effect/ui/html/testing` (`HtmlScene`, `HtmlPlay`, `HtmlLocator`, `TestHtmlHost`, `Ssr`, test browser services): render on a test React host, find elements by role, label and text, fire real events through the React tree (`h.event` callbacks included), await React's commit, check refs through `ReactRefs`, and test server rendering plus hydration. Cover renderer-agnostic hosts too (NitroUI, Raycast) so adapters can test their components without a device. Document the recommended split between `Scene` logic tests, rendered-component tests and Playwright e2e.
