# React Host Architecture & Export Plan

## Goals

1. **Keep the base package (`effect-ui-react`) 100% renderer-agnostic and minimal.**
   - Base (`packages/effect-ui-react/src/`, package `effect-ui-react`) depends **only** on `effect`, `@effect/ui`, and `react`.
   - Zero imports from `react-dom`, `@effect/ui/html`, or browser globals (`document`, `window`, `HTMLElement`).
   - Its view vocabulary consists strictly of **`h.element(type, props?)`**, **`h.event(handler, options?)`**, **`h.render(viewOrFn)`**, and **`h.component(effectComponentOrFn)`** — direct JSX-equivalent primitives typed from React's globally registered `React.JSX.IntrinsicElements` and `ComponentType<P>`.
   - Works identically across React DOM, React Three Fiber, Ink, custom React reconcilers, and SSR.
2. **Put anything DOM / React DOM-specific under `effect-ui-react/dom`.**
   - DOM subpath (`packages/effect-ui-react/src/dom/`, package `effect-ui-react/dom`) layers `react-dom/client` mounting, controlled-input caret restoration, DOM commands (`ReactDomCommand`), and browser services on top of `effect-ui-react`.
   - Consumers **never** import directly from `@effect/ui/html` (`Html`, `HtmlCommand`, `HtmlHead`, `HtmlSubscription`, `BrowserHost`, `BrowserRouter`, etc.). `effect-ui-react/dom` may depend on `@effect/ui/html` internally where reuse makes sense, without leaking `BrowserHost` or the `"html"` vocabulary.
3. **Force React language everywhere.**
   - No HTML-to-React attribute translation (`ATTR_RENAMES`, `BOOLEAN_ATTRS`) and no custom DOM event payload re-serialization layer.
   - Start by living directly with `React.component` and `h.element` / `h.event` / `h.render` / `h.component` before deciding whether to layer an `@effect/ui/html`-parity fluent DOM DSL on top in `effect-ui-react/dom`.

---

## Package & Module Structure

Follows `@effect/ui`'s namespace-module convention (`Html.component`, `OpenTui.component`, `Native.component` → **`React.component`**):

```text
packages/
  effect-ui-react/src/
    index.ts                    # Base package barrel (effect-ui-react): exports React, ReactHost, ReactRefs
    React.ts                    # `React.component`, `React.toComponent`, `React.ref`, `React.Host`, `React.vocabulary`, `React.H`, `React.Elements`, `React.Tags` (`element`, `event`, `render`, `component`)
    ReactHost.ts                # `ReactHost.make` (renderer-agnostic), `HostNode`, `Options`, `Instance`, `ReactHostContext` provider
    ReactRefs.ts                # `ReactRefs.lookup` (awaits Renderer.Refs.lookup + React.Host.afterCommit + unwraps HostNode)
    internal/
      react-component-bridge.ts # `ReactHostContext`, `ComponentBridgeCache`, `useSyncExternalStore` + SSR bridge
      react-element.ts          # `reactElement`, `eventHandler`, `renderProp`, `componentProp`, `applyReactProps`, `ReactProps`
      render-view.ts            # Pure view conversion for `h.render` & function-as-child (returns `ReactElement`)
      to-react-element.ts       # Unified `HostNode` -> `React.createElement` (with `handlerCache` & `componentCache`)
    dom/
      index.ts                  # DOM subpath barrel (effect-ui-react/dom): exports ReactDomHost, ReactDomCommand, ReactDomHead, ReactDomSubscription, ReactDomRouter, ReactDomFiles, ReactDomImages, ReactDomKeyboard, ReactDomScheduler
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
  example-comparison/           # Side-by-side DOM (@effect/ui-kit) vs React (@base-ui/react) todo app + comparison tests
  example-react-router/         # React Router v7 example using `h.component` on `<Route Component={...} />`
  example-nitro-ui/             # Native iOS NitroUI Posts app (`EffectPosts`) using renderer-agnostic `effect-ui-react`
```

---

## API Design

### Base Vocabulary (`effect-ui-react`)

Minimal JSX-equivalent vocabulary (`h.element`, `h.event`, `h.render`, `h.component`) — zero `Proxy`, zero DOM assumptions:

```ts
// Intrinsic JSX element (HTML, SVG, R3F, custom elements — typed via React.JSX.IntrinsicElements)
h.element("div", {
  style: { marginTop: "1rem" },
  onClick: h.event(() => Message.Pressed()),
  children: [h.element("hr")]
})

// Custom React component (typed via ComponentType<P>)
h.element(Button, {
  render: h.render(h.element("a", { href: "/home" })),
  onClick: h.event(() => Message.Pressed()),
  children: ["Save"]
})

// React component taking a `Component` prop (stable identity cached on HostNode)
h.element(Route, {
  path: "/todos",
  Component: h.component(TodoPage)
})

// Or adapting props via `(h, props) => view`
h.element(Route, {
  path: "/todos",
  Component: h.component((ch, props) => TodoPage(ch, { props: { route: props.path } }))
})
```

---

## Status

### Completed
- [x] **Phase 1 (`effect-ui-react`):** Minimal `React.component` (`h.element`, `h.event`, `h.render`, `h.component`), `React.toComponent`, `React.ref`, `React.Host`, renderer-agnostic `ReactHost.make` (symbol-branded `HostNode`, `Options` hooks, `afterCommit`, `resolveRef` for init-time refs, `runsMounts` for `Mount.make`/`Mount.makeStream` via `onMount`, runtime-backed `h.render` via `$prop` lifting + per-node `DynamicNodeBridge`, and `ReactHostContext` subtree mounting), `ReactRefs.lookup` & `ReactRefs.withRef`, unified `to-react-element.ts`, zero `react-dom` / `@effect/ui/html` / DOM globals / `WeakMap` / `WeakSet`.
- [x] **Phase 2 (`effect-ui-react/dom`):** `ReactDomHost` (`make`, `mount`, `mountEffect`, `renderInto`, `ReactRoot`, Effect `Context` capture for bridged subtrees, controlled input caret preservation, scoped browser services omitting `Renderer` and `Html.Host`), `ReactDomCommand`, and browser module re-exports (`ReactDomHead`, `ReactDomSubscription`, `ReactDomRouter`, `ReactDomFiles`, `ReactDomImages`, `ReactDomKeyboard`, `ReactDomScheduler`).
- [x] **Phase 3 (App, Tests, Docs):** Reorganized into `packages/` monorepo (`effect-ui-react`, `example-comparison`, `example-react-router`), migrated all components, typechecks, unit/integration tests (`measure`, `Select`, `init`-time ref auto-focus, `ReactRefs.lookup`/`withRef`, `useImperativeHandle`, `onMount` lifecycle/`changes`/`Mount.makeStream`/SSR/`StrictMode`, static & dynamic runtime-backed `h.render` + function-as-child + Base UI `render` props, React Router `Component`-prop mounting + SSR + `StrictMode`), and `AGENTS.md`.

### Phase 4: Planned / Future Features
1. **Optional `@effect/ui/html`-parity fluent DOM layer (`effect-ui-react/dom` → `ReactDom`)**: Re-evaluate after using `React.component` + `h.element` directly for a while. Would layer a `"react-dom"` vocabulary (`ReactDom.component`, `ReactDom.Host`, `ReactDom.ref`, `ReactDom.classNames`) on top of `h.element` with:
   - Fluent `h.<tag>` builders (`h.div`, `h.form`, `h.input`, `h.dialog`, etc.) + `View.Shorthand` callable text/child sugar (`h.span("hello")`)
   - Curated `Html.VoidElement`-equivalent convenience methods (`.id`, `.className` with variadic falsy filtering, `.style`, `.disabled`, `.value`, `.checked`, `.selected`, `.open`, `.modal`, `.popover`, `.draggable`, `.dropTarget`)
   - Lowercase `.on(event, handler, options?)` over a known DOM event map (no `.dispatch` on intrinsic DOM elements), while keeping `h.element` / `h.event` / `h.render` / `h.component` for custom React components
   - `ReactDomHost` post-commit hooks for `.modal` (`showModal`/`close`), `.popover` (`showPopover`/`hidePopover`), and drag-and-drop (`draggable`/`dropTarget`)
2. **`Head` / `ReactDomHead` syncing to `document.head`**: Wire a default `document.head` applier in `ReactDomHost.make` (mirroring `BrowserHost`'s `documentHead` syncing of `<title>`, `<meta>`, `<link>`) so defining `head:` on a `React.component` updates the live document automatically without manually passing `options.head`.
3. **`$.viewTransition`**: Implement `host.viewTransition` in `ReactDomHost` via `document.startViewTransition(() => Effect.runPromise(reactHost.afterCommit))` (no `flushSync`).
4. **Full SSR & Hydration (`HtmlServer` / `HtmlHydrate` equivalents)**: Add `renderToString` / `renderToPipeableStream`, `hydrateRoot`, Effect UI state shipping, and `Query` hydration window helpers in `packages/effect-ui-react/src/dom/`.
5. **`h.keepAlive` preserving React local `useState`**: Effect UI `Model`, `Subscriptions`, and `Queries` survive `keepAlive` via `createContainer`, but detaching a `HostNode` unmounts the underlying React subtree and resets local React `useState`. Preserve React subtree state with React 19.2 `<Activity mode="hidden">`.
6. **Headless `Component` `parts` & HMR (`host.hot`)**: Expose a way to attach `@effect/ui` headless component `parts` (`View.ElementBuilder.part`) through `h.element`, and wire Effect UI's `host.hot` swap hook with React Fast Refresh boundary stability.
7. **Bridged `h.component` root isolation (`shares`/`reads`/`collects` & `head`)**: Each bridged `h.component` currently mounts its own `Renderer.mount(...)` root — Effect `Context` services inherit, but tree-level `shares`/`reads`/`collects` and `head` folding do not cross a React component boundary back to the enclosing Effect UI tree. Decide whether to bridge parent owner/head context across `ReactHostContext` or explicitly document the boundary semantics.
