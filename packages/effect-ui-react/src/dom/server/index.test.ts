import { expect, test } from "vitest"
import * as DomServer from "./index"

test("exports intended contracts", () => {
  expect(Object.keys(DomServer).sort()).toMatchInlineSnapshot(`
    [
      "ReactDomServer",
    ]
  `)
  expect(Object.keys(DomServer.ReactDomServer).sort()).toMatchInlineSnapshot(`
    [
      "renderToString",
    ]
  `)
})
