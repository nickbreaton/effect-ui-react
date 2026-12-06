import { expect, type Page, test } from "@playwright/test"

// Decodes two PNG screenshots in the browser and counts the pixels that differ.
const differingPixels = (page: Page, a: Buffer, b: Buffer) =>
  page.evaluate(async ([a, b]) => {
    const pixels = async (base64: string) => {
      const image = new Image()
      image.src = `data:image/png;base64,${base64}`
      await image.decode()
      const canvas = new OffscreenCanvas(image.width, image.height)
      const context = canvas.getContext("2d")!
      context.drawImage(image, 0, 0)
      return context.getImageData(0, 0, image.width, image.height)
    }
    const [first, second] = await Promise.all([pixels(a), pixels(b)])
    if (first.width !== second.width || first.height !== second.height) return Number.POSITIVE_INFINITY
    let count = 0
    for (let i = 0; i < first.data.length; i += 4) {
      if (first.data[i] !== second.data[i] || first.data[i + 1] !== second.data[i + 1] || first.data[i + 2] !== second.data[i + 2]) count++
    }
    return count
  }, [a.toString("base64"), b.toString("base64")] as const)

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false })

  test("the server sends the full page", async ({ page }) => {
    await page.goto("/")
    await expect(page.getByRole("heading", { level: 1, name: "Server-rendered posts" })).toBeVisible()
    await expect(page.getByText(/Rendered on the server at/)).toBeVisible()
    await expect(page.getByRole("listitem")).toHaveCount(3)
    await expect(page.getByRole("button", { name: "♥ 412" })).toBeVisible()
  })
})

test.describe("with JavaScript", () => {
  test("the page loads without console errors and without layout shift", async ({ page }) => {
    const errors: Array<string> = []
    page.on("console", (message) => {
      // The example has no favicon.
      if (message.type() === "error" && !message.text().includes("404")) errors.push(message.text())
    })
    page.on("pageerror", (error) => errors.push(error.message))

    await page.goto("/")
    await page.getByRole("button", { name: "♥ 412" }).click()
    await expect(page.getByRole("button", { name: "♥ 413" })).toBeVisible()

    const layoutShift = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          new PerformanceObserver((list) =>
            resolve(list.getEntries().reduce((sum, entry) => sum + (entry as unknown as { value: number }).value, 0))
          ).observe({ type: "layout-shift", buffered: true })
          setTimeout(() => resolve(0), 200)
        })
    )
    expect(layoutShift).toBe(0)
    expect(errors).toEqual([])
  })

  test("the page looks the same before and after scripts run", async ({ page, browser, request }) => {
    // Serve one response to both pages so the server timestamp matches.
    const html = await (await request.get("/")).text()
    const { baseURL } = test.info().project.use
    const shoot = async (javaScriptEnabled: boolean) => {
      const context = await browser.newContext({ baseURL, javaScriptEnabled, viewport: { width: 900, height: 700 } })
      const tab = await context.newPage()
      await tab.route("/", (route) => route.fulfill({ body: html, contentType: "text/html" }))
      await tab.goto("/")
      if (javaScriptEnabled) {
        // React marks the server markup once it has hydrated it.
        await tab.waitForFunction(() =>
          Object.keys(document.querySelector("main")!).some((key) => key.startsWith("__react"))
        )
      }
      const image = await tab.screenshot()
      await context.close()
      return image
    }
    const withoutScripts = await shoot(false)
    const withScripts = await shoot(true)
    await test.info().attach("without scripts", { body: withoutScripts, contentType: "image/png" })
    await test.info().attach("with scripts", { body: withScripts, contentType: "image/png" })
    expect(await differingPixels(page, withoutScripts, withScripts)).toBe(0)
  })

  test("liking a post toggles its count", async ({ page }) => {
    await page.goto("/")
    const like = page.getByRole("listitem").filter({ hasText: "Get the oven as hot as it goes" }).getByRole("button")
    await expect(like).toHaveText("♥ 8")
    await like.click()
    await expect(like).toHaveText("♥ 9")
    await expect(like).toHaveAttribute("aria-pressed", "true")
    await like.click()
    await expect(like).toHaveText("♥ 8")
  })

  test("number shortcuts toggle likes on visible posts and ignore typing", async ({ page }) => {
    await page.goto("/")
    const posts = page.getByRole("listitem")
    // An initial click also confirms the page is ready for interaction.
    await posts.nth(0).getByRole("button").click()
    await expect(posts.nth(0).getByRole("button")).toHaveText("♥ 413")

    for (let index = 0; index < 3; index++) {
      const like = posts.nth(index).getByRole("button")
      const pressed = await like.getAttribute("aria-pressed")
      await page.keyboard.press(`Shift+Digit${index + 1}`)
      await expect(like).toHaveAttribute("aria-pressed", pressed === "true" ? "false" : "true")
      await page.keyboard.press(`Shift+Digit${index + 1}`)
      await expect(like).toHaveAttribute("aria-pressed", pressed!)
    }

    const filter = page.getByPlaceholder("Filter posts")
    await filter.fill("oven")
    await filter.press("Shift+Digit1")
    await expect(filter).toHaveValue("oven!")
    await filter.fill("oven")
    await expect(posts.getByRole("button")).toHaveText("♥ 8")

    await filter.blur()
    await page.keyboard.press("1")
    await expect(posts.getByRole("button")).toHaveText("♥ 8")
    await page.keyboard.press("Shift+Digit1")
    await expect(posts.getByRole("button")).toHaveText("♥ 9")
    await page.keyboard.press("Shift+Digit2")
    await expect(posts.getByRole("button")).toHaveText("♥ 9")
  })

  test("the filter narrows the list and shows an empty state", async ({ page }) => {
    await page.goto("/")
    const filter = page.getByPlaceholder("Filter posts")
    await filter.fill("oven")
    await expect(page.getByRole("listitem")).toHaveCount(1)
    await expect(page.getByRole("listitem")).toContainText("as hot as it goes")

    await filter.fill("nothing like this")
    await expect(page.getByRole("listitem")).toHaveCount(0)
    await expect(page.getByText("No posts match.")).toBeVisible()
  })
})
