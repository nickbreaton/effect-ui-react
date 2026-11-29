# React Host Architecture & Export Plan

## Goals

1. **Keep the base package (`effect-ui-react`) 100% renderer-agnostic.**
   - Base (`src/package/`, package `effect-ui-react`) depends **only** on `effect`, `@effect/ui`, and `react`.
   - Zero imports from `react-dom`, `@effect/ui/html`, or browser globals (`document`, `window`, `HTMLElement`).
   - Works identically across React DOM, React Three Fiber, Ink, custom React reconcilers, and SSR.
2. **Put anything DOM / React DOM-specific under `effect-ui-react/dom`.**
   - DOM subpath (`src/package/dom/`, package `effect-ui-react/dom`) layers `react-dom/client`, controlled-input caret restoration, DOM commands, and browser services on top of `effect-ui-react`.
   - Consumers **never** import directly from `@effect/ui/html` (`Html`, `HtmlCommand`, `HtmlHead`, `HtmlSubscription`, `BrowserHost`, `BrowserRouter`, etc.). `effect-ui-react/dom` may depend on `@effect/ui/html` internally where reuse makes sense, without leaking `BrowserHost` or the `"html"` vocabulary.
3. **Force React language everywhere.**
   - No HTML-to-React attribute translation (`ATTR_RENAMES`, `BOOLEAN_ATTRS`) and no custom DOM event translation layer.
   - Intrinsic tags use the exact same top-level props-object pattern as `h.react(Component, props)`, typed directly from React's registered `JSX.IntrinsicElements` and wired with `h.dispatch` and `h.render`.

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
    react-element.ts       # `reactElement`, `intrinsicElement`, `dispatchHandler`, `renderProp`, `ReactProps`
    render-view.ts         # Pure view conversion for `h.render` & function-as-child
    to-react-element.ts    # Unified `HostNode` -> `React.createElement` (no HTML renames/switches)
    wrap-helper.ts         # Proxy wrapper for `h` driving `React.JSX.IntrinsicElements`
  dom/
    index.ts                  # DOM subpath barrel (effect-ui-react/dom): exports ReactDom, ReactDomHost, ReactDomCommand, ReactDomHead, ReactDomSubscription, ReactDomRouter, ReactDomFiles, ReactDomImages, ReactDomKeyboard, ReactDomScheduler
    ReactDom.ts               # `ReactDom.ref` (typed HTMLElementTagNameMap helper over `React.ref`)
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
| **`React`** | `component`, `ref`, `Host` (service registered in `@effect/ui/Command` `FrameworkServices`), `HostService`, `name` (`"react"`), `vocabulary`, `Elements`, `Tags`, `IntrinsicTags`, `IntrinsicElement`, `H`, `ReactProps`, `ReactElement`, `DispatchHelper`, `RenderHelper`, `renderView` | Mirrors `Html.component` / `OpenTui.component` / `Native.component`; `React.component` wraps views in `$boundary` and wraps `h` in the intrinsic-tag `Proxy` |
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
| **`ReactDom`** | `ref` | Typed helper `ReactDom.ref(name, tag) -> Renderer.Ref<HTMLElementTagNameMap[K]>` built on `React.ref` |
| **`ReactDomHost`** | `make`, `mount`, `renderInto`, `ReactRoot`, `Options` | Wraps `ReactHost.make` with `createRoot`, controlled `<input>`/`<textarea>` caret restoration, `document` head sync, friendly `ReactRoot<V>` mount check, and scoped browser services (from `BrowserHost.layer` minus `Html.Host`) |
| **`ReactDomCommand`** | `Focus`/`focus`, `Blur`/`blur`, `ScrollIntoView`/`scrollIntoView`, `Measure`/`measure`, `Select`/`select`, `RequestSubmit`/`requestSubmit`, `ShowPicker`/`showPicker`, `WaitForAnimations`/`waitForAnimations`, `Rect`, `Found`, `Submitted`, `Opened`, `FocusOptions`, `ScrollOptions`, `SelectOptions` | Built on `ReactRefs.lookup` + `React.Host.afterCommit` — zero `flushSync`, works for newly-mounted and freshly-updated elements |
| **`ReactDomHead`** | `meta`, `link`, `lang`, `dir`, `jsonLd`, `htmlClass`, `bodyClass`, `htmlData`, `bodyData`, `reduce`, `merge`, `head`, `marker` | Syncs document head via `ReactDomHost`'s `head` hook with automatic Scope cleanup |
| **`ReactDomSubscription`** | `onDocument`, `shortcuts`, `keySequences`, `holdModal`, `onWindow`, `onCustomEvent`, `onAnimationFrame`, `onMediaQuery`, `onVisibility`, `onConnectivity`, `GlobalEvents`, `AnimationFrames`, `MediaQueries` | Backed by `ReactDomHost`'s scoped browser services layer |
| **`ReactDomRouter`** | `layer`, `layerHash`, `Options` | Wraps `BrowserRouter` |
| **`ReactDomFiles` / `ReactDomImages` / `ReactDomKeyboard` / `ReactDomScheduler`** | Full module re-exports | Wraps `HtmlFiles`, `HtmlImages`, `HtmlKeyboard`, `HtmlScheduler` so consumers never import `@effect/ui/html` |

---

## Proxy-Based JSX Intrinsic Tags Design

### Call Syntax (Unified Top-Level Props Pattern)

Every intrinsic tag follows the same top-level props-object pattern as `h.react(Component, props)`, using `h.dispatch` and `h.render` directly:

```ts
// Intrinsic JSX elements (HTML, SVG, R3F, custom elements — anything in React.JSX.IntrinsicElements)
h.div({
  className: "space-y-4",
  style: { marginTop: "1rem" },
  children: [
    h.form({
      onSubmit: h.dispatch((e) => {
        e.preventDefault()
        return TodoMessage.Added()
      }),
      children: [
        h.input({
          ref: DraftInput,
          type: "text",
          value: model.draft,
          onChange: h.dispatch((e) => TodoMessage.DraftChanged({ value: e.currentTarget.value }))
        }),
        h.button({
          type: "submit",
          disabled: model.draft.length === 0,
          children: "Add"
        })
      ]
    }),
    // Zero-prop shorthand still works when no props are required:
    h.hr(),
    // Custom React components use the exact same prop conventions:
    h.react(BaseUiInput, {
      ref: DraftInput,
      value: model.draft,
      onValueChange: h.dispatch((value) => TodoMessage.DraftChanged({ value }))
    })
  ]
})
```

### How the Proxy Works With `@effect/ui`'s `View.makeHelper`

Verified against `node_modules/@effect/ui/dist/View.js`:
- `View.makeHelper` (line 1088) runs `Object.assign(Made.prototype, elements.tags)` once per vocabulary. Putting a `Proxy` on `vocabulary.tags` alone will **not** intercept arbitrary intrinsic tag accesses on `h`.
- Instead, `component(...)` wraps `h` in `wrapHelper(h)` before calling `userView(wrapHelper(h), model)` (and similarly for headless `parts` if needed).
- `vocabulary.tags` only needs the static helpers (`react`, `dispatch`, `render`).

#### Verified `@effect/ui` `HelperImpl` Proxy Invariants
1. **No private fields / WeakMap checks on `HelperImpl`:** `HelperImpl` uses plain properties (`props`, `elements`, `runningFn`, `at`, `store`), so `Proxy` works cleanly with `Reflect.get(target, prop, receiver)`.
2. **Guard internal & reserved keys in the `get` trap:**
   - Return `Reflect.get(target, prop, receiver)` whenever:
     - `typeof prop !== "string"` (symbols)
     - `prop in target` (`props`, `queries`, `reads`, `slots`, `keepAlive`, `id`, `isRunning`, `lazy`, `el`, `react`, `dispatch`, `render`, `Object.prototype` keys)
     - `prop.startsWith("~")` — **critical**: `Component` checks `h["~alive"]` on every child call; returning a tag factory for `"~alive"` would mark every child as keep-alive!
     - `prop === "then"` — prevents accidental thenable detection.
   - Otherwise, return a cached intrinsic factory `getIntrinsicFactory(prop)` that delegates to `reactElement(prop as any, rawProps)` (creating a `$react` `HostNode` with `$component = prop` — the exact same path as `h.react`, with zero special-case DOM event switches!).
3. **`h.keepAlive` works automatically:** `HelperImpl.prototype.keepAlive` does `const s = Object.create(this); s["~alive"] = ...`. When called on the `Proxy`, `s`'s prototype **is** the `Proxy`, so `s.div(...)` hits the `Proxy` trap while `s["~alive"]` is read from `s` directly.
4. **`h.lazy` works automatically:** `proxy.lazy(fn, ...args)` invokes `fn(this, ...args)` with `this === proxy`, so memoized view helpers receive the proxied `h`.
5. **Reusable view functions (`H<Msg>`):** Receive `h` from the component's `view`, which is already proxied.

### TypeScript Type System (`React.JSX.IntrinsicElements`)

React 19 registers intrinsic elements under `React.JSX.IntrinsicElements` (`import type { JSX } from "react"`), which third-party renderers (React DOM, `@react-three/fiber`, custom elements) augment via `declare module "react" { namespace JSX { interface IntrinsicElements { ... } } }`.

```ts
import type { JSX } from "react"

type ReservedHelperKeys =
  | "props"
  | "el"
  | "isRunning"
  | "id"
  | "lazy"
  | "queries"
  | "reads"
  | "slots"
  | "keepAlive"
  | "react"
  | "dispatch"
  | "render"

export type IntrinsicElement<K extends keyof JSX.IntrinsicElements, Msg> =
  {} extends Omit<JSX.IntrinsicElements[K], "children" | "ref">
    ? {
        <const C extends View.Input<Msg, unknown> = never>(
          props: ReactProps<JSX.IntrinsicElements[K], Msg, C>
        ): View.Element<Msg, ChildRequirements<C>>
        (): View.Element<Msg, never>
      }
    : <const C extends View.Input<Msg, unknown> = never>(
        props: ReactProps<JSX.IntrinsicElements[K], Msg, C>
      ): View.Element<Msg, ChildRequirements<C>>

export type IntrinsicTags<Msg> = {
  readonly [K in Exclude<keyof JSX.IntrinsicElements, ReservedHelperKeys>]: IntrinsicElement<K, Msg>
}

export type Tags<Msg> = IntrinsicTags<Msg> & {
  readonly react: ReactElement<Msg>
  readonly dispatch: DispatchHelper<Msg>
  readonly render: RenderHelper<Msg>
}
```

#### Key Type-System Consequences
- **Automatic renderer support:** Whatever JSX intrinsic types are in scope in the consumer's `tsconfig` (`@types/react`, `@react-three/fiber`, custom element declarations) immediately appear on `h.<tag>(props)` with full prop, event, `ref`, `key`, and `children` inference.
- **Unified `to-react-element.ts`:** Both `h.div(props)` and `h.react(Comp, props)` emit `$react` nodes with `$component: "div" | Comp`, `$props`, `$hasRef`, and React event prop handlers (`onClick`, `onChange`, `onSubmit`, etc.) directly from `h.dispatch(...)`. All HTML attribute renames, boolean-attr tables, and DOM event payload switch blocks disappear completely.
- **Event propagation note:** Because `h.dispatch` binds React event props directly (`onClick`, `onSubmit`, etc.) without forcibly calling `event.stopPropagation()`, event bubbling matches standard React and Base UI expectations (consumers call `e.stopPropagation()` / `e.preventDefault()` explicitly inside `h.dispatch((e) => ...)` when needed).
- **Void elements (`input`, `br`, `img`, `hr`):** Because `ReactProps` checks `"children" extends keyof P` and React's `JSX.IntrinsicElements["input"]` includes optional `children?: undefined` (or `ReactNode` via `DOMAttributes`), we should check whether `ReactProps` needs a small refinement if we want `h.input({ children: ... })` rejected at compile time (optional; React itself warns at runtime).

---

## Phased Implementation Plan

### Phase 1: Renderer-Agnostic Base Package (`src/package/` → `effect-ui-react`)
- [ ] Strip `react-dom` and `@effect/ui/html` imports out of `ReactHost.ts` and `React.ts`.
- [ ] Export namespace modules `React` (`React.component`, `React.ref`, `React.Host`, `React.vocabulary`, `React.H`), `ReactHost` (`ReactHost.make`), and `ReactRefs` (`ReactRefs.lookup`).
- [ ] Implement `wrapHelper` `Proxy` in `internal/wrap-helper.ts` + `React.component` with `IntrinsicTags<Msg>` typed from `React.JSX.IntrinsicElements`.
- [ ] Unify `internal/react-element.ts` and `internal/to-react-element.ts` so intrinsic tags and `h.react(...)` share one `$react` path (`h.dispatch`, `h.render`, `key`, `ref`, `children`).
- [ ] Add `ReactHost.Options` hooks (`onBeforeDispatch`, `onAfterCommit`, `head`, `controlled`) and `React.Host` / `ReactRefs.lookup`.
- [ ] Verify base package compiles and tests cleanly with **zero** `react-dom` / `@effect/ui/html` / `document` references (including `useImperativeHandle` refs, custom JSX intrinsic augmentation typecheck, `h.keepAlive`, `h.lazy`, `slots`, `$boundary` bailout).

### Phase 2: DOM Subpath (`src/package/dom/` → `effect-ui-react/dom`)
- [ ] Implement `ReactDomHost` (`make`, `renderInto`, `mount`, `ReactRoot`) on top of `ReactHost.make`, wiring:
  - `react-dom/client` `createRoot`,
  - controlled `<input>` / `<textarea>` caret restoration via `ReactHost.Options`'s `onBeforeDispatch` + `onAfterCommit` hooks,
  - scoped browser document services (`GlobalEvents`, `AnimationFrames`, `MediaQueries`, `Files`, `Images`, `Visibility`, `Connectivity`) + `document` head sync via `BrowserHost.layer` (omitting `Html.Host`).
- [ ] Implement `ReactDom.ref` and `ReactDomCommand` (`focus`, `blur`, `scrollIntoView`, `measure`, `select`, `requestSubmit`, `showPicker`, `waitForAnimations`) on top of `ReactRefs.lookup`.
- [ ] Export `ReactDomHead`, `ReactDomSubscription`, `ReactDomRouter`, `ReactDomFiles`, `ReactDomImages`, `ReactDomKeyboard`, `ReactDomScheduler` from `src/package/dom/index.ts`.

### Phase 3: Update Example App & Test Suite
- [ ] Migrate `src/components/react/*` and `src/main.ts` to `React.component(...)`, Proxy JSX tag syntax (`h.div({ className: ..., children: ... })`, `h.form({ onSubmit: h.dispatch(...), children: ... })`), and `ReactDomHost` from `src/package/dom`.
- [ ] Update typechecks and tests to cover both `effect-ui-react` and `effect-ui-react/dom`.
- [ ] Update `AGENTS.md` to reflect the `effect-ui-react` vs `effect-ui-react/dom` split, `React.component` / `ReactDom*` conventions, and Proxy JSX tag rules.

### Phase 4: Deferred / Tracked Features (`test.fails`)
Track these with `test.fails(...)` until implemented:
1. **`onMount` (`Mount.make` / `Mount.makeStream`)**: Implementable via `@effect/ui@9a74c82`'s `Host.runsMounts` function hook awaiting `React.Host.afterCommit` + `React.Host.resolve(node)` (no `flushSync`).
2. **`$.viewTransition`**: Implementable in `ReactDomHost` via `document.startViewTransition(() => Effect.runPromise(reactHost.afterCommit))` (no `flushSync`).
3. **`h.keepAlive` preserving React local `useState`**: Requires React 19.2 `<Activity mode="hidden">` (keeping detached kept boundaries mounted inside a hidden `<Activity>` slot rather than removing them from the React tree).
4. **SSR & Hydration**: Add `getServerSnapshot` to `useSyncExternalStore`, `renderToString`/`renderToPipeableStream`, and `hydrateRoot` support in `src/package/dom/`.
5. **HMR (`host.hot`)**: Wire Effect UI hot-swap hook with React Fast Refresh boundary stability.
6. **Runtime-backed `h.render` / `renderView` lifting**: Virtual `$prop` host nodes for static `h.render(view)` props and `dispatch` forwarding for dynamic render callbacks (deferred earlier).
