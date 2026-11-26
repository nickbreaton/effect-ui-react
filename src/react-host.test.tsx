// @vitest-environment happy-dom
import { Renderer } from "@effect/ui"
import { Effect, Exit, Scope } from "effect"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { MemoryRouter } from "react-router"
import { expect, test } from "vitest"
import { App } from "./app"
import { createReactHost } from "./package"

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

test("calendar, Radix dialog, and routing work through the generic React host", async () => {
  const renderer = createReactHost()
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)
  const root = createRoot(element)

  try {
    const app = await Effect.runPromise(
      Renderer.mount(App, {}, renderer.container).pipe(
        Effect.provideService(Renderer.Renderer, { host: renderer.host }),
        Scope.provide(scope)
      )
    )
    await act(async () => { root.render(<MemoryRouter><renderer.Root /></MemoryRouter>) })

    const buttons = element.querySelectorAll("button")
    expect(buttons.length).toBeGreaterThan(3)
    expect(element.querySelector("main")?.className).toBe("app")
    expect(element.textContent).toContain("This child uses the Effect UI HTML API.")

    await act(async () => { buttons[2].click() })
    expect(buttons[2].textContent).toBe("React local count: 1")

    await act(async () => {
      buttons[0].click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(app.model()).toMatchObject({ count: 1, selectedDate: null })
    expect(element.querySelector("section p")?.textContent).toBe("Effect UI count: 1")
    expect(buttons[2].textContent).toBe("React local count: 1")
    expect(element.querySelectorAll("button")[2]).toBe(buttons[2])

    await act(async () => {
      buttons[1].click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(app.model()).toMatchObject({ count: 2, selectedDate: null })
    expect(element.querySelector("section p")?.textContent).toBe("Effect UI count: 2")

    const calendar = element.querySelector('[aria-label="Calendar demo"]')!
    const day = calendar.querySelector<HTMLButtonElement>(".rdp-day_button")!
    expect(day).not.toBeNull()
    await act(async () => {
      day.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(app.model()?.selectedDate).toBeInstanceOf(Date)
    expect(calendar.querySelector('p[role="status"]')?.textContent).toBe(
      `Selected date: ${app.model()!.selectedDate!.toLocaleDateString()}`
    )
    expect(calendar.querySelector('[aria-selected="true"]')).not.toBeNull()

    // DayPicker's internal navigation state survives an Effect UI update.
    const nextMonth = calendar.querySelector<HTMLButtonElement>('[aria-label="Go to the Next Month"]')!
    await act(async () => { nextMonth.click() })
    const month = calendar.querySelector(".rdp-month_caption")?.textContent
    await act(async () => {
      buttons[0].click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(calendar.querySelector(".rdp-month_caption")?.textContent).toBe(month)

    await act(async () => {
      Array.from(calendar.querySelectorAll("button")).find((b) => b.textContent === "Clear date")!.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(app.model()?.selectedDate).toBeNull()
    expect(calendar.querySelector('p[role="status"]')?.textContent).toBe("No date selected.")
    expect(calendar.querySelector('[aria-selected="true"]')).toBeNull()

    const click = async (target: HTMLElement) => {
      await act(async () => {
        target.click()
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      // Radix restores focus on a timer after React commits the unmount.
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
    }
    const router = element.querySelector('[aria-label="Router demo"]')!
    const detailsLink = router.querySelector<HTMLAnchorElement>('a[href="/details/calendar"]')!
    await click(detailsLink)
    expect(router.textContent).toContain("Details for calendar")
    expect(detailsLink.getAttribute("aria-current")).toBe("page")
    await click(buttons[0])
    expect(router.textContent).toContain("Details for calendar")
    await click(router.querySelector<HTMLButtonElement>("button")!)
    expect(router.textContent).toContain("This route is rendered by React Router")

    const trigger = Array.from(element.querySelectorAll("button")).find((b) => b.textContent === "Open dialog")!
    await act(async () => { trigger.focus() })
    await click(trigger)
    expect(app.model()?.dialogOpen).toBe(true)
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!
    expect(dialog).not.toBeNull()
    expect(element.contains(dialog)).toBe(false) // Rendered through a body portal.
    expect(dialog.textContent).toContain("Hello from Radix UI")
    expect(dialog.contains(document.activeElement)).toBe(true)

    const countBeforeDialogClick = app.model()!.count
    await click(Array.from(dialog.querySelectorAll("button")).find((b) => b.textContent === "Increment inside dialog")!)
    expect(app.model()!.count).toBe(countBeforeDialogClick + 1)
    expect(document.querySelector('[role="dialog"]')).toBe(dialog)
    await click(Array.from(dialog.querySelectorAll("button")).find((b) => b.textContent === "Close dialog")!)
    expect(app.model()?.dialogOpen).toBe(false)
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(document.activeElement).toBe(trigger)

    await click(trigger)
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(app.model()?.dialogOpen).toBe(false)
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
      root.unmount()
    })
    element.remove()
  }
  expect(renderer.container.children).toHaveLength(0)
})

test("host supports moving and removing existing nodes", () => {
  const { host, container } = createReactHost()
  const a = host.createElement("div")
  const b = host.createElement("span")
  host.insertBefore(container, a, undefined)
  host.insertBefore(container, b, undefined)
  host.insertBefore(container, b, a)
  expect(container.children).toEqual([b, a])
  expect(host.parentOf(b)).toBe(container)
  expect(host.nextOf(b)).toBe(a)
  host.remove(b)
  expect(container.children).toEqual([a])
  expect(host.parentOf(b)).toBeUndefined()
})
