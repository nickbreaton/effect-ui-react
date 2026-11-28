# Learning more about Effect

This repository uses the Effect Typescript library.

Before writing any Effect code, first read `node_modules/effect/AGENTS.md`
**completely**, and follow the links in the file when required.

If you need to learn more about particular Effect apis and concepts that the
guide doesn't cover, search through the source code in `node_modules/effect/src`.

# Rendering conventions

Use `.ts` files, not `.tsx`. JSX is disabled in TypeScript.
Application code must render through Effect UI builders and `h.react`;
never use JSX or React `createElement` in application code.
Inside the library and its test fixtures, use React `createElement` when needed.

# React host and synchronization conventions

- Avoid `useRef`, `useEffect`, and `useLayoutEffect` in the React host and bridge.
  Subscribe React components to Effect UI state strictly with `useSyncExternalStore`.
  The only explicitly approved exception is the isomorphic `useLayoutEffect` in
  `src/package/react-host.ts` that restores controlled input caret selection
  post-commit. Confirm with the user before introducing any additional exception.
- Avoid timing hacks and manual scheduling in library and application code
  (`queueMicrotask`, `requestAnimationFrame`, `setTimeout`, `setInterval`,
  `Promise.resolve().then(...)`, `flushSync`, `startTransition`,
  `MutationObserver`, `ResizeObserver`). All React bridge updates must flow
  synchronously from Effect UI's `commit()` callback into `useSyncExternalStore`
  listeners.
