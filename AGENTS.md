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
