// @vitest-environment happy-dom
import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Effect } from "effect"
import { ReactDomTest } from "effect-ui-react/dom/testing"
import { Story } from "effect/ui/testing"
import { expect, test } from "vitest"
import { App, AppMessage, type AppProps } from "./App"

const sampleProps: AppProps = {
  renderedAt: "2026-01-01T00:00:00Z",
  posts: [
    { id: "1", title: "Wood-fired basics", likes: 3 },
    { id: "2", title: "Sourdough starters", likes: 5 }
  ]
}

test("story: likes toggle and the filter updates", () => {
  Effect.gen(function*() {
    const story = yield* Story.make(App, sampleProps)
    story.send(AppMessage.Liked({ id: "1" }))
    expect(story.model.liked).toEqual(["1"])
    story.send(AppMessage.Liked({ id: "1" }))
    expect(story.model.liked).toEqual([])
    story.send(AppMessage.ChangedFilter({ filter: "sourdough" }))
    expect(story.model.filter).toBe("sourdough")
  }).pipe(Effect.scoped, Effect.runSync)
})

test("mounted: liking and filtering posts", () =>
  Effect.gen(function*() {
    const user = userEvent.setup()
    yield* ReactDomTest.mount(App, sampleProps)

    yield* Effect.promise(() => user.click(screen.getByRole("button", { name: "♥ 3" })))
    expect(screen.getByRole("button", { name: "♥ 4" })).toBeDefined()

    const search = screen.getByPlaceholderText<HTMLInputElement>("Filter posts")
    yield* Effect.promise(() => user.type(search, "sourdough"))
    expect(search.value).toBe("sourdough")
    expect(screen.queryByText("Wood-fired basics")).toBeNull()
    expect(screen.getByText("Sourdough starters")).toBeDefined()
  }).pipe(Effect.scoped, Effect.runPromise))
