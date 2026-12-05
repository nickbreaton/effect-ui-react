// @vitest-environment happy-dom
import { Renderer } from "effect/ui"
import { Effect, Exit, Layer, Schema, Scope } from "effect"
import { act, createElement } from "react"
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
    // Navigating to /notes auto-focuses the note input via Renderer.ref + init command.
    expect(document.activeElement).toBe(input)

    // Blur and use the [Focus Input] button to re-focus via Renderer.ref.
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

    // Submitting re-focuses NoteInput via Renderer.ref.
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
  const host = ReactHost.makeHost()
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
