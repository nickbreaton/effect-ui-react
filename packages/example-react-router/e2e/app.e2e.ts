import { expect, test } from "@playwright/test"

test("the header links move between pages", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("heading", { level: 1, name: "Home" })).toBeVisible()

  const nav = page.getByRole("navigation")
  for (const [link, heading, url] of [
    ["Notes", "Notes", "/notes"],
    ["Form", "Contact profile", "/form"],
    ["About", "About", "/about"],
    ["Home", "Home", "/"]
  ] as const) {
    await nav.getByRole("link", { name: link }).click()
    await expect(page).toHaveURL(url)
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible()
  }
})

test("pages load directly from their URL", async ({ page }) => {
  await page.goto("/about")
  await expect(page.getByRole("heading", { level: 1, name: "About" })).toBeVisible()
})

test("the home counter increments", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByText("Count: 0")).toBeVisible()
  await page.getByRole("button", { name: "[+1]" }).click()
  await page.getByRole("button", { name: "[+1]" }).click()
  await expect(page.getByText("Count: 2")).toBeVisible()
})

test("notes can be added, and the focus button focuses the input", async ({ page }) => {
  await page.goto("/notes")
  const input = page.getByRole("textbox", { name: "Add a note..." })

  await page.getByRole("button", { name: "[Focus Input]" }).click()
  await expect(input).toBeFocused()

  await input.fill("Write e2e tests")
  await page.getByRole("button", { name: "[Add]" }).click()
  await expect(page.getByRole("listitem").filter({ hasText: "Write e2e tests" })).toBeVisible()
})

test.describe("contact form", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/form")
  })

  test("reviewing an empty form flags every field", async ({ page }) => {
    await page.getByRole("button", { name: "Review profile" }).click()
    await expect(page.getByRole("alert")).toHaveText("Check the highlighted fields.")
    await expect(page.getByRole("textbox", { name: "Full name" })).toHaveAttribute("aria-invalid", "true")
    await expect(page.getByRole("textbox", { name: "Email address" })).toHaveAttribute("aria-invalid", "true")
    await expect(page.getByText("Enter a valid email address.")).toBeVisible()
  })

  test("progress counts valid fields and review shows a preview", async ({ page }) => {
    const progress = page.getByRole("complementary", { name: "Form progress" })
    await expect(progress).toContainText("0 of 2 fields ready")

    await page.getByRole("textbox", { name: "Full name" }).fill("Ada Lovelace")
    await expect(progress).toContainText("1 of 2 fields ready")
    await expect(progress).toContainText("Full name: Ready")

    await page.getByRole("textbox", { name: "Email address" }).fill("ada@example.com")
    await expect(progress).toContainText("2 of 2 fields ready")

    await page.getByRole("button", { name: "Review profile" }).click()
    const preview = page.getByRole("heading", { name: "Profile preview" }).locator("..")
    await expect(preview).toContainText("Ada Lovelace")
    await expect(preview).toContainText("ada@example.com")
    await expect(page.getByRole("alert")).toHaveCount(0)
  })

  test("the company field can be added and removed", async ({ page }) => {
    const progress = page.getByRole("complementary", { name: "Form progress" })
    await page.getByRole("button", { name: "Add company" }).click()
    await expect(page.getByRole("textbox", { name: "Company" })).toBeVisible()
    await expect(progress).toContainText("of 3 fields ready")

    await page.getByRole("button", { name: "Remove company" }).click()
    await expect(page.getByRole("textbox", { name: "Company" })).toHaveCount(0)
    await expect(progress).toContainText("of 2 fields ready")
  })

  test("read-only mode locks the fields until editing is enabled again", async ({ page }) => {
    const name = page.getByRole("textbox", { name: "Full name" })
    await page.getByRole("button", { name: "Make read-only" }).click()
    await expect(page.getByText("Read-only mode")).toBeVisible()
    await expect(name).not.toBeEditable()

    await page.getByRole("button", { name: "Enable editing" }).click()
    await expect(page.getByText("Editing enabled")).toBeVisible()
    await expect(name).toBeEditable()
  })
})
