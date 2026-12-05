import { expect, test } from "@playwright/test"

test("the pizza timer counts up while baking and starts over after baking again", async ({ page }) => {
  const errors: Array<string> = []
  page.on("console", (message) => {
    // The example has no favicon.
    if (message.type() === "error" && !message.text().includes("404")) errors.push(message.text())
  })
  page.on("pageerror", (error) => errors.push(error.message))

  await page.goto("/")
  const timer = page.getByRole("timer", { name: "pineapple timer" })
  const bakePizza = page.getByRole("checkbox", { name: "Bake pizza" })

  await expect(bakePizza).toBeChecked()
  await expect(timer).toHaveText("The pineapple pizza has been baking for 0 seconds")
  await expect(timer).toHaveText("The pineapple pizza has been baking for 2 seconds", { timeout: 5_000 })

  await bakePizza.uncheck()
  await expect(timer).toHaveCount(0)

  await bakePizza.check()
  await expect(timer).toHaveText("The pineapple pizza has been baking for 0 seconds")
  await expect(timer).toHaveText("The pineapple pizza has been baking for 1 second", { timeout: 5_000 })

  expect(errors).toEqual([])
})
