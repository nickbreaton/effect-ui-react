import { expect, type Page, test } from "@playwright/test"

const table = (page: Page) => page.getByRole("table", { name: "Instances" })
const row = (page: Page, name: string) => table(page).getByRole("row").filter({ hasText: name })
const totals = (page: Page) => page.getByText(/^Instances\s*\d+\s*Running/)

test.beforeEach(async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible()
})

test("the dashboard shows fleet totals and the instances table", async ({ page }) => {
  await expect(totals(page)).toContainText("Instances42")
  await expect(totals(page)).toContainText("Running33")
  await expect(page.getByRole("heading", { level: 2, name: "Instances (42)" })).toBeVisible()
  await expect(row(page, "api-01")).toContainText("running")
})

test("the time range control switches ranges", async ({ page }) => {
  const ranges = page.getByRole("toolbar", { name: "Time range" })
  await ranges.getByRole("button", { name: "7 days" }).click()
  await expect(ranges.getByRole("button", { name: "7 days" })).toHaveAttribute("aria-pressed", "true")
  await expect(ranges.getByRole("button", { name: "24 hours" })).toHaveAttribute("aria-pressed", "false")
})

test("filtering narrows the table and shows an empty state", async ({ page }) => {
  const search = page.getByRole("searchbox", { name: "Find instances" })
  await search.fill("api-01")
  await expect(page.getByText("1 matches").first()).toBeVisible()
  await expect(table(page).getByRole("row")).toHaveCount(2) // header + one match
  await expect(row(page, "api-01")).toBeVisible()

  await search.fill("no-such-instance")
  await expect(page.getByText("Nothing matches this filter.")).toBeVisible()
})

test("stopping a selected instance updates the table, totals and notifications", async ({ page }) => {
  await expect(page.getByRole("button", { name: "Stop", exact: true })).toBeDisabled()
  await row(page, "api-01").getByRole("checkbox").check()
  await page.getByRole("button", { name: "Stop", exact: true }).click()

  await expect(page.getByText("Stopped 1 instance.")).toBeVisible()
  await expect(row(page, "api-01")).toContainText("stopped")
  await expect(totals(page)).toContainText("Running32")

  await row(page, "api-01").getByRole("checkbox").check()
  await page.getByRole("button", { name: "Start", exact: true }).click()
  await expect(page.getByText("Started 1 instance.")).toBeVisible()
  await expect(row(page, "api-01")).toContainText("running")
  await expect(totals(page)).toContainText("Running33")
})

// Known bug: dismissing throws "onDismiss is not a function", because the
// handler sits inside the Flashbar's `items` array. Remove `fixme` once fixed.
test.fixme("notifications can be dismissed", async ({ page }) => {
  await row(page, "api-01").getByRole("checkbox").check()
  await page.getByRole("button", { name: "Stop", exact: true }).click()
  const flash = page.getByText("Stopped 1 instance.")
  await expect(flash).toBeVisible()

  await page.getByRole("button", { name: /dismiss/i }).click()
  await expect(flash).toBeHidden()
})

test.describe("launch instance", () => {
  test("requires a name", async ({ page }) => {
    await page.getByRole("button", { name: "Launch instance" }).click()
    const dialog = page.getByRole("dialog")
    await dialog.getByRole("button", { name: "Launch", exact: true }).click()
    await expect(dialog.getByText("Enter a name.")).toBeVisible()

    await dialog.getByRole("button", { name: "Cancel" }).click()
    await expect(dialog).toBeHidden()
  })

  test("adds a pending instance and announces it", async ({ page }) => {
    await page.getByRole("button", { name: "Launch instance" }).click()
    const dialog = page.getByRole("dialog")
    await dialog.getByPlaceholder("web-05").fill("web-99")
    await dialog.getByRole("button", { name: "Launch", exact: true }).click()

    await expect(dialog).toBeHidden()
    await expect(page.getByText(/Launching web-99 in/)).toBeVisible()
    await page.getByRole("searchbox", { name: "Find instances" }).fill("web-99")
    await expect(row(page, "web-99")).toContainText("pending")
    await expect(totals(page)).toContainText("Instances43")
  })
})
