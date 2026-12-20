import { expect, test } from "vitest"
import * as Index from "./index"

test("exports intended contracts", () => {
  expect(Object.keys(Index).sort()).toMatchInlineSnapshot(`
    [
      "React",
      "ReactHost",
      "ReactRefs",
    ]
  `)
  expect(Object.keys(Index.React).sort()).toMatchInlineSnapshot(`
    [
      "Host",
      "component",
      "event",
      "name",
      "vocabulary",
    ]
  `)
  expect(Object.keys(Index.ReactHost).sort()).toMatchInlineSnapshot(`
    [
      "Provider",
      "mount",
      "mountEffect",
      "toReactComponent",
    ]
  `)
  expect(Object.keys(Index.ReactRefs).sort()).toMatchInlineSnapshot(`
    [
      "lookup",
      "withRef",
    ]
  `)
})
