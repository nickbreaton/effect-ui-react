# React Host Plan

## Remaining work

1. **Custom renderer integration guide**: Write a user-facing guide showing how to build a custom React renderer integration on `effect-ui-react`, including `ReactHost.makeHost`, renderer-specific intrinsic elements and void tags (e.g. React Three Fiber, Ink, custom web components), and `effect/ui`'s higher-level component patterns (stateless view functions, `slots`, headless `parts` + `view`).

2. **Optional `effect/ui/html`-parity fluent DOM helpers (`effect-ui-react/dom`)**: Evaluate whether to add curated DOM convenience methods (`.className` with variadic falsy filtering, `.modal`, `.popover`, `.draggable`, `.dropTarget` post-commit hooks) on top of the fluent `ReactElementBuilder`.

3. **`Head` / `ReactDomHead` syncing to `document.head`**: Wire a default `document.head` applier in `ReactDomHost.makeHost` (mirroring `BrowserHost`'s `documentHead` syncing of `<title>`, `<meta>`, `<link>`) so defining `head:` on a `React.component` updates the live document automatically without manually passing `options.head`.

4. **`$.viewTransition`**: Implement `host.viewTransition` in `ReactDomHost` via `document.startViewTransition(() => Effect.runPromise(reactHost.afterCommit))` (no `flushSync`).

5. **Streaming SSR & state hydration**: Add `renderToPipeableStream`, shipping Effect UI Model state rather than re-running `init` from props, and `Query` hydration window helpers.

6. **`h.keepAlive` preserving React local `useState`**: Effect UI `Model`, `Subscriptions`, and `Queries` survive `keepAlive` via `createContainer`, but detaching a `HostNode` unmounts the underlying React subtree and resets local React `useState`. Preserve React subtree state with React 19.2 `<Activity mode="hidden">`.

7. **Headless `Component` `parts` & HMR (`host.hot`)**: Expose a way to attach `effect/ui` headless component `parts` (`View.ElementBuilder.part`) through `ReactElementBuilder`, and wire Effect UI's `host.hot` swap hook with React Fast Refresh boundary stability.

8. **Analyze and reduce public exports**: Audit everything `effect-ui-react`, `effect-ui-react/dom`, `effect-ui-react/intrinsics` and `effect-ui-nitro` export, and cut the surface to what applications actually need. Decide: the thin `ReactDom*` re-exports over `effect/ui/html` (which would mean letting apps import `effect/ui/html` directly), whether hydration moves to its own `ReactDomHydrate` module to match `HtmlHydrate`, whether `ReactDomServer.renderToString` becomes `renderToHtml` to match `HtmlServer`, and which `ReactHost` types (`HostNode`, `RootProps`, `Options`) apps need.

9. **Audit `Effect.run*` calls and `ManagedRuntime`**: Find every `Effect.runSync` / `runPromise` / `runFork` / `runCallback` (and `Runtime.run*`) in the library, `effect-ui-nitro` and the examples that is not at an application's top-level entry point, and replace each with an Effect that runs inside the caller's fiber or with the captured `Context`. Evaluate whether `ManagedRuntime` should be used anywhere at all. The goal: services, `Scope`s, fiber refs and memoized Layers built by the app are never lost or rebuilt because some code started a fresh run with an empty or stale context.

10. **Re-evaluate the `ReactDom*` re-exports**: `ReactDomHead`, `ReactDomFiles`, `ReactDomImages`, `ReactDomKeyboard`, `ReactDomScheduler`, `ReactDomSubscription` and `ReactDomRouter` are each `export * from` an `effect/ui/html` module under a new name. For each, check whether it works unchanged under a React host or needs React-specific behaviour (for example `HtmlHead` with no `document.head` syncing, the head-syncing task above, or `BrowserRouter`'s link handling). Keep a `ReactDom*` module only where it adds or changes something; otherwise decide how apps should reach it, given that React apps never import `effect/ui/html`.

11. **Strong testing support**: Apps should be able to test React Effect UI components at every level without a browser driver. Base `Scene` / `TestHost` from `effect/ui/testing` already run `React.component` logic. Add the React counterparts of `effect/ui/html/testing` (`HtmlScene`, `HtmlPlay`, `HtmlLocator`, `TestHtmlHost`, `Ssr`, test browser services): render on a test React host, find elements by role, label and text, fire real events through the React tree (`h.event` callbacks included), await React's commit, check refs through `ReactRefs`, and test server rendering plus hydration. Cover renderer-agnostic hosts too (NitroUI, Raycast) so adapters can test their components without a device. Document the recommended split between `Scene` logic tests, rendered-component tests and Playwright e2e.
