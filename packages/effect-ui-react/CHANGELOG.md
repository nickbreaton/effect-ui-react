# Changelog

## Unreleased

### Breaking changes

- `React.vocabulary` no longer adds `h.el`, `h.event`, `h.render` and `h.component` by itself, and its type no longer promises them or tags such as `h.div`, which already failed at runtime. Define components with `React.component(options)` instead of `Component.withElements(React.vocabulary)(options)` or `Component.define({ ...options, elements: React.vocabulary })`. The `h` that Effect UI's `Scene` gives `slots` and a headless component's `view` has only Effect UI's own `h.el` too. ([#27](https://github.com/nickbreaton/effect-ui-react/pull/27))
- Reject `.ref(cond ? inputRef : divRef)` at compile time when the two Effect UI refs hold different element types, even if the component's `ref` takes any `HTMLElement`. Call `.ref(...)` in each branch instead. ([#27](https://github.com/nickbreaton/effect-ui-react/pull/27))

### Features

- Add `act` at `effect-ui-react/testing` and `ReactDomTest.mount` at `effect-ui-react/dom/testing` for React DOM component tests. ([#18](https://github.com/nickbreaton/effect-ui-react/pull/18))
- Add Effect wrappers for Testing Library (`screen`, `within`, `userEvent`, `waitFor`, `waitForElementToBeRemoved`) at `effect-ui-react/dom/testing/library`, with `@testing-library/dom` and `@testing-library/user-event` as optional peer dependencies. ([#20](https://github.com/nickbreaton/effect-ui-react/pull/20))

### Fixes

- Make tags such as `h.div` work in the `fallback` of a root, where they type-checked but failed. ([#27](https://github.com/nickbreaton/effect-ui-react/pull/27))
- Pass the element a headless component's view renders straight to React in `h.render(...)`, so libraries that merge props into it with `cloneElement` (such as Base UI's `render`) reach it. ([#27](https://github.com/nickbreaton/effect-ui-react/pull/27))
- Keep components passed with `h.component` or rendered by `h.render` callbacks children of the component whose view declared them, wherever React renders them. Shared state and locally provided services now come from there, matching where their requirements are type-checked, instead of from the nearest Effect component around them in the React tree. ([#27](https://github.com/nickbreaton/effect-ui-react/pull/27))
- Keep content React is still showing, such as a component passed with `h.component` during its exit animation, when headless siblings before it go away in the same update. ([#27](https://github.com/nickbreaton/effect-ui-react/pull/27))
- Ignore events from `h.render(...)` callback content once the element it was passed to is gone, as with that element's own events. ([#27](https://github.com/nickbreaton/effect-ui-react/pull/27))
- Interrupt a mount's body before releasing what it acquired when its element goes. Before, the body's `changes` ended first, so code after a loop over them still ran. ([#27](https://github.com/nickbreaton/effect-ui-react/pull/27))
- Stop `h` from turning `toJSON`, `asymmetricMatch` and keys that aren't valid tag names into elements, so it can be serialized and compared. ([#27](https://github.com/nickbreaton/effect-ui-react/pull/27))

### Performance

- Stop rendering a component again each time React mounts or unmounts an Effect component through its view, and drop the wrapper instance and subscription around each component placed with `h.component(Component)`. ([#27](https://github.com/nickbreaton/effect-ui-react/pull/27))

### Other changes

- Stop depending on Effect UI's internal implementation. This package now builds only on its public API, so an Effect update is less likely to break it. The supported range is still `effect@~4.2.1`. ([#27](https://github.com/nickbreaton/effect-ui-react/pull/27))
- Show Effect components that React mounts under a `React.Placements` child in Effect UI's tools, without a `React.Placement` around ones passed with `h.component(Component)`, and remove `EffectUI.HostContext` from React DevTools. ([#27](https://github.com/nickbreaton/effect-ui-react/pull/27))

## 0.5.1 (2026-12-12)

### Features

- Add `React.event(p, message)` to send messages from a headless component's `parts`, type-checked against the component's messages like `h.event`. ([#16](https://github.com/nickbreaton/effect-ui-react/pull/16))

### Other changes

- Reject `.attr()`, `.attrs()` and `.on()` on React view builders at compile time. Use `.props({ ... })`, with `h.event` (or `React.event` in `parts`) for handlers. ([#16](https://github.com/nickbreaton/effect-ui-react/pull/16))
- Ship TypeScript source files, declaration maps, and JavaScript source maps. ([#14](https://github.com/nickbreaton/effect-ui-react/pull/14))

## 0.5.0 (2026-12-10)

### Breaking changes

- Simplify `ReactHost` and `ReactDomHost` by removing `makeHost`, the deprecated `make` aliases, and low-level host types (`Instance`, `HostNode`, `Options`, `RootProps`, including `ReactDomHost`'s `renderInto` and `hydrateInto`). `ReactHost.mount` and `ReactHost.mountEffect` now take a `render` callback (`(element) => cleanup?`) instead of a host instance, registering any returned cleanup function on the Effect `Scope`, and `ReactHost.toReactComponent` no longer accepts `options.makeHost`. ([#11](https://github.com/nickbreaton/effect-ui-react/pull/11))
- Remove the positional `key` argument from `ReactHost.toReactComponent` and `ReactDomHost.toReactComponent`; they now take `(component, layer, options?)`. Suspense retries find their pending tree by the returned component's identity, so a key is only needed when several instances of the same returned component render at once: pass a stable, distinct `options.key` such as `{ key: (props) => props.id }`. In development, a warning is logged when two mounted instances share a key. ([#12](https://github.com/nickbreaton/effect-ui-react/pull/12))

### Features

- Share `Layer.MemoMap` across embedded `toReactComponent` subtrees: mounted host roots now expose their `Layer.CurrentMemoMap` to nested `toReactComponent`s, and a new renderer-agnostic `ReactHost.Provider` shares a `Layer.MemoMap` across disparate `toReactComponent` subtrees so shared `Layer` references are built once and ref-counted across their scopes. ([#9](https://github.com/nickbreaton/effect-ui-react/pull/9))
- Wrap roots rendered by `ReactDomHost.mount`, `ReactDomHost.mountEffect`, `ReactDomHost.hydrate`, and `ReactDomHost.hydrateEffect` in React `<StrictMode>`. ([#11](https://github.com/nickbreaton/effect-ui-react/pull/11))
- Add an optional `document` option to `ReactDomHost.toReactComponent`. ([#11](https://github.com/nickbreaton/effect-ui-react/pull/11))
- Give the components and contexts Effect UI adds to the React tree consistent names in React DevTools (`EffectUI.Root`, `EffectUI(<Name>)`, `EffectUI.Component`, `EffectUI.Render`, `EffectUI.HostContext`, `EffectUI.MemoMapContext`), and merge the separate root boundary into `EffectUI.Root`. ([#13](https://github.com/nickbreaton/effect-ui-react/pull/13))

## 0.4.1 (2026-12-08)

### Deprecations

- Rename `ReactHost.make` and `ReactDomHost.make` to `toReactComponent`. `make` still works as a deprecated alias. ([#8](https://github.com/nickbreaton/effect-ui-react/pull/8))

## 0.4.0 (2026-12-08)

### Fixes

- Support `effect@4.2.1` by migrating internal placement `reads` from `owner` to `provider`, adopting the 3-argument `runsMounts` contract, and bumping the `effect` peer dependency to `~4.2.1`. ([#3](https://github.com/nickbreaton/effect-ui-react/pull/3))

### Performance

- Import Effect modules via direct subpaths instead of barrels so bundlers can pull in only the Effect modules `effect-ui-react` uses, potentially reducing consumer bundle size. ([#2](https://github.com/nickbreaton/effect-ui-react/pull/2))
- Batch plain React props in `.props(...)` into a single builder copy instead of copying the builder and props record per property. ([#2](https://github.com/nickbreaton/effect-ui-react/pull/2))
- Reduce React bridge rendering and view-building overhead by switching element creation to `react/jsx-runtime`, avoiding unnecessary copies in child/prop builders and static `h.event(...)` handlers, skipping unchanged `h.lazy` subtrees without nested placements, and removing no-op controlled-input restore walks. ([#4](https://github.com/nickbreaton/effect-ui-react/pull/4))
- Lower host-tree memory footprint and update overhead by sharing empty node sentinels with copy-on-write, pruning event suspension on eventless subtrees, simplifying event binding caches, and raising the keyed child-replacement batch threshold to 32. ([#4](https://github.com/nickbreaton/effect-ui-react/pull/4))
- Replace internal placement atoms with a host-owned external store so apps no longer pull in Effect's `Atom` / `AtomRegistry` runtime unless they use it directly, reducing bundle size while preserving targeted updates, cleanup, and DevTools visibility. ([#6](https://github.com/nickbreaton/effect-ui-react/pull/6))

## 0.3.2 (2026-12-06)

### Breaking changes

- Remove the element builder's `.spread()` method. Destructure forwarded React props and use `.props()`, `.ref()`, `.key()`, and `.children()` as appropriate. Children and child callback results are now checked against the wrapped element's declared children type, with Effect views supported where React elements are accepted. ([5c25a84](https://github.com/nickbreaton/effect-ui-react/commit/5c25a84))

### Fixes

- Register `data-*` attribute support for intrinsic elements through the `IntrinsicProps` type augmentation in `effect-ui-react/dom`. ([a7111de](https://github.com/nickbreaton/effect-ui-react/commit/a7111de), [3073f39](https://github.com/nickbreaton/effect-ui-react/commit/3073f39), [dbd9a83](https://github.com/nickbreaton/effect-ui-react/commit/dbd9a83))

## 0.3.1 (2026-12-06)

### Fixes

- Render slot content passed through nested React props, including objects and arrays, while preserving child state and event handlers across parent updates. Empty slot content now allows React components to display their fallback content, and unchanged lazy content retains its identity. ([779eee5](https://github.com/nickbreaton/effect-ui-react/commit/779eee5))

## 0.3.0 (2026-12-06)

### Breaking changes

- Remove the unchanged browser API aliases from `effect-ui-react/dom`. Import their original modules directly from `effect/ui/html` ([584b333](https://github.com/nickbreaton/effect-ui-react/commit/584b333)):

  | Removed alias | Replacement |
  | --- | --- |
  | `ReactDomFiles` | `HtmlFiles` |
  | `ReactDomHead` | `HtmlHead` |
  | `ReactDomImages` | `HtmlImages` |
  | `ReactDomKeyboard` | `HtmlKeyboard` |
  | `ReactDomRouter` | `BrowserRouter` |
  | `ReactDomScheduler` | `HtmlScheduler` |
  | `ReactDomSubscription` | `HtmlSubscription` |

- Remove `ReactDomCommand.WaitForPaint` and `ReactDomCommand.waitForPaint`. Use `HtmlCommand.WaitForPaint` and `HtmlCommand.waitForPaint` from `effect/ui/html` instead. Keep using `ReactDomCommand` for element actions that need React refs and commits. ([584b333](https://github.com/nickbreaton/effect-ui-react/commit/584b333))

### Fixes

- Release event bindings when a subtree is removed so retained React callbacks no longer keep the host tree alive or dispatch events to detached nodes. Reinserting the subtree restores its current bindings. ([6ed1651](https://github.com/nickbreaton/effect-ui-react/commit/6ed1651))

### Performance

- Preserve cached lazy-view identities when no child placement changes are needed, avoiding unnecessary reconciliation. ([7fa0123](https://github.com/nickbreaton/effect-ui-react/commit/7fa0123))
- Allocate dispatch callbacks for dynamic views only when those views are rendered. ([7fa0123](https://github.com/nickbreaton/effect-ui-react/commit/7fa0123))
- Batch complete replacements of keyed children under intrinsic elements to avoid quadratic React placement work on large lists. Ordinary edits and reorders preserve surviving children's state, DOM nodes, and refs; imported React components continue to receive their original direct children. ([fc64b7f](https://github.com/nickbreaton/effect-ui-react/commit/fc64b7f))
- Mark the package as side-effect-free so bundlers can tree-shake unused modules. ([45ae0d9](https://github.com/nickbreaton/effect-ui-react/commit/45ae0d9))
