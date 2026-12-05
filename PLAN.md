# React Host Plan

## Remaining work

1. **Optional `effect/ui/html`-parity fluent DOM helpers (`effect-ui-react/dom`)**: Evaluate whether to add curated DOM convenience methods (`.className` with variadic falsy filtering, `.modal`, `.popover`, `.draggable`, `.dropTarget` post-commit hooks) on top of the fluent `ReactElementBuilder`.

2. **`Head` / `ReactDomHead` syncing to `document.head`**: Wire a default `document.head` applier in `ReactDomHost.makeHost` (mirroring `BrowserHost`'s `documentHead` syncing of `<title>`, `<meta>`, `<link>`) so defining `head:` on a `React.component` updates the live document automatically without manually passing `options.head`.

3. **`$.viewTransition`**: Implement `host.viewTransition` in `ReactDomHost` via `document.startViewTransition(() => Effect.runPromise(reactHost.afterCommit))` (no `flushSync`).

4. **`h.keepAlive` preserving React local `useState`**: Effect UI `Model`, `Subscriptions`, and `Queries` survive `keepAlive` via `createContainer`, but detaching a `HostNode` unmounts the underlying React subtree and resets local React `useState`. Preserve React subtree state with React 19.2 `<Activity mode="hidden">` (potentially).

5. **Headless component parts**: Support attaching behavioral `effect/ui` headless component parts (`View.ElementBuilder.part`) through `ReactElementBuilder`, including their handlers, refs and accessibility attributes.

6. **State-preserving hot reload**: Integrate Effect UI’s `host.hot` capability with development hot reload, keeping React component identities stable so compatible code updates preserve both Effect UI Models and React local state.

7. **Remaining public API decisions**: Builder/helper implementations and marker guards already live under `internal/`, with an adapter-only `internal/*` export. Review the remaining public host types (`HostNode`, `RootProps`, `Options`) for application need. Decide whether hydration should move to its own `ReactDomHydrate` module to match `HtmlHydrate`, and whether `ReactDomServer.renderToString` should become `renderToHtml` to match `HtmlServer`. Browser re-export decisions are tracked separately below.

8. **Re-evaluate the `ReactDom*` re-exports**: `ReactDomHead`, `ReactDomFiles`, `ReactDomImages`, `ReactDomKeyboard`, `ReactDomScheduler`, `ReactDomSubscription` and `ReactDomRouter` are each `export * from` an `effect/ui/html` module under a new name. For each, check whether it works unchanged under a React host or needs React-specific behaviour (for example `HtmlHead` with no `document.head` syncing, the head-syncing task above, or `BrowserRouter`'s link handling). Keep a `ReactDom*` module only where it adds or changes something; otherwise decide how apps should reach it, given that React apps never import `effect/ui/html`.

9. **Audit `Effect.run*` calls and `ManagedRuntime`**: Find every `Effect.runSync` / `runPromise` / `runFork` / `runCallback` (and `Runtime.run*`) in the library, `effect-ui-nitro` and the examples that is not at an application's top-level entry point, and replace each with an Effect that runs inside the caller's fiber or with the captured `Context`. Evaluate whether `ManagedRuntime` should be used anywhere at all. The goal: services, `Scope`s, fiber refs and memoized Layers built by the app are never lost or rebuilt because some code started a fresh run with an empty or stale context.

10. **Audit and support Story, Scene and Play testing**: Audit the three Effect UI testing levels against React components and implement any missing support:

    - **Story**: Drive `update` with messages and resolve Commands by hand, without a runtime or view; cover headless parts with `Story.parts`.
    - **Scene**: Drive the rendered view with controlled inputs for queries, child events and slots; support finding elements by role, label and text and interacting through React event handlers.
    - **Play**: Mount the real component tree with Commands and test Layers; support commit synchronization, refs and test-clock control, plus SSR/hydration helpers where applicable.

    Reuse existing internal tests and NitroUI’s renderer mock. Audit both DOM and renderer-agnostic adapters (such as NitroUI and Raycast), and document what already works, what requires React-specific helpers, and when to use each testing level versus Playwright e2e.
