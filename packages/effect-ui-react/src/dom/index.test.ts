import { expect, test } from "vitest"
import * as Dom from "./index"

test("exports intended contracts", () => {
  expect(Object.keys(Dom).sort()).toMatchInlineSnapshot(`
    [
      "ReactDomCommand",
      "ReactDomHost",
    ]
  `)
  expect(Object.keys(Dom.ReactDomCommand).sort()).toMatchInlineSnapshot(`
    [
      "Blur",
      "Focus",
      "Measure",
      "RequestSubmit",
      "ScrollIntoView",
      "Select",
      "ShowPicker",
      "WaitForAnimations",
      "blur",
      "focus",
      "measure",
      "requestSubmit",
      "scrollIntoView",
      "select",
      "showPicker",
      "waitForAnimations",
    ]
  `)
  expect(Object.keys(Dom.ReactDomHost).sort()).toMatchInlineSnapshot(`
    [
      "hydrate",
      "hydrateEffect",
      "mount",
      "mountEffect",
      "toReactComponent",
    ]
  `)
})
