import { screen as base, type BoundFunction, type queries, type Screen as BaseScreen } from "@testing-library/dom"
import type * as Effect from "effect/Effect"
import { effectify } from "./effectify"

// Written by hand because a mapped type drops each query's element type parameter.
interface FindQueries {
  findByLabelText<T extends HTMLElement = HTMLElement>(
    ...args: Parameters<BoundFunction<queries.FindByText<T>>>
  ): Effect.Effect<T>
  findAllByLabelText<T extends HTMLElement = HTMLElement>(
    ...args: Parameters<BoundFunction<queries.FindAllByText<T>>>
  ): Effect.Effect<Array<T>>
  findByPlaceholderText<T extends HTMLElement = HTMLElement>(
    ...args: Parameters<BoundFunction<queries.FindByBoundAttribute<T>>>
  ): Effect.Effect<T>
  findAllByPlaceholderText<T extends HTMLElement = HTMLElement>(
    ...args: Parameters<BoundFunction<queries.FindAllByBoundAttribute<T>>>
  ): Effect.Effect<Array<T>>
  findByText<T extends HTMLElement = HTMLElement>(
    ...args: Parameters<BoundFunction<queries.FindByText<T>>>
  ): Effect.Effect<T>
  findAllByText<T extends HTMLElement = HTMLElement>(
    ...args: Parameters<BoundFunction<queries.FindAllByText<T>>>
  ): Effect.Effect<Array<T>>
  findByAltText<T extends HTMLElement = HTMLElement>(
    ...args: Parameters<BoundFunction<queries.FindByBoundAttribute<T>>>
  ): Effect.Effect<T>
  findAllByAltText<T extends HTMLElement = HTMLElement>(
    ...args: Parameters<BoundFunction<queries.FindAllByBoundAttribute<T>>>
  ): Effect.Effect<Array<T>>
  findByTitle<T extends HTMLElement = HTMLElement>(
    ...args: Parameters<BoundFunction<queries.FindByBoundAttribute<T>>>
  ): Effect.Effect<T>
  findAllByTitle<T extends HTMLElement = HTMLElement>(
    ...args: Parameters<BoundFunction<queries.FindAllByBoundAttribute<T>>>
  ): Effect.Effect<Array<T>>
  findByDisplayValue<T extends HTMLElement = HTMLElement>(
    ...args: Parameters<BoundFunction<queries.FindByBoundAttribute<T>>>
  ): Effect.Effect<T>
  findAllByDisplayValue<T extends HTMLElement = HTMLElement>(
    ...args: Parameters<BoundFunction<queries.FindAllByBoundAttribute<T>>>
  ): Effect.Effect<Array<T>>
  findByRole<T extends HTMLElement = HTMLElement>(
    ...args: Parameters<BoundFunction<queries.FindByRole<T>>>
  ): Effect.Effect<T>
  findAllByRole<T extends HTMLElement = HTMLElement>(
    ...args: Parameters<BoundFunction<queries.FindAllByRole<T>>>
  ): Effect.Effect<Array<T>>
  findByTestId<T extends HTMLElement = HTMLElement>(
    ...args: Parameters<BoundFunction<queries.FindByBoundAttribute<T>>>
  ): Effect.Effect<T>
  findAllByTestId<T extends HTMLElement = HTMLElement>(
    ...args: Parameters<BoundFunction<queries.FindAllByBoundAttribute<T>>>
  ): Effect.Effect<Array<T>>
}

/** Testing Library's `screen`, with `find*` queries that return Effects. */
export type Screen = Omit<BaseScreen, keyof FindQueries> & FindQueries

const isFindQuery = (name: string): name is keyof FindQueries => name.startsWith("find")

/**
 * `screen` from `@testing-library/dom`, with `find*` queries that return
 * Effects. The `get*` and `query*` queries are synchronous and unchanged.
 *
 * A `find*` query that times out fails the test as a defect. It waits in real
 * time, so a test that uses `TestClock` adjusts the clock and uses `get*`.
 */
export const screen = effectify(base, isFindQuery) as Screen
