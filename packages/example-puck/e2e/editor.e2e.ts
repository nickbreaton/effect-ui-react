import { expect, type Page, test } from "@playwright/test"

const preview = (page: Page) => page.frameLocator("#preview-frame")

// Puck's preview only passes clicks through to the blocks in interactive mode.
const enterInteractiveMode = async (page: Page) => {
  await preview(page).getByText("1,284").waitFor()
  await page.keyboard.press("ControlOrMeta+i")
}

// Selects the hero block and returns its title field. Puck keeps the page's
// own "title" field on screen too, so pick the one that isn't the page title.
const heroTitleField = async (page: Page) => {
  await preview(page).getByRole("heading", { level: 1 }).click()
  const fields = page.getByRole("textbox", { name: "title" })
  await expect(fields).toHaveCount(2)
  for (const field of await fields.all()) {
    if ((await field.inputValue()) !== "Launch page") return field
  }
  throw new Error("Hero title field not found")
}

test.use({ viewport: { width: 1400, height: 900 } })

test.beforeEach(async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("heading", { level: 2, name: "Launch page" })).toBeVisible()
})

test("the editor lists the blocks and previews the starter page", async ({ page }) => {
  for (const block of ["Hero", "Subscriber count", "Pricing", "FAQ", "Signup form", "Two columns"]) {
    await expect(page.getByRole("button", { name: block, exact: true })).toBeVisible()
  }
  const frame = preview(page)
  await expect(frame.getByRole("heading", { level: 1 })).toBeVisible()
  await expect(frame.getByText("1,284")).toBeVisible()
  for (const plan of ["Hobby", "Team", "Scale"]) {
    await expect(frame.getByRole("heading", { level: 3, name: plan })).toBeVisible()
  }
})

test("editing a block's field updates the preview", async ({ page }) => {
  await (await heroTitleField(page)).fill("Spring launch")
  await expect(preview(page).getByRole("heading", { level: 1 })).toHaveText("Spring launch")
})

test.describe("interactive mode", () => {
  test.beforeEach(async ({ page }) => {
    await enterInteractiveMode(page)
  })

  test("pricing switches billing period and remembers the chosen plan", async ({ page }) => {
    const frame = preview(page)
    const team = frame.getByRole("article").filter({ has: frame.getByRole("heading", { name: "Team" }) })
    await expect(team).toContainText("$24")
    await expect(team).toContainText("/ month")

    await frame.getByRole("switch").click()
    await expect(team).toContainText("$240")
    await expect(team).toContainText("/ year")

    await team.getByRole("button", { name: "Choose" }).click()
    await expect(team.getByRole("button", { name: "Selected" })).toBeVisible()
  })

  test("FAQ items open one at a time", async ({ page }) => {
    const frame = preview(page)
    const first = frame.getByRole("button", { name: "Is this React? ›", exact: true })
    const second = frame.getByRole("button", { name: "Where does block state live? ›", exact: true })
    await expect(first).toHaveAttribute("aria-expanded", "true")

    await second.click()
    await expect(second).toHaveAttribute("aria-expanded", "true")
    await expect(first).toHaveAttribute("aria-expanded", "false")

    await second.click()
    await expect(second).toHaveAttribute("aria-expanded", "false")
  })

  test("signing up validates the email and bumps the subscriber count", async ({ page }) => {
    const frame = preview(page)
    const email = frame.getByPlaceholder("you@company.com")

    await email.fill("not an email")
    await frame.getByRole("button", { name: "Join the list" }).click()
    await expect(frame.getByText("That doesn't look like an email address.")).toBeVisible()
    await expect(email).toHaveAttribute("aria-invalid", "true")

    await email.fill("ada@example.com")
    await frame.getByRole("button", { name: "Join the list" }).click()
    await expect(frame.getByText("You're on the list.", { exact: false })).toBeVisible()
    await expect(frame.getByText("1,285")).toBeVisible()
    await expect(email).toHaveValue("")
  })
})

test("publishing makes the edits visible on the live page", async ({ page }) => {
  await (await heroTitleField(page)).fill("Spring launch")
  await expect(preview(page).getByRole("heading", { level: 1 })).toHaveText("Spring launch")

  // Puck renders its Publish control without a button role.
  await page.getByText("Publish", { exact: true }).click()
  await page.getByRole("button", { name: "View live · v1" }).click()

  await expect(page.getByText("Live page · published 1 time")).toBeVisible()
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Spring launch")
  await expect(page.getByText("1,284")).toBeVisible()

  await page.getByRole("button", { name: "Back to editor" }).click()
  await expect(page.getByRole("heading", { level: 2, name: "Launch page" })).toBeVisible()
})

test("the live page shows the starter page before anything is published", async ({ page }) => {
  await page.getByRole("button", { name: "View live" }).click()
  await expect(page.getByText("nothing published yet")).toBeVisible()
  await expect(page.getByRole("heading", { level: 3, name: "Team" })).toBeVisible()
})
