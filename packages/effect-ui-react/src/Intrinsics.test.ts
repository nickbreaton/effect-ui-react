import { expect, test } from "vitest"
import * as Intrinsics from "./Intrinsics"

test("exports", () => {
  expect(Object.keys(Intrinsics).sort()).toMatchInlineSnapshot(`[]`)
})
