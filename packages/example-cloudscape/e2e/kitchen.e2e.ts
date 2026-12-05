import { expect, type Page, test } from "@playwright/test"

const table = (page: Page) => page.getByRole("table", { name: "Orders" })
const row = (page: Page, id: string) => table(page).getByRole("row").filter({ hasText: id })
const totals = (page: Page) => page.getByText(/^Orders\s*\d+\s*In the oven/)

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-05T12:00:00Z") })
  await page.clock.pauseAt(new Date("2026-12-05T12:00:01Z"))
  await page.goto("/")
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible()
})

test("the dashboard shows order totals and the orders table", async ({ page }) => {
  await expect(totals(page)).toContainText("Orders42")
  await expect(totals(page)).toContainText("In the oven5")
  await expect(page.getByRole("heading", { level: 2, name: "Orders (42)" })).toBeVisible()
  await expect(row(page, "#1001")).toContainText("delivered")
})

test("the time range control switches ranges", async ({ page }) => {
  const ranges = page.getByRole("toolbar", { name: "Time range" })
  await ranges.getByRole("button", { name: "7 days" }).click()
  await expect(ranges.getByRole("button", { name: "7 days" })).toHaveAttribute("aria-pressed", "true")
  await expect(ranges.getByRole("button", { name: "24 hours" })).toHaveAttribute("aria-pressed", "false")
})

test("filtering narrows the table and shows an empty state", async ({ page }) => {
  const search = page.getByRole("searchbox", { name: "Find orders" })
  await search.fill("#1031")
  await expect(page.getByText("1 matches").first()).toBeVisible()
  await expect(table(page).getByRole("row")).toHaveCount(2) // header + one match
  await expect(row(page, "#1031")).toBeVisible()

  await search.fill("no-such-order")
  await expect(page.getByText("Nothing matches this filter.")).toBeVisible()
})

test("an order moves from received to baking to delivered", async ({ page }) => {
  await expect(page.getByRole("button", { name: "Start baking" })).toBeDisabled()
  await page.getByRole("searchbox", { name: "Find orders" }).fill("#1031")
  await row(page, "#1031").getByRole("checkbox").check()
  await page.getByRole("button", { name: "Start baking" }).click()

  await expect(page.getByText("Baking 1 order.")).toBeVisible()
  await expect(row(page, "#1031")).toContainText("baking")
  await expect(totals(page)).toContainText("In the oven6")

  await row(page, "#1031").getByRole("checkbox").check()
  await page.getByRole("button", { name: "Mark delivered" }).click()
  await expect(page.getByText("Delivered 1 order.")).toBeVisible()
  await expect(row(page, "#1031")).toContainText("delivered")
  await expect(totals(page)).toContainText("In the oven5")
})

test("notifications can be dismissed", async ({ page }) => {
  await page.getByRole("searchbox", { name: "Find orders" }).fill("#1031")
  await row(page, "#1031").getByRole("checkbox").check()
  await page.getByRole("button", { name: "Start baking" }).click()
  const flash = page.getByText("Baking 1 order.")
  await expect(flash).toBeVisible()

  await page.getByRole("button", { name: /dismiss/i }).click()
  await page.clock.runFor(500)
  await expect(flash).toBeHidden()
})

test.describe("new order", () => {
  test("requires a customer", async ({ page }) => {
    await page.getByRole("button", { name: "New order" }).click()
    const dialog = page.getByRole("dialog")
    await dialog.getByRole("button", { name: /^Record order/ }).click()
    await expect(dialog.getByText("Enter a customer name.")).toBeVisible()

    await dialog.getByRole("button", { name: "Cancel" }).click()
    await expect(dialog).toBeHidden()
  })

  test("adds a received order and announces it", async ({ page }) => {
    await page.getByRole("button", { name: "New order" }).click()
    const dialog = page.getByRole("dialog")
    await dialog.getByPlaceholder("Ada").fill("Hopper")
    await dialog.getByRole("button", { name: /^Record order/ }).click()

    await expect(dialog).toBeHidden()
    await expect(page.getByText("Order #1043 for Hopper sent to Downtown.")).toBeVisible()
    await page.getByRole("searchbox", { name: "Find orders" }).fill("Hopper")
    await expect(row(page, "#1043")).toContainText("received")
    await expect(totals(page)).toContainText("Orders43")
  })
})


test("online orders arrive while a manual order is being entered", async ({ page }) => {
  await page.getByRole("button", { name: "New order" }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByPlaceholder("Ada").fill("Hopper")

  await page.clock.fastForward(5_000)
  await expect(totals(page)).toContainText("Orders43")
  await expect(dialog.getByPlaceholder("Ada")).toHaveValue("Hopper")
  await expect(dialog).toBeVisible()

  await dialog.getByRole("button", { name: /^Record order/ }).click()
  await expect(page.getByText("Order #1044 for Hopper sent to Downtown.")).toBeVisible()
  await expect(totals(page)).toContainText("Orders44")
  const search = page.getByRole("searchbox", { name: "Find orders" })
  await search.fill("Online customer")
  await expect(row(page, "#1043")).toContainText("received")
  await expect(row(page, "#1043")).toContainText("Margherita")

  await page.clock.fastForward(5_000)
  await expect(totals(page)).toContainText("Orders45")
  await expect(row(page, "#1045")).toContainText("Online customer 2")
  await search.fill("Hopper")
  await expect(row(page, "#1044")).toContainText("Hopper")
})
