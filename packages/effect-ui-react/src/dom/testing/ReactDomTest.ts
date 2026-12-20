import type * as Component from "effect/ui/Component"
import type * as View from "effect/ui/View"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as Scope from "effect/Scope"
import type * as Renderer from "effect/ui/Renderer"
import type * as React from "../../React"
import { act } from "../../testing/act"
import * as ReactDomHost from "../ReactDomHost"

export interface MountedApp<out Model, in Msg, in Props = never> {
  readonly root: Renderer.Root<Model, Msg, Props>
  readonly container: HTMLElement
  readonly settle: Effect.Effect<void>
}

export const mount = <
  Name extends string,
  Props,
  Model,
  Msg,
  Events,
  R,
  V extends View.Elements,
  RP = never
>(
  component: Component.Members<Name, Props, Model, Msg, Events, R, V, any> & ReactDomHost.ReactRoot<V>,
  props: Component.PropsInput<Props, never, RP>
): Effect.Effect<
  MountedApp<Model, Msg, Props>,
  never,
  Exclude<R | RP, React.Host> | Scope.Scope
> =>
  Effect.gen(function*() {
    const lifetime = yield* Scope.fork(yield* Effect.scope)
    return yield* Effect.gen(function*() {
      yield* actEnvironment
      const container = yield* Effect.acquireRelease(
        Effect.sync(() => document.body.appendChild(document.createElement("div"))),
        (element) => Effect.sync(() => element.remove())
      )
      const scope = yield* Effect.acquireRelease(
        Scope.make(),
        (scope, exit) => act(() => Scope.close(scope, exit))
      )
      const root = yield* act(() => ReactDomHost.mountEffect(component, props, container).pipe(Scope.provide(scope)))
      return { root, container, settle }
    }).pipe(
      Scope.provide(lifetime),
      Effect.onError((cause) => Scope.close(lifetime, Exit.failCause(cause)))
    )
  })

const settle = act(() => Effect.yieldNow)

// https://react.dev/reference/react/act#error-the-current-testing-environment-is-not-configured-to-support-act
const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean | undefined }
let mounts = 0
let previous: boolean | undefined

const actEnvironment = Effect.acquireRelease(
  Effect.sync(() => {
    if (mounts === 0) previous = environment.IS_REACT_ACT_ENVIRONMENT
    environment.IS_REACT_ACT_ENVIRONMENT = true
    mounts++
  }),
  () => Effect.sync(() => {
    if (--mounts === 0) environment.IS_REACT_ACT_ENVIRONMENT = previous
  })
)
