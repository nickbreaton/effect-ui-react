// @vitest-environment happy-dom
import { Renderer } from "effect/ui"
import { Effect, Exit, Layer, Schema, Scope } from "effect"
import { act, createElement, StrictMode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { MemoryRouter } from "react-router"
import { expect, test } from "vitest"
import { React, ReactHost } from "effect-ui-react"
import { ReactDomHost } from "effect-ui-react/dom"
import { AppRoutes } from "./App"
import { NotesHandlersLayer } from "./notes-store"

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const flush = () => new Promise((resolve) => setTimeout(resolve, 15))

const MemoryRouterApp = React.component({
  name: "MemoryRouterApp",
  props: Schema.Struct({ initialEntry: Schema.String }),
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: {},
  view: (h) =>
    h.el(MemoryRouter)
      .props({ initialEntries: [h.props.initialEntry] })
      .children(AppRoutes(h, { props: {} }))
})

test("React Router mounts nested Effect UI routes via h.component, navigates via Link, and inherits Effect services", async () => {
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.append(element)

  const layer = ReactDomHost.mount(MemoryRouterApp, { initialEntry: "/" }, element).pipe(
    Layer.provide(NotesHandlersLayer)
  )

  try {
    await act(async () => {
      await Effect.runPromise(Layer.buildWithScope(layer, scope))
      await flush()
    })

    // Initial index route renders HomePage inside Layout's Outlet.
    expect(element.querySelector('[data-page="home"]')).not.toBeNull()
    expect(element.querySelector('[data-count="true"]')?.textContent).toBe("Count: 0")

    // Stateful updates inside HomePage work.
    await act(async () => {
      element.querySelector<HTMLButtonElement>('[data-action="increment"]')!.click()
      await flush()
    })
    expect(element.querySelector('[data-count="true"]')?.textContent).toBe("Count: 1")

    // Navigate to /notes via real React Router <Link>.
    const notesLink = Array.from(element.querySelectorAll("a")).find(
      (a) => a.textContent === "Notes"
    )!
    await act(async () => {
      notesLink.click()
      await flush()
    })

    expect(element.querySelector('[data-page="home"]')).toBeNull()
    expect(element.querySelector('[data-page="notes"]')).not.toBeNull()
    const input = element.querySelector<HTMLInputElement>('[data-input="note"]')!
    // Navigating to /notes auto-focuses the note input via React.ref + init command.
    expect(document.activeElement).toBe(input)

    // Blur and use the [Focus Input] button to re-focus via React.ref.
    input.blur()
    expect(document.activeElement).not.toBe(input)
    await act(async () => {
      element.querySelector<HTMLButtonElement>('[data-action="focus-note-input"]')!.click()
      await flush()
    })
    expect(document.activeElement).toBe(input)

    const initialNotes = Array.from(element.querySelectorAll('[data-note="true"]')).map(
      (li) => li.textContent
    )
    expect(initialNotes).toEqual([
      "- Routes mount Effect UI components via h.component",
      "- Effect services flow through React Router"
    ])

    // Submit a new note through Effect Command.Service inside the routed page.
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!
    await act(async () => {
      setter.call(input, "Added inside NotesPage")
      input.dispatchEvent(new Event("input", { bubbles: true }))
      await flush()
    })
    input.blur()
    expect(document.activeElement).not.toBe(input)
    await act(async () => {
      element.querySelector("form")!.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true })
      )
      await flush()
    })

    // Submitting re-focuses NoteInput via React.ref.
    expect(document.activeElement).toBe(input)

    const updatedNotes = Array.from(element.querySelectorAll('[data-note="true"]')).map(
      (li) => li.textContent
    )
    expect(updatedNotes).toContain("- Added inside NotesPage")

    // Navigate to /about and back to /notes — shared NotesStore preserves the added note.
    const aboutLink = Array.from(element.querySelectorAll("a")).find(
      (a) => a.textContent === "About"
    )!
    await act(async () => {
      aboutLink.click()
      await flush()
    })
    expect(element.querySelector('[data-page="about"]')).not.toBeNull()

    await act(async () => {
      notesLink.click()
      await flush()
    })
    const persistedNotes = Array.from(element.querySelectorAll('[data-note="true"]')).map(
      (li) => li.textContent
    )
    expect(persistedNotes).toContain("- Added inside NotesPage")
  } finally {
    await act(async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
    })
    element.remove()
  }
})

test("SSR renderToStaticMarkup renders matched React Router Effect UI route", async () => {
  const host = ReactHost.make()
  const scope = Effect.runSync(Scope.make())

  try {
    const fullLayer = Layer.mergeAll(host.layer, NotesHandlersLayer)
    const ctx = await Effect.runPromise(Layer.buildWithScope(fullLayer, scope))
    host.setContext(ctx)

    await Effect.runPromise(
      Renderer.mount(MemoryRouterApp, { initialEntry: "/about" }, host.container).pipe(
        Effect.provide(ctx),
        Effect.provideService(Scope.Scope, scope)
      )
    )

    const html = renderToStaticMarkup(createElement(host.Root))
    expect(html).toContain("effect-ui-react + react-router")
    expect(html).toContain('data-page="about"')
    expect(html).toContain("Built with effect-ui-react and React Router v7.")
  } finally {
    await Effect.runPromise(Scope.close(scope, Exit.void))
  }
})

test("form readers and collected reports cross routed React boundaries without losing field state", async () => {
  const StrictFormApp = React.component({
    name: "StrictFormApp",
    model: Schema.Null,
    message: Schema.Never
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => h.el(StrictMode).children(MemoryRouterApp(h, { props: { initialEntry: "/" } }))
  })
  const scope = Effect.runSync(Scope.make())
  const element = document.createElement("div")
  document.body.appendChild(element)
  const Main = ReactDomHost.mount(StrictFormApp, {}, element).pipe(Layer.provide(NotesHandlersLayer))
  const click = async (selector: string) => {
    await act(async () => {
      element.querySelector<HTMLElement>(selector)!.click()
      await flush()
    })
  }
  const enter = async (name: string, value: string) => {
    await act(async () => {
      const input = element.querySelector<HTMLInputElement>(`input[name="${name}"]`)!
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value)
      input.dispatchEvent(new Event("input", { bubbles: true }))
      await flush()
    })
  }
  const submit = async () => {
    await act(async () => {
      element.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
      await flush()
    })
  }
  const summary = () => element.querySelector('[data-form-summary="true"]')?.textContent

  try {
    await act(async () => {
      await Effect.runPromise(Layer.buildWithScope(Main, scope))
      await flush()
    })
    await click('a[href="/form"]')
    expect(element.querySelector('[data-page="form"]')).not.toBeNull()
    expect(summary()).toBe("0 of 2 fields ready")
    expect(element.querySelectorAll("[data-report]")).toHaveLength(2)
    expect(element.querySelector('[aria-invalid="true"]')).toBeNull()

    await submit()
    expect(element.querySelector('[role="alert"]')?.textContent).toBe("Check the highlighted fields.")
    expect(element.querySelectorAll('input[aria-invalid="true"]')).toHaveLength(2)
    expect(element.querySelector('[data-form-preview="true"]')).toBeNull()

    await enter("name", "Ada Lovelace")
    await enter("email", "not-an-email")
    expect(summary()).toBe("1 of 2 fields ready")
    await enter("email", "ada@example.com")
    expect(summary()).toBe("2 of 2 fields ready")
    const nameInput = element.querySelector('input[name="name"]')

    await click('[data-action="toggle-company"]')
    expect(summary()).toBe("2 of 3 fields ready")
    expect(element.querySelectorAll("[data-report]")).toHaveLength(3)
    expect(element.querySelector('input[name="name"]')).toBe(nameInput)
    expect((nameInput as HTMLInputElement).value).toBe("Ada Lovelace")
    await enter("company", "Analytical Engines")
    expect(summary()).toBe("3 of 3 fields ready")
    await submit()
    expect(element.querySelector('[data-form-preview="true"]')?.textContent).toContain("Analytical Engines")
    expect(element.querySelector('[data-form-preview="true"]')?.textContent).toContain("ada@example.com")

    await click('[data-action="toggle-read-only"]')
    expect(element.querySelector('[data-form-mode="true"]')?.textContent).toBe("Read-only mode")
    expect(element.querySelectorAll("input[readonly]")).toHaveLength(3)
    expect(element.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true)
    expect(element.querySelector<HTMLButtonElement>('[data-action="toggle-company"]')!.disabled).toBe(true)
    await click('[data-action="toggle-read-only"]')
    expect(element.querySelectorAll("input[readonly]")).toHaveLength(0)

    await click('[data-action="toggle-company"]')
    expect(summary()).toBe("2 of 2 fields ready")
    expect(element.querySelector('[data-report="company"]')).toBeNull()
    expect(element.querySelector('[data-form-preview="true"]')).toBeNull()
    expect(element.querySelector('input[name="name"]')).toBe(nameInput)
    await submit()
    expect(element.querySelector('[data-form-preview="true"]')?.textContent).toContain("Ada Lovelace")
    expect(element.querySelector('[data-form-preview="true"]')?.textContent).not.toContain("Analytical Engines")

    await click('a[href="/about"]')
    expect(element.querySelector('[data-page="form"]')).toBeNull()
    await click('a[href="/form"]')
    expect(summary()).toBe("0 of 2 fields ready")
    expect(element.querySelectorAll("[data-report]")).toHaveLength(2)
    expect(element.querySelector<HTMLInputElement>('input[name="name"]')!.value).toBe("")
    expect(element.querySelector('[data-form-preview="true"]')).toBeNull()
  } finally {
    await act(async () => { await Effect.runPromise(Scope.close(scope, Exit.void)) })
    element.remove()
  }
})
