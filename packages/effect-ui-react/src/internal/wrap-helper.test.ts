import * as View from "effect/ui/View"
import { expect, test } from "vitest"
import { reactEl } from "./react-element"
import { wrapHelper } from "./wrap-helper"

const wrap = (helper: object = {}) => wrapHelper(helper) as Record<string, any>

test("any tag name is a shorthand for that element", () => {
  const h = wrap()
  for (const tag of ["div", "h1", "my-element", "svg:rect", "RCTView"]) {
    expect(View.toNode(h[tag]("text"))).toMatchObject({ _tag: "Element", tag })
    expect(h[tag]).toBe(h[tag])
  }
})

test("the helper's own members come before tags", () => {
  const text = () => {}
  expect(wrap({ text }).text).toBe(text)
  expect(wrap(Object.create({ text })).text).toBe(text)
})

test("React's `h.el` takes the place of Effect UI's", () => {
  const el = () => {}
  expect(wrap({ el }).el).toBe(reactEl)
})

test("keys that aren't tag names are left alone", () => {
  const h = wrap()
  for (const key of ["then", "toJSON", "asymmetricMatch", "$$typeof", "~effect", "@@iterator", "a b", "1", ""]) {
    expect(h[key]).toBeUndefined()
  }
  expect((h as any)[Symbol.iterator]).toBeUndefined()
})

test("a helper can be serialized, compared and returned from async code", async () => {
  const h = wrap({ id: 1 })
  expect(JSON.stringify(h)).toBe(`{"id":1}`)
  expect(h).toEqual({ id: 1 })
  expect(await h).toBe(h)
})
