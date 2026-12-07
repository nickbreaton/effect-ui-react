/**
 * Augmentable registry of intrinsic element tag names -> prop types exposed as
 * fluent shorthands on `h` (e.g. `h.div`, `h.span`) and accepted by `h.el(tag)`.
 *
 * Empty by default in the renderer-agnostic core (`effect-ui-react`). Renderer
 * subpaths (such as `effect-ui-react/dom`) and user apps augment this interface
 * to register their intrinsic elements.
 */
export interface IntrinsicElements {}

/**
 * Augmentable props shared by intrinsic elements (`h.el(tag)` and intrinsic
 * shorthands). React components use only their own declared prop types.
 */
export interface IntrinsicProps {}

/**
 * Augmentable registry of intrinsic element tag names that do not accept
 * children (such as HTML void elements registered by `effect-ui-react/dom`).
 */
export interface VoidIntrinsicElements {}
