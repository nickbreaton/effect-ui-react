import { expect, test } from "vitest"
import * as Testing from "./index"

test("exports", () => {
  expect(Object.keys(Testing).sort()).toMatchInlineSnapshot(`
    [
      "act",
    ]
  `)
})
