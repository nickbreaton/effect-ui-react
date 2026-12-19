import { expect, test } from "vitest"
import * as DomServer from "./index"

test("exports", () => {
  expect(Object.keys(DomServer).sort()).toMatchInlineSnapshot(`
    [
      "ReactDomServer",
    ]
  `)
})
