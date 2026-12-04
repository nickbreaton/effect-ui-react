import { expect, type Page, test } from "@playwright/test"

const panels = ["DOM renderer panel", "React renderer panel"] as const
const seeded = ["Sauce", "Cheese", "Dough", "Pineapple"]

const panel = (page: Page, name: (typeof panels)[number]) => page.getByRole("region", { name })

test.beforeEach(async ({ page }) => {
  await page.goto("/")
})

test("both panels show the seeded items, none checked off", async ({ page }) => {
  for (const name of panels) {
    const list = panel(page, name)
    for (const item of seeded) {
      await expect(list.getByRole("checkbox", { name: new RegExp(item) })).not.toBeChecked()
    }
    await expect(list.getByRole("button", { name: "[Clear Completed]" })).toBeDisabled()
  }
})

for (const [from, to] of [panels, [...panels].reverse()]) {
  test(`an item added in the ${from} shows up in both panels`, async ({ page }) => {
    const input = panel(page, from).getByRole("textbox", { name: "Add item:" })
    await input.fill(`Basil from ${from}`)
    await input.press("Enter")

    await expect(input).toHaveValue("")
    for (const name of [from, to]) {
      await expect(panel(page, name).getByRole("checkbox", { name: new RegExp(`Basil from ${from}`) })).toBeVisible()
    }
  })
}

test("adding an empty item shows an error until the user types", async ({ page }) => {
  const list = panel(page, "React renderer panel")
  const input = list.getByRole("textbox", { name: "Add item:" })
  await input.press("Enter")
  await expect(list.getByText("Enter an item")).toBeVisible()

  await input.fill("Olives")
  await expect(list.getByText("Enter an item")).toBeHidden()
})

test("checking an item off updates it in both panels", async ({ page }) => {
  await panel(page, "React renderer panel").getByRole("checkbox", { name: /Sauce/ }).click()
  for (const name of panels) {
    await expect(panel(page, name).getByRole("checkbox", { name: /Sauce/ })).toBeChecked()
  }

  await panel(page, "DOM renderer panel").getByRole("checkbox", { name: /Sauce/ }).click()
  for (const name of panels) {
    await expect(panel(page, name).getByRole("checkbox", { name: /Sauce/ })).not.toBeChecked()
  }
})

test("clear completed removes checked-off items and then disables itself", async ({ page }) => {
  const list = panel(page, "React renderer panel")
  await list.getByRole("checkbox", { name: /Dough/ }).click()
  await list.getByRole("button", { name: "[Clear Completed]" }).click()

  for (const name of panels) {
    await expect(panel(page, name).getByRole("checkbox", { name: /Dough/ })).toHaveCount(0)
    await expect(panel(page, name).getByRole("checkbox", { name: /Pineapple/ })).toBeVisible()
  }
  await expect(list.getByRole("button", { name: "[Clear Completed]" })).toBeDisabled()
})

test("items survive a reload", async ({ page }) => {
  const input = panel(page, "DOM renderer panel").getByRole("textbox", { name: "Add item:" })
  await input.fill("Ham")
  await input.press("Enter")
  await expect(panel(page, "React renderer panel").getByRole("checkbox", { name: /Ham/ })).toBeVisible()

  await page.reload()
  for (const name of panels) {
    await expect(panel(page, name).getByRole("checkbox", { name: /Ham/ })).toBeVisible()
  }
})
