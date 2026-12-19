import { expect, test } from "vitest"
import * as Dom from "./index"

test("exports", () => {
  expect(Object.keys(Dom).sort()).toMatchInlineSnapshot(`
    [
      "ReactDomCommand",
      "ReactDomHost",
    ]
  `)
})
