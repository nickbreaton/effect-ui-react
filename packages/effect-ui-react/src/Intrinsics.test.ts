import { expect, test } from "vitest"
import * as Intrinsics from "./Intrinsics"

test("exports intended contracts", () => {
  expect(Object.keys(Intrinsics).sort()).toMatchInlineSnapshot(`[]`)
})
