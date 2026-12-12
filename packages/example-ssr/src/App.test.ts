// @vitest-environment happy-dom
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { ReactDomScene } from "effect-ui-react/dom/testing"
import { ReactDomPlay } from "effect-ui-react/dom/testing/play"
import { HtmlLocator } from "effect/ui/html/testing"
import { Locator, Story, TestHost } from "effect/ui/testing"
import { App, AppMessage, type AppProps } from "./App"

const sampleProps: AppProps = {
  renderedAt: "2026-01-01T00:00:00Z",
  posts: [
    { id: "1", title: "Wood-fired basics", likes: 3 },
    { id: "2", title: "Sourdough starters", likes: 5 }
  ]
}

it.effect("story: likes toggle and the filter updates", () =>
  Effect.gen(function*() {
    const story = yield* Story.make(App, sampleProps)
    story.send(AppMessage.Liked({ id: "1" }))
    expect(story.model.liked).toEqual(["1"])
    story.send(AppMessage.Liked({ id: "1" }))
    expect(story.model.liked).toEqual([])
    story.send(AppMessage.ChangedFilter({ filter: "sourdough" }))
    expect(story.model.filter).toBe("sourdough")
  }))

it.effect("scene: liking and filtering posts", () =>
  Effect.gen(function*() {
    const scene = yield* ReactDomScene.make(App, sampleProps)
    const search = HtmlLocator.placeholder("Filter posts")
    scene
      .click(HtmlLocator.role("button", { name: "♥ 3" }))
      .expect(HtmlLocator.role("button", { name: "♥ 4" })).toExist()
      .type(search, "sourdough")
      .expect(search).toHaveValue("sourdough")
      .expect(Locator.text("Wood-fired basics")).toBeAbsent()
      .expect(Locator.text("Sourdough starters")).toExist()
  }))

it.effect("play: liking and filtering posts", () =>
  Effect.gen(function*() {
    const play = yield* ReactDomPlay.make(App, sampleProps)

    yield* play.click(HtmlLocator.role("button", { name: "♥ 3" }))
    yield* play.expect(HtmlLocator.role("button", { name: "♥ 4" })).toExist()

    const search = HtmlLocator.placeholder("Filter posts")
    yield* play.type(search, "sourdough")
    yield* play.expect(search).toHaveValue("sourdough")
    yield* play.expect(Locator.text("Wood-fired basics")).toBeAbsent()
    yield* play.expect(Locator.text("Sourdough starters")).toExist()
  }).pipe(Effect.provide(TestHost.layer())))
