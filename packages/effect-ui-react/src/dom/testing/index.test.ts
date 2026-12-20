import { expect, test } from "vitest"
import * as DomTesting from "./index"

test("exports intended contracts", () => {
  expect(Object.keys(DomTesting).sort()).toMatchInlineSnapshot(`
    [
      "ReactDomTest",
    ]
  `)
  expect(Object.keys(DomTesting.ReactDomTest).sort()).toMatchInlineSnapshot(`
    [
      "mount",
    ]
  `)
})
