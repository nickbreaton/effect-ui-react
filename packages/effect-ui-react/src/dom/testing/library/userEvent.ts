import { userEvent as base, type UserEvent as BaseUserEvent } from "@testing-library/user-event"
import { effectify, type Effectified } from "./effectify"

/** Every method except `setup` returns a promise. */
type Action = Exclude<keyof BaseUserEvent, "setup">

const isAction = (name: string): name is Action => name !== "setup"

/** A `user-event` session, whose calls share keyboard, pointer and clipboard state. */
export interface UserEvent extends Effectified<Omit<BaseUserEvent, "setup">, Action> {
  readonly setup: (...args: Parameters<BaseUserEvent["setup"]>) => UserEvent
}

/** `user-event`'s direct calls, and `setup` to start a session. */
export interface UserEventDirect extends Effectified<Omit<typeof base, "setup">, Action> {
  readonly setup: (...args: Parameters<typeof base.setup>) => UserEvent
}

const session = (api: BaseUserEvent): UserEvent =>
  effectify({
    ...api,
    setup: (...args: Parameters<BaseUserEvent["setup"]>) => session(api.setup(...args))
  }, isAction)

/**
 * `userEvent` from `@testing-library/user-event`, with actions that return
 * Effects. An action runs each time its Effect does, and one that throws
 * fails the test as a defect.
 *
 * Each direct call, such as `userEvent.click(element)`, starts with a fresh
 * keyboard and pointer. Use `userEvent.setup()` when calls depend on each
 * other, such as a key held during a click.
 */
export const userEvent: UserEventDirect = effectify({
  ...base,
  setup: (...args: Parameters<typeof base.setup>) => session(base.setup(...args))
}, isAction)
