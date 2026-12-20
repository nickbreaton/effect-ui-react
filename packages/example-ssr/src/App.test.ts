// @vitest-environment happy-dom
import "@testing-library/jest-dom/vitest"
import { it } from "@effect/vitest"
import { Effect } from "effect"
import { ReactDomTest } from "effect-ui-react/dom/testing"
import { screen, userEvent } from "effect-ui-react/dom/testing/library"
import { expect } from "vitest"
import { App } from "./App"

it.effect("keeps a post liked when filtering it out and back in", () =>
  Effect.gen(function*() {
    yield* ReactDomTest.mount(App, {
      renderedAt: "12:00",
      posts: [
        { id: "1", title: "Making dough", likes: 3 },
        { id: "2", title: "Choosing tomatoes", likes: 7 }
      ]
    })

    const search = screen.getByRole("searchbox")
    yield* userEvent.click(screen.getByRole("button", { name: "♥ 3" }))
    yield* userEvent.type(search, "tomatoes")
    expect(screen.queryByText("Making dough")).not.toBeInTheDocument()
    expect(screen.getByText("Choosing tomatoes")).toBeVisible()

    yield* userEvent.clear(search)
    expect(screen.getByRole("button", { name: "♥ 4" })).toHaveAttribute("aria-pressed", "true")
  }))
