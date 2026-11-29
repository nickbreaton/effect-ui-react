import type { Renderer } from "@effect/ui"
import * as React from "../React"

/**
 * Declares a typed DOM element ref built on `React.ref`.
 */
export const ref = <K extends keyof HTMLElementTagNameMap>(
  name: string,
  _tag: K
): Renderer.Ref<HTMLElementTagNameMap[K]> => React.ref<HTMLElementTagNameMap[K]>(name)
