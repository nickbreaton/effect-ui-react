import { expect, test } from "vitest"
import * as Index from "./index"

test("exports", () => {
  expect(Object.keys(Index).sort()).toMatchInlineSnapshot(`
    [
      "React",
      "ReactHost",
      "ReactRefs",
    ]
  `)
})
