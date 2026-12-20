import { userEvent as base, type UserEvent as BaseUserEvent } from "@testing-library/user-event"
import type * as Effect from "effect/Effect"
import { act } from "../../../testing/act"

type UserActions<Api extends BaseUserEvent | typeof base> = {
  readonly [K in Exclude<keyof Api, "setup">]: Api[K] extends (...args: infer Args) => Promise<infer A>
    ? (...args: Args) => Effect.Effect<A>
    : never
}

export interface UserEvent extends UserActions<BaseUserEvent> {
  readonly setup: (...args: Parameters<BaseUserEvent["setup"]>) => UserEvent
}

export interface UserEventDirect extends UserActions<typeof base> {
  readonly setup: (...args: Parameters<typeof base.setup>) => UserEvent
}

const actions = <Api extends BaseUserEvent | typeof base>(api: Api): UserActions<Api> => {
  const { setup, ...methods } = api
  return Object.fromEntries(Object.entries(methods).map(([name, action]) => [
    name,
    (...args: Array<unknown>) => act(() => Reflect.apply(action, api, args))
  ])) as UserActions<Api>
}

const session = (api: BaseUserEvent): UserEvent => ({
  ...actions(api),
  setup: (...args) => session(api.setup(...args))
})

export const userEvent: UserEventDirect = {
  ...actions(base),
  setup: (...args) => session(base.setup(...args))
}
