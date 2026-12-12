Use Conventional Commits (`type: description`, without a scope) for all commit messages.

Each unit test file must sit beside and exactly match its source file (`Foo.ts` → `Foo.test.ts`); add cases to that file instead of creating standalone test files for individual behaviors.

# Learning more about Effect

This repository uses the Effect Typescript library.

Before writing any Effect code, first read `node_modules/effect/AGENTS.md`
**completely**, and follow the links in the file when required.

If you need to learn more about particular Effect apis and concepts that the
guide doesn't cover, search through the source code in `node_modules/effect/src`.

# Monorepo layout and rendering conventions

- Workspace packages live under `packages/`:
  - `packages/effect-ui-react`: core library (`effect-ui-react`, `effect-ui-react/testing`, `effect-ui-react/dom`, `effect-ui-react/dom/server`, `effect-ui-react/dom/testing`, and `effect-ui-react/dom/testing/library`)
  - `packages/effect-ui-nitro`: NitroUI convenience components and `NitroHost` (`effect-ui-nitro`), a renderer adapter built on `effect-ui-react`
  - `packages/example-comparison`: side-by-side DOM (`effect/ui/kit`) vs React (`@base-ui/react`) shopping list app
  - `packages/example-react-router`: React Router v7 example using `h.component` on `<Route Component={...} />`
  - `packages/example-nitro-ui`: NitroUI iOS app (`EffectPizza`) driven by renderer-agnostic `effect-ui-react` (zero `react-dom`, zero React components)
  - `packages/example-raycast`: bare-bones Raycast extension whose command is a `ReactHost` `Root` rendering `@raycast/api` components
  - `packages/example-cloudscape`: Cloudscape (AWS's React-only design system) dashboard with app layout, charts, table and modal driven by Effect UI components
  - `packages/example-expo`: minimal JS-only Expo (Expo Go) app whose root is a `ReactHost` `Root` rendering React Native components
  - `packages/example-ssr`: Vite dev server rendering a component with `ReactDomServer.renderToString` and hydrating it in the browser with `ReactDomHost.hydrate`
  - `packages/example-embedded`: an existing plain React app (client-rendered only) that shows and hides a ticking Effect UI component made with `ReactDomHost.toReactComponent`. Its host React app (`src/main.tsx`) is the one place application code uses `.tsx` and JSX, since it stands in for an app that knows nothing about Effect UI; its Effect UI component stays in `.ts`
- `benchmark/js-framework-benchmark/` lives at the repository root (outside `packages/` and pnpm workspaces) so it is never picked up by workspace builds/tests or published with `effect-ui-react`.
- Use `.ts` files, not `.tsx`. JSX is disabled in TypeScript.
- The example apps share a pizzeria theme, but documentation (READMEs, guides, doc comments)
  does not: keep its examples neutral (products, counters, lists), never pizza-themed.
- Application code must render through `React.component` using intrinsic
  shorthands (`h.div`, `h.span`, ...), `h.el`, `h.event`, `h.render`, and
  `h.component`; never use JSX or React `createElement` in application code.
- Inside the library and its test fixtures, use React `createElement` when needed.
- Never use `Schema.Any`. Describe data with real schemas, and live objects that
  cannot be decoded (sources, navigation objects, data sources) with a `Schema.declare`
  guard and a precise type.
- Keep the base package (`packages/effect-ui-react/src/`, exported as `effect-ui-react`)
  100% renderer-agnostic: depend only on `effect` (`effect/ui`) and `react`, with
  zero imports from `react-dom`, `effect/ui/html`, or browser globals.
- Put all React DOM / browser host code, DOM commands, and browser services
  under `packages/effect-ui-react/src/dom/` (exported as `effect-ui-react/dom`).
- React app code imports from these, and nothing else from Effect UI:
  - `effect/ui` (and `effect/ui/testing`) ✅: components, commands, queries, refs (`Renderer.ref`) and the rest of base Effect UI
  - `effect-ui-react` ✅: `React.component`, the hosts, `ReactRefs`
  - `effect-ui-react/dom` ✅ only in a browser environment
  - `effect/ui/html` ✅ for browser utilities outside rendering, such as `HtmlKeyboard`; use `ReactDomCommand` from `effect-ui-react/dom` for element actions that need React refs and commits
  - `effect/ui/html` rendering APIs and `effect/ui/kit` ❌: these build DOM through Effect UI's own HTML host, not React
- Put server rendering (`react-dom/server`) under `packages/effect-ui-react/src/dom/server/`
  (exported as `effect-ui-react/dom/server`), not re-exported from `effect-ui-react/dom`,
  so browser bundles never pull in `react-dom/server`.
- Put renderer-agnostic test helpers (`act`, the Effect version of React's) under
  `packages/effect-ui-react/src/testing/` (exported as `effect-ui-react/testing`),
  not re-exported from `effect-ui-react`. They follow the same rules as the base package.
- Put React DOM test helpers (`ReactDomTest`) under `packages/effect-ui-react/src/dom/testing/`
  (exported as `effect-ui-react/dom/testing`), not re-exported from `effect-ui-react/dom`.
  They depend only on `react` and `react-dom`, never on Testing Library or a test runner.
- Put the Effect versions of Testing Library's `screen` and `userEvent` under
  `packages/effect-ui-react/src/dom/testing/library/` (exported as
  `effect-ui-react/dom/testing/library`), not re-exported from `effect-ui-react/dom/testing`.
  `@testing-library/dom` and `@testing-library/user-event` are optional peer dependencies,
  so nothing outside that folder may import them.
- Put all NitroUI convenience components and helpers in `packages/effect-ui-nitro/src/`
  (exported as `effect-ui-nitro`).
- Keep `effect-ui-react`'s public modules (`React`, `ReactHost`, `ReactRefs`, the `dom`
  modules) to what applications use. Builder and helper types, marker guards and other
  pieces only renderer adapters need stay in `internal/`, reached through the
  `effect-ui-react/internal/*` package export. Only renderer adapters (such as
  `effect-ui-nitro`) may import from it, never application code or examples.
- In library packages (`packages/effect-ui-react`, `packages/effect-ui-nitro`), import Effect modules via direct subpaths (`effect/Effect`, `effect/ui/View`, `effect/reactivity/Atom`) instead of barrels (`effect`, `effect/ui`, `effect/reactivity`) to keep bundle size low.

# End-to-end tests

- Each web example (`example-comparison`, `example-react-router`, `example-cloudscape`,
  `example-ssr`, `example-embedded`) has one Playwright file at `packages/<example>/e2e/*.e2e.ts`.
  The root `playwright.config.ts` has one project per example and starts that example's
  Vite dev server on its own port. Run them all with `pnpm test:e2e`, or one with
  `pnpm test:e2e --project <name>` (e.g. `cloudscape`).
- These tests check what a user of each app sees and does (adding a todo, filtering a
  table, liking a post). Never mention or assert on Effect UI or `effect-ui-react`
  concepts in them: no Models, messages, commands, queries, hosts, boundaries,
  `h.component`, or anything else about how the app is built. Find elements by role,
  label and visible text, as a user would. They exist to show the apps still work after
  library changes, so they must not change when the library's internals do.
- New web examples get an `e2e/` file and an entry in `playwright.config.ts`.

# Higher-level component conventions

When building higher-level components to be directly consumed, follow the `effect/ui` guidance of (see `node_modules/effect/AGENTS.md` for details):

| Pattern | When to use |
| --- | --- |
| Stateless view function (root is the hole) | Stateless wrapper around a single element where the caller adds children/modifiers to the root |
| Stateless view function (nested hole) | Stateless wrapper with a fixed outer frame and an inner hole |
| Component with `slots` | Child owns its frame and state, parent owns static content placed inside named areas |
| Headless component (`parts` + `view`) | Child owns behavior/coordination across multiple elements, parent draws all the markup |

# React host and synchronization conventions

- Name library helpers for the tree they appear in: `EffectUI.<Role>` (or `EffectUI(<Name>)` when wrapping one Effect component) as React components and contexts, `React.<Role>` as Effect UI components, while boundaries keep the Effect component's own name.
- Avoid `useRef`, `useEffect`, and `useLayoutEffect` in the React host and bridge.
  Subscribe React components to Effect UI state strictly with `useSyncExternalStore`.
  The only explicitly approved exception is the isomorphic `useLayoutEffect` in
  `packages/effect-ui-react/src/internal/host.ts` that invokes post-commit hooks
  (such as controlled input caret restoration in `effect-ui-react/dom`) and resolves
  `React.Host.afterCommit` waiters. Confirm with the user before introducing any
  additional exception.
- Avoid `WeakMap` and `WeakSet` in library and application code. Prefer
  host-instance or `HostNode`-scoped `Map`/`Set` caches or symbol brands.
  Confirm with the user before introducing any `WeakMap` or `WeakSet`.
- Avoid timing hacks and manual scheduling in library and application code
  (`queueMicrotask`, `requestAnimationFrame`, `setTimeout`, `setInterval`,
  `Promise.resolve().then(...)`, `flushSync`, `startTransition`,
  `MutationObserver`, `ResizeObserver`). All React bridge updates must flow
  synchronously from Effect UI's `commit()` callback into `useSyncExternalStore`
  listeners.
