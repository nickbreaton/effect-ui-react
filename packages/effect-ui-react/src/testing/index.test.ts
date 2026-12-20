import { expect, test } from "vitest"
import * as Testing from "./index"

test("exports intended contracts", () => {
  expect(Object.keys(Testing).sort()).toMatchInlineSnapshot(`
    [
      "act",
    ]
  `)
})
