import { it } from "@effect/vitest"
import { Effect } from "effect"
import { ReactDomScene } from "effect-ui-react/dom/testing"
import { HtmlLocator } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import { App, type AppProps } from "./App"

const sampleProps: AppProps = {
  renderedAt: "2026-01-01T00:00:00Z",
  posts: [
    { id: "1", title: "Wood-fired basics", likes: 3 },
    { id: "2", title: "Sourdough starters", likes: 5 }
  ]
}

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
