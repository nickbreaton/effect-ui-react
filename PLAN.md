# React Host Architecture & Export Plan

## Goals

1. **Keep the base package (`effect-ui-react`) 100% renderer-agnostic and minimal.**
   - Base (`src/package/`, package `effect-ui-react`) depends **only** on `effect`, `@effect/ui`, and `react`.
   - Zero imports from `react-dom`, `@effect/ui/html`, or browser globals (`document`, `window`, `HTMLElement`).
   - Its view vocabulary consists strictly of **`h.element(type, props?)`**, **`h.event(handler, options?)`**, and **`h.render(viewOrFn)`** — a direct, JSX-equivalent primitive typed from React's globally registered `React.JSX.IntrinsicElements` and `ComponentType<P>`.
   - Works identically across React DOM, React Three Fiber, Ink, custom React reconcilers, and SSR.
2. **Put anything DOM / React DOM-specific under `effect-ui-react/dom`.**
   - DOM subpath (`src/package/dom/`, package `effect-ui-react/dom`) layers `react-dom/client` mounting, controlled-input caret restoration, DOM commands (`ReactDomCommand`), and browser services on top of `effect-ui-react`.
   - Consumers **never** import directly from `@effect/ui/html` (`Html`, `HtmlCommand`, `HtmlHead`, `HtmlSubscription`, `BrowserHost`, `BrowserRouter`, etc.). `effect-ui-react/dom` may depend on `@effect/ui/html` internally where reuse makes sense, without leaking `BrowserHost` or the `"html"` vocabulary.
3. **Force React language everywhere.**
   - No HTML-to-React attribute translation (`ATTR_RENAMES`, `BOOLEAN_ATTRS`) and no custom DOM event payload re-serialization layer.
   - Start by living directly with `React.component` and `h.element` / `h.event` / `h.render` before deciding whether to layer an `@effect/ui/html`-parity fluent DOM DSL on top in `effect-ui-react/dom`.

---

## Package & Module Structure

Follows `@effect/ui`'s namespace-module convention (`Html.component`, `OpenTui.component`, `Native.component` → **`React.component`**):

```text
src/package/
  index.ts                 # Base package barrel (effect-ui-react): exports React, ReactHost, ReactRefs
  React.ts                 # `React.component`, `React.ref`, `React.Host`, `React.vocabulary`, `React.H`, `React.Elements`, `React.Tags` (`element`, `event`, `render`)
  ReactHost.ts             # `ReactHost.make` (renderer-agnostic), `HostNode`, `Options`, `Instance`
  ReactRefs.ts             # `ReactRefs.lookup` (awaits Renderer.Refs.lookup + React.Host.afterCommit + unwraps HostNode)
  internal/
    react-element.ts       # `reactElement`, `eventHandler`, `renderProp`, `applyReactProps`, `ReactProps`
    render-view.ts         # Pure view conversion for `h.render` & function-as-child
    to-react-element.ts    # Unified `HostNode` -> `React.createElement` (no HTML renames/switches)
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
```

---

## API Design

### Base Vocabulary (`effect-ui-react`)

Minimal JSX-equivalent vocabulary (`h.element`, `h.event`, `h.render`) — zero `Proxy`, zero DOM assumptions:

```ts
// Intrinsic JSX element (HTML, SVG, R3F, custom elements — typed via React.JSX.IntrinsicElements)
h.element("div", {
  style: { marginTop: "1rem" },
  onClick: h.event(() => Message.Pressed()),
  children: [h.element("hr")]
})

// Custom React component (typed via ComponentType<P>)
h.element(Button, {
  icon: h.render(h.element("span", { children: "test" })),
  onClick: h.event(() => Message.Pressed()),
  children: ["Save"]
})
```

---

## Status

### Completed
- [x] **Phase 1 (`effect-ui-react`):** Minimal `React.component` (`h.element`, `h.event`, `h.render`), `React.ref`, `React.Host`, renderer-agnostic `ReactHost.make` (with `Options` hooks + `afterCommit`), `ReactRefs.lookup`, unified `to-react-element.ts`, zero `react-dom` / `@effect/ui/html` / DOM globals.
- [x] **Phase 2 (`effect-ui-react/dom`):** `ReactDomHost` (`make`, `mount`, `mountEffect`, `renderInto`, `ReactRoot`, controlled input caret preservation, scoped browser services omitting `Renderer` and `Html.Host`), `ReactDomCommand`, and browser module re-exports (`ReactDomHead`, `ReactDomSubscription`, `ReactDomRouter`, `ReactDomFiles`, `ReactDomImages`, `ReactDomKeyboard`, `ReactDomScheduler`).
- [x] **Phase 3 (App, Tests, Docs):** Migrated all app components (`TodoApp`, `TodoCheckbox`, `TodoField`, `TuiButton`), `main.ts`, typechecks, unit/integration tests (`measure`, `Select`, custom `Command` `ReactRefs.lookup`, `useImperativeHandle`), and `AGENTS.md` to `React.component` + `h.element` / `h.event` / `h.render`.

### Phase 4: Planned / Future Features
1. **Optional `@effect/ui/html`-parity fluent DOM layer (`effect-ui-react/dom` → `ReactDom`)**: Re-evaluate after using `React.component` + `h.element` directly for a while. Would layer a `"react-dom"` vocabulary (`ReactDom.component`, `ReactDom.Host`, `ReactDom.ref`, `ReactDom.classNames`) on top of `h.element` with:
   - Fluent `h.<tag>` builders (`h.div`, `h.form`, `h.input`, `h.dialog`, etc.) + `View.Shorthand` callable text/child sugar (`h.span("hello")`)
   - Curated `Html.VoidElement`-equivalent convenience methods (`.id`, `.className` with variadic falsy filtering, `.style`, `.disabled`, `.value`, `.checked`, `.selected`, `.open`, `.modal`, `.popover`, `.draggable`, `.dropTarget`)
   - Lowercase `.on(event, handler, options?)` over a known DOM event map (no `.dispatch` on intrinsic DOM elements), while keeping `h.element` / `h.event` / `h.render` for custom React components
   - `ReactDomHost` post-commit hooks for `.modal` (`showModal`/`close`), `.popover` (`showPopover`/`hidePopover`), and drag-and-drop (`draggable`/`dropTarget`)
2. **`onMount` (`Mount.make` / `Mount.makeStream`)**: Implementable via `@effect/ui@9a74c82`'s `Host.runsMounts` function hook awaiting `React.Host.afterCommit` + `React.Host.resolve(node)` (no `flushSync`).
3. **`$.viewTransition`**: Implementable in `ReactDomHost` via `document.startViewTransition(() => Effect.runPromise(reactHost.afterCommit))` (no `flushSync`).
4. **`h.keepAlive` preserving React local `useState`**: Requires React 19.2 `<Activity mode="hidden">`.
5. **SSR & Hydration**: Add `getServerSnapshot` to `useSyncExternalStore`, `renderToString`/`renderToPipeableStream`, and `hydrateRoot` support in `src/package/dom/`.
6. **HMR (`host.hot`)**: Wire Effect UI hot-swap hook with React Fast Refresh boundary stability.
7. **Runtime-backed `h.render` / `renderView` lifting**: Virtual `$prop` host nodes for static `h.render(view)` props and event forwarding for dynamic render callbacks.
