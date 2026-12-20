import "@testing-library/jest-dom/vitest"
import { it } from "@effect/vitest"
import { Effect } from "effect"
import { TestClock } from "effect/testing"
import { ReactDomTest } from "effect-ui-react/dom/testing"
import { screen } from "effect-ui-react/dom/testing/library"
import { act } from "effect-ui-react/testing"
import { expect } from "vitest"
import { OvenTimer } from "./OvenTimer"

it.effect("counts elapsed seconds", () =>
  Effect.gen(function*() {
    yield* ReactDomTest.mount(OvenTimer, {
      pizza: "Margherita"
    })

    yield* act(() => TestClock.adjust("3 seconds"))

    expect(screen.getByRole("timer")).toHaveTextContent("3 seconds")
  }))
