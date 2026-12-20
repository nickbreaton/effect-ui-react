import { screen as base, within as bind, type BoundFunctions, type queries, type Screen as BaseScreen } from "@testing-library/dom"
import * as Effect from "effect/Effect"

type FindQueries = {
  [K in keyof BaseScreen as K extends `find${string}` ? K : never]:
    <T extends HTMLElement = HTMLElement>(...args: Parameters<BaseScreen[K]>) =>
      Effect.Effect<K extends `findAll${string}` ? Array<T> : T>
}

export type Screen = Omit<BaseScreen, keyof FindQueries> & FindQueries

const findQueries = (api: BoundFunctions<typeof queries>): FindQueries => ({
  findByLabelText: (...args) => Effect.promise(() => api.findByLabelText(...args)),
  findAllByLabelText: (...args) => Effect.promise(() => api.findAllByLabelText(...args)),
  findByPlaceholderText: (...args) => Effect.promise(() => api.findByPlaceholderText(...args)),
  findAllByPlaceholderText: (...args) => Effect.promise(() => api.findAllByPlaceholderText(...args)),
  findByText: (...args) => Effect.promise(() => api.findByText(...args)),
  findAllByText: (...args) => Effect.promise(() => api.findAllByText(...args)),
  findByAltText: (...args) => Effect.promise(() => api.findByAltText(...args)),
  findAllByAltText: (...args) => Effect.promise(() => api.findAllByAltText(...args)),
  findByTitle: (...args) => Effect.promise(() => api.findByTitle(...args)),
  findAllByTitle: (...args) => Effect.promise(() => api.findAllByTitle(...args)),
  findByDisplayValue: (...args) => Effect.promise(() => api.findByDisplayValue(...args)),
  findAllByDisplayValue: (...args) => Effect.promise(() => api.findAllByDisplayValue(...args)),
  findByRole: (...args) => Effect.promise(() => api.findByRole(...args)),
  findAllByRole: (...args) => Effect.promise(() => api.findAllByRole(...args)),
  findByTestId: (...args) => Effect.promise(() => api.findByTestId(...args)),
  findAllByTestId: (...args) => Effect.promise(() => api.findAllByTestId(...args))
})

export const screen: Screen = { ...base, ...findQueries(base) }

type ScopedQueries = Omit<BoundFunctions<typeof queries>, keyof FindQueries> & FindQueries

export const within = (element: HTMLElement): ScopedQueries => {
  const scoped = bind(element)
  return { ...scoped, ...findQueries(scoped) }
}
