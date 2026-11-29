# React Host Architecture & Export Plan

## Goals

1. **Keep the base package (`effect-ui-react`) 100% renderer-agnostic.**
   - Base (`src/package/`, package `effect-ui-react`) depends **only** on `effect`, `@effect/ui`, and `react`.
   - Zero imports from `react-dom`, `@effect/ui/html`, or browser globals (`document`, `window`, `HTMLElement`).
   - Works identically across React DOM, React Three Fiber, Ink, custom React reconcilers, and SSR.
2. **Put anything DOM / React DOM-specific under `effect-ui-react/dom`.**
   - DOM subpath (`src/package/dom/`, package `effect-ui-react/dom`) layers `react-dom/client`, controlled-input caret restoration, DOM commands, browser services, and optional DOM-specific ergonomics on top of `effect-ui-react`.
   - Consumers **never** import directly from `@effect/ui/html` (`Html`, `HtmlCommand`, `HtmlHead`, `HtmlSubscription`, `BrowserHost`, `BrowserRouter`, etc.). `effect-ui-react/dom` may depend on `@effect/ui/html` internally where reuse makes sense, without leaking `BrowserHost` or the `"html"` vocabulary.
3. **Force React language everywhere, using `@effect/ui`'s fluent builder model.**
   - No HTML-to-React attribute translation (`ATTR_RENAMES`, `BOOLEAN_ATTRS`), no custom DOM event translation layer, and no `on`-prefix string rewriting.
   - Intrinsic tags (`h.div`, `h.input`, `h.mesh`, ...) and `h.react(Component, props?)` both return real `View.ElementBuilder` subclasses typed directly from React's globally registered `React.JSX.IntrinsicElements` and `ComponentType<P>`.
   - Every prop belongs to one disjoint channel: data/selectors via `.prop` / `.props` (and initial `h.react` props), void callbacks via `.dispatch`, non-children `ReactNode`/render props via component-only `.render`, children via `.children` (and `View.Shorthand` callable roots), plus `.ref`, `.key`, `.onMount`, `.pipe`, `.forward`.

---

## Package & Module Structure

Follows `@effect/ui`'s namespace-module convention (`Html.component`, `OpenTui.component`, `Native.component` → **`React.component`**):

```text
src/package/
  index.ts                 # Base package barrel (effect-ui-react): exports React, ReactHost, ReactRefs
  React.ts                 # `React.component`, `React.ref`, `React.Host`, `React.vocabulary`, `React.H`, `React.Elements`, `React.Tags`
  ReactHost.ts             # `ReactHost.make` (renderer-agnostic), `HostNode`, `Options`, `Instance`
  ReactRefs.ts             # `ReactRefs.lookup` (awaits React.Host.afterCommit + unwraps HostNode)
  internal/
    react-element.ts       # `ReactElementBuilder`, `ReactComponentBuilder`, `reactElement`, `createIntrinsicRoot`, disjoint prop/dispatch/render types
    render-view.ts         # Pure view conversion for `.render` & function-as-child
    to-react-element.ts    # Unified `HostNode` -> `React.createElement` (no HTML renames/switches)
    wrap-helper.ts         # Proxy wrapper for `h` driving `React.JSX.IntrinsicElements`
  dom/
    index.ts                  # DOM subpath barrel (effect-ui-react/dom): exports ReactDom, ReactDomHost, ReactDomCommand, ReactDomHead, ReactDomSubscription, ReactDomRouter, ReactDomFiles, ReactDomImages, ReactDomKeyboard, ReactDomScheduler
    ReactDom.ts               # `ReactDom.ref` (typed HTMLElementTagNameMap helper over `React.ref`) + planned DOM convenience builder layer
    ReactDomHost.ts           # `ReactDomHost.make`, `ReactDomHost.mount`, `ReactDomHost.renderInto`, `ReactRoot<V>`, caret preservation plugin, head & browser services
    ReactDomCommand.ts        # `ReactDomCommand` (`focus`, `blur`, `scrollIntoView`, `measure`, `select`, `requestSubmit`, `showPicker`, `waitForAnimations`)
    ReactDomHead.ts           # Re-export/wrapper over `HtmlHead`
    ReactDomSubscription.ts   # Re-export/wrapper over `HtmlSubscription`
    ReactDomRouter.ts         # Re-export/wrapper over `BrowserRouter`
    ReactDomFiles.ts          # Re-export/wrapper over `HtmlFiles`
    ReactDomImages.ts         # Re-export/wrapper over `HtmlImages`
    ReactDomKeyboard.ts       # Re-export/wrapper over `HtmlKeyboard`
    ReactDomScheduler.ts      # Re-export/wrapper over `HtmlScheduler`
```

Planned package `exports` (mirroring `@effect/ui-native` / `@effect/ui-opentui`):

```json
{
  "name": "effect-ui-react",
  "exports": {
    ".": "./dist/index.js",
    "./dom": "./dist/dom/index.js",
    "./*": "./dist/*.js",
    "./dom/*": "./dist/dom/*.js",
    "./internal/*": null,
    "./index": null,
    "./*/index": null
  }
}
```

---

## Module Exports

### 1. Base Package (`src/package/index.ts` → `effect-ui-react`)

Dependencies: `effect`, `@effect/ui`, `react` only.

| Namespace export | Members | Notes |
| --- | --- | --- |
| **`React`** | `component`, `ref`, `Host` (service registered in `@effect/ui/Command` `FrameworkServices`), `HostService`, `name` (`"react"`), `vocabulary`, `Elements`, `Tags`, `IntrinsicTags`, `IntrinsicElement`, `H`, `ReactElementBuilder`, `ReactComponentBuilder`, `ReactBuilder`, `ReactComponent`, `ReactProps`, `ReactPropsBag`, `DispatchArgsMap`, `RenderPropsMap`, `ReactEventHandler`, `renderView` | Mirrors `Html.component` / `OpenTui.component` / `Native.component`; `React.component` wraps views in `$boundary` and wraps `h` in the intrinsic-tag `Proxy` |
| **`ReactHost`** | `make`, `HostNode`, `Options`, `Instance` | Renderer-agnostic host returning `{ host, reactHost, layer, container, Root }`; no `createRoot` / `renderInto` in base |
| **`ReactRefs`** | `lookup` | Awaits `Renderer.Refs.lookup` + `React.Host.afterCommit`, unwraps `HostNode` → real React ref target (DOM nodes, `useImperativeHandle`, Three.js objects, etc.) |

#### Core Host Extensibility Hooks (`ReactHost.Options`)
To keep `ReactHost.ts` free of `react-dom` / `document` while letting `effect-ui-react/dom` plug in seamlessly:
- `onBeforeDispatch?: (payload: unknown) => void` — DOM adapter captures controlled-input selection before React's synchronous `restoreStateOfTarget`.
- `onAfterCommit?: () => void` — runs inside the single approved `useIsomorphicLayoutEffect` in `useBoundarySnapshot`, right before resolving `React.Host.afterCommit` waiters (DOM adapter runs `restorePendingSelection()` here).
- `head?: (head: unknown) => void` — optional document head sync sink.
- `controlled?: ReadonlySet<string>` — defaults to `new Set(["value", "checked", "selected"])` (or overridable per renderer).

---

### 2. DOM Subpath (`src/package/dom/index.ts` → `effect-ui-react/dom`)

Dependencies: base (`effect-ui-react`), `react-dom/client`, and `@effect/ui/html` (internal reuse only).

| Namespace export | Members | Backing / Notes |
| --- | --- | --- |
| **`ReactDom`** | `ref` (+ planned optional DOM convenience builder layer) | Typed helper `ReactDom.ref(name, tag) -> Renderer.Ref<HTMLElementTagNameMap[K]>` built on `React.ref`. Future ergonomic DOM layer can live here (e.g. DOM-specific convenience helpers over `React` builders such as `.className`, `.style`, `.id`, `.disabled`, `.value`, `.checked`, etc.) without polluting the renderer-agnostic base package |
| **`ReactDomHost`** | `make`, `mount`, `renderInto`, `ReactRoot`, `Options` | Wraps `ReactHost.make` with `createRoot`, controlled `<input>`/`<textarea>` caret restoration, `document` head sync, friendly `ReactRoot<V>` mount check, and scoped browser services (from `BrowserHost.layer` minus `Html.Host`) |
| **`ReactDomCommand`** | `Focus`/`focus`, `Blur`/`blur`, `ScrollIntoView`/`scrollIntoView`, `Measure`/`measure`, `Select`/`select`, `RequestSubmit`/`requestSubmit`, `ShowPicker`/`showPicker`, `WaitForAnimations`/`waitForAnimations`, `Rect`, `Found`, `Submitted`, `Opened`, `FocusOptions`, `ScrollOptions`, `SelectOptions` | Built on `ReactRefs.lookup` + `React.Host.afterCommit` — zero `flushSync`, works for newly-mounted and freshly-updated elements |
| **`ReactDomHead`** | `meta`, `link`, `lang`, `dir`, `jsonLd`, `htmlClass`, `bodyClass`, `htmlData`, `bodyData`, `reduce`, `merge`, `head`, `marker` | Syncs document head via `ReactDomHost`'s `head` hook with automatic Scope cleanup |
| **`ReactDomSubscription`** | `onDocument`, `shortcuts`, `keySequences`, `holdModal`, `onWindow`, `onCustomEvent`, `onAnimationFrame`, `onMediaQuery`, `onVisibility`, `onConnectivity`, `GlobalEvents`, `AnimationFrames`, `MediaQueries` | Backed by `ReactDomHost`'s scoped browser services layer |
| **`ReactDomRouter`** | `layer`, `layerHash`, `Options` | Wraps `BrowserRouter` |
| **`ReactDomFiles` / `ReactDomImages` / `ReactDomKeyboard` / `ReactDomScheduler`** | Full module re-exports | Wraps `HtmlFiles`, `HtmlImages`, `HtmlKeyboard`, `HtmlScheduler` so consumers never import `@effect/ui/html` |

---

## Generic Fluent Builder & Proxy JSX Intrinsic Tags Design

### Call Syntax (Disjoint Channels, Exact React Prop Names)

Every intrinsic JSX element (`h.div`, `h.input`, `h.mesh`, ...) and every custom React component (`h.react(Component, props?)`) returns a `View.ElementBuilder` subclass (`ReactElementBuilder` / `ReactComponentBuilder`):

- **`.prop(name, value)` / `.props({ ... })`** — typed data props, non-void selectors (`formatValue`, Base UI `className` functions), and `data-*` attributes. Excludes `children`, `ref`, `key`, dispatchable callbacks, and (on components) render props.
- **`.dispatch(prop, handler, options?)`** — selects any void-returning callback prop in `P` by its exact React name (`"onClick"`, `"onSubmit"`, `"onCheckedChange"`, `"onValueChange"`, `"afterClose"`, ...) with full multi-arg inference, bare `Msg` values, and `{ preventDefault }`.
- **`.render(prop, viewOrFn)`** *(component-level `h.react(...)` only)* — selects any non-`children` `ReactNode` prop or render-prop callback (`"icon"`, `"renderThumb"`, Base UI `"render"`, ...), accepting a pure `View.Input<Msg, never>` or typed callback `(...args) => View.Input<Msg, never>`.
- **`.children(...)`** (and `View.Shorthand` callable roots like `h.strong("bold")`, plus zero-prop builders like `h.hr`) — variadic `View.Input` with Effect requirement (`R`) bubbling, or function-as-child when typed on `P["children"]`.
- **`.ref(...)`, `.key(...)`, `.onMount(...)`, `.pipe(...)`, `.forward(...)`** — native `View.ElementBuilder` capabilities.

```ts
// Intrinsic JSX elements (HTML, SVG, R3F, custom elements — anything in React.JSX.IntrinsicElements)
h.div
  .prop("className", "space-y-4")
  .props({ "aria-label": "Todos", "data-panel": "todos" })
  .children(
    h.form
      .dispatch("onSubmit", TodoMessage.Added(), { preventDefault: true })
      .children(
        h.input
          .ref(DraftInput)
          .props({ type: "text", value: model.draft, placeholder: "..." })
          .dispatch("onChange", (e) => TodoMessage.DraftChanged({ value: e.currentTarget.value })),
        h.button
          .props({ type: "submit", disabled: model.draft.length === 0 })
          .children("Add")
      ),
    h.hr,
    h.strong("Done"),
    // Custom React components use the exact same builder + component-only `.render(...)`:
    h.react(Slider, { value: 50 })
      .key("volume")
      .props({ disabled: false, formatValue: (v) => `${v}%` })
      .dispatch("onValueChange", (v) => Msg.Volume({ volume: v }))
      .render("icon", h.span("vol"))
      .render("renderThumb", (v) => h.strong(`${v}%`))
      .children("Master volume")
  )
```

### Optional Convenience Layer in `effect-ui-react/dom`

Because `effect-ui-react` stays strictly generic over `React.JSX.IntrinsicElements` (no hardcoded DOM prop names like `className` or `disabled` in base), a DOM-oriented convenience layer can be layered cleanly in `effect-ui-react/dom` (`ReactDom`) later — e.g. curated DOM-friendly builder helpers (similar to `Html`'s `.id`, `.className` with conditional token joining, `.style`, `.disabled`, `.value`, `.checked`, etc.) without compromising the base package's renderer-agnosticism or minimal builder surface.

### How the Helper `Proxy` Works With `@effect/ui`'s `View.makeHelper`

Verified against `node_modules/@effect/ui/dist/View.js`:
- `View.makeHelper` (line 1088) runs `Object.assign(Made.prototype, elements.tags)` once per vocabulary. Putting a `Proxy` on `vocabulary.tags` alone will **not** intercept arbitrary intrinsic tag accesses on `h`.
- Instead, `React.component(...)` wraps `h` in `wrapHelper(h)` before calling `userView(wrapHelper(h), model)`.
- `vocabulary.tags` only needs `react: reactElement`.

#### Verified `@effect/ui` `HelperImpl` Proxy Invariants
1. **No private fields / WeakMap checks on `HelperImpl`:** `HelperImpl` uses plain properties (`props`, `elements`, `runningFn`, `at`, `store`), so `Proxy` works cleanly with `Reflect.get(target, prop, receiver)`.
2. **Guard internal & reserved keys in the `get` trap:**
   - Return `Reflect.get(target, prop, receiver)` whenever:
     - `typeof prop !== "string"` (symbols)
     - `prop in target` (`props`, `queries`, `reads`, `slots`, `keepAlive`, `id`, `isRunning`, `lazy`, `el`, `text`, `react`, `Object.prototype` keys)
     - `prop.startsWith("~")` — **critical**: `Component` checks `h["~alive"]` on every child call; returning a tag builder for `"~alive"` would mark every child as keep-alive!
     - `prop === "then"` — prevents accidental thenable detection.
   - Otherwise, return a cached `createIntrinsicRoot(prop)` `ReactElementBuilder` root (using its real tag name `prop`, no `$react` wrapper, supporting `View.Shorthand` callable children and required-props calls).
3. **`h.keepAlive` works automatically:** `HelperImpl.prototype.keepAlive` does `const s = Object.create(this); s["~alive"] = ...`. When called on the `Proxy`, `s`'s prototype **is** the `Proxy`, so `s.div` hits the `Proxy` trap while `s["~alive"]` is read from `s` directly.
4. **`h.lazy` works automatically:** `proxy.lazy(fn, ...args)` invokes `fn(this, ...args)` with `this === proxy`, so memoized view helpers receive the proxied `h`.
5. **Reusable view functions (`H<Msg>`):** Receive `h` from the component's `view`, which is already proxied.

---

## Phased Implementation Plan

### Phase 1: Renderer-Agnostic Base Package (`src/package/` → `effect-ui-react`)
- [x] Implement `wrapHelper` `Proxy` in `internal/wrap-helper.ts` + `React.component` with `IntrinsicTags<Msg>` typed from `React.JSX.IntrinsicElements`.
- [x] Implement generic fluent `ReactElementBuilder` & `ReactComponentBuilder` (`.prop`, `.props`, `.dispatch`, component-only `.render`, `.ref`, `.children`, `View.Shorthand`) with disjoint prop partitioning and zero `h.dispatch`/`h.render`.
- [x] Unify `to-react-element.ts` so intrinsic tags and `h.react(...)` share one renderer-agnostic path (no HTML renames or DOM event switches).
- [x] Strip `react-dom` and `@effect/ui/html` imports out of `ReactHost.ts` and move internal helpers into `src/package/internal/`.
- [x] Export namespace modules `React` (`React.component`, `React.ref`, `React.Host`, `React.vocabulary`, `React.H`), `ReactHost` (`ReactHost.make`), and `ReactRefs` (`ReactRefs.lookup`).
- [x] Add `ReactHost.Options` hooks (`onBeforeDispatch`, `onAfterCommit`, `head`, `controlled`) and real `React.Host.afterCommit` waiting (resolved inside the approved `useIsomorphicLayoutEffect` post-commit).
- [x] Verify base package compiles and tests cleanly with **zero** `react-dom` / `@effect/ui/html` / `document` references (including `useImperativeHandle` refs, `h.keepAlive`, `slots`, `$boundary` bailout).

### Phase 2: DOM Subpath (`src/package/dom/` → `effect-ui-react/dom`)
- [x] Implement `ReactDomHost` (`make`, `renderInto`, `mount`, `mountEffect`, `ReactRoot`) on top of `ReactHost.make`, wiring:
  - `react-dom/client` `createRoot`,
  - controlled `<input>` / `<textarea>` caret restoration via `ReactHost.Options`'s `onBeforeDispatch` + `onAfterCommit` hooks,
  - scoped browser document services (`GlobalEvents`, `AnimationFrames`, `MediaQueries`, `Files`, `Images`, `Visibility`, `Connectivity`) via `BrowserHost.layer` (omitting `Renderer.Renderer` and `Html.Host`).
- [x] Implement `ReactDom.ref` and `ReactDomCommand` (`focus`, `blur`, `scrollIntoView`, `measure`, `select`, `requestSubmit`, `showPicker`, `waitForAnimations`) on top of `ReactRefs.lookup`.
- [x] Export `ReactDomHead`, `ReactDomSubscription`, `ReactDomRouter`, `ReactDomFiles`, `ReactDomImages`, `ReactDomKeyboard`, `ReactDomScheduler` from `src/package/dom/index.ts`.
- [ ] *(Planned follow-up)* Evaluate and layer an ergonomic DOM convenience wrapper in `effect-ui-react/dom` (`ReactDom`) over the base `React` builder (e.g. curated DOM helpers like `.className(...)` with token joining, `.style(...)`, `.id(...)`, `.disabled(...)`, `.value(...)`, `.checked(...)`) while keeping base `effect-ui-react` 100% renderer-agnostic.

### Phase 3: Update Example App & Test Suite
- [x] Migrate `src/components/react/*` to `React.component(...)` and the fluent builder syntax (`.prop`, `.props`, `.dispatch`, `.children`).
- [x] Migrate `src/main.ts` and `src/react-host.test.ts` to `ReactHost` / `ReactRefs` / `ReactDomHost` / `ReactDomCommand` from `effect-ui-react` and `effect-ui-react/dom`.
- [x] Update typechecks and tests to cover both `effect-ui-react` and `effect-ui-react/dom` (including the 3 previously-unsupported ref tests now passing with `ReactRefs.lookup` + `ReactDomCommand`, plus `useImperativeHandle`!).
- [x] Update `AGENTS.md` to reflect the `effect-ui-react` vs `effect-ui-react/dom` split, `React.component` / `ReactDom*` conventions, and fluent builder rules.

### Phase 4: Deferred / Tracked Features (`test.fails`)
Track these with `test.fails(...)` until implemented:
1. **`onMount` (`Mount.make` / `Mount.makeStream`)**: Implementable via `@effect/ui@9a74c82`'s `Host.runsMounts` function hook awaiting `React.Host.afterCommit` + `React.Host.resolve(node)` (no `flushSync`).
2. **`$.viewTransition`**: Implementable in `ReactDomHost` via `document.startViewTransition(() => Effect.runPromise(reactHost.afterCommit))` (no `flushSync`).
3. **`h.keepAlive` preserving React local `useState`**: Requires React 19.2 `<Activity mode="hidden">` (keeping detached kept boundaries mounted inside a hidden `<Activity>` slot rather than removing them from the React tree).
4. **SSR & Hydration**: Add `getServerSnapshot` to `useSyncExternalStore`, `renderToString`/`renderToPipeableStream`, and `hydrateRoot` support in `src/package/dom/`.
5. **HMR (`host.hot`)**: Wire Effect UI hot-swap hook with React Fast Refresh boundary stability.
6. **Runtime-backed `.render(...)` lifting**: Virtual `$prop` host nodes for static `.render(prop, view)` props and `dispatch` forwarding for dynamic render callbacks (deferred earlier).
