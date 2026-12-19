import { expect, test } from "vitest"
import * as DomTesting from "./index"

test("exports", () => {
  expect(Object.keys(DomTesting).sort()).toMatchInlineSnapshot(`
    [
      "ReactDomTest",
    ]
  `)
})
