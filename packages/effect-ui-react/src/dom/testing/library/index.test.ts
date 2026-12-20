import { expect, test } from "vitest"
import * as Library from "./index"

test("exports intended contracts", () => {
  expect(Object.keys(Library).sort()).toMatchInlineSnapshot(`
    [
      "screen",
      "userEvent",
      "waitFor",
      "waitForElementToBeRemoved",
      "within",
    ]
  `)
})
