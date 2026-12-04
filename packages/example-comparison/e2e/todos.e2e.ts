import { expect, type Page, test } from "@playwright/test"

const panels = ["DOM renderer panel", "React renderer panel"] as const

const panel = (page: Page, name: (typeof panels)[number]) => page.getByRole("region", { name })

test.beforeEach(async ({ page }) => {
  await page.goto("/")
})

test("both panels show the seeded todos", async ({ page }) => {
  for (const name of panels) {
    const todos = panel(page, name)
    await expect(todos.getByRole("checkbox", { name: /Existing todo/ })).not.toBeChecked()
    await expect(todos.getByRole("checkbox", { name: /Another todo/ })).toBeChecked()
  }
})

for (const [from, to] of [panels, [...panels].reverse()]) {
  test(`a todo added in the ${from} shows up in both panels`, async ({ page }) => {
    const input = panel(page, from).getByRole("textbox", { name: "Add todo:" })
    await input.fill(`Buy milk from ${from}`)
    await input.press("Enter")

    await expect(input).toHaveValue("")
    for (const name of [from, to]) {
      await expect(panel(page, name).getByRole("checkbox", { name: new RegExp(`Buy milk from ${from}`) })).toBeVisible()
    }
  })
}

test("adding an empty todo shows an error until the user types", async ({ page }) => {
  const todos = panel(page, "React renderer panel")
  const input = todos.getByRole("textbox", { name: "Add todo:" })
  await input.press("Enter")
  await expect(todos.getByText("Enter a todo")).toBeVisible()

  await input.fill("Something")
  await expect(todos.getByText("Enter a todo")).toBeHidden()
})

test("toggling a todo updates it in both panels", async ({ page }) => {
  await panel(page, "React renderer panel").getByRole("checkbox", { name: /Existing todo/ }).click()
  for (const name of panels) {
    await expect(panel(page, name).getByRole("checkbox", { name: /Existing todo/ })).toBeChecked()
  }

  await panel(page, "DOM renderer panel").getByRole("checkbox", { name: /Existing todo/ }).click()
  for (const name of panels) {
    await expect(panel(page, name).getByRole("checkbox", { name: /Existing todo/ })).not.toBeChecked()
  }
})

test("clear completed removes finished todos and then disables itself", async ({ page }) => {
  const todos = panel(page, "React renderer panel")
  await todos.getByRole("button", { name: "[Clear Completed]" }).click()

  for (const name of panels) {
    await expect(panel(page, name).getByRole("checkbox", { name: /Another todo/ })).toHaveCount(0)
    await expect(panel(page, name).getByRole("checkbox", { name: /Existing todo/ })).toBeVisible()
  }
  await expect(todos.getByRole("button", { name: "[Clear Completed]" })).toBeDisabled()
})

test("todos survive a reload", async ({ page }) => {
  const input = panel(page, "DOM renderer panel").getByRole("textbox", { name: "Add todo:" })
  await input.fill("Remember me")
  await input.press("Enter")
  await expect(panel(page, "React renderer panel").getByRole("checkbox", { name: /Remember me/ })).toBeVisible()

  await page.reload()
  for (const name of panels) {
    await expect(panel(page, name).getByRole("checkbox", { name: /Remember me/ })).toBeVisible()
  }
})
