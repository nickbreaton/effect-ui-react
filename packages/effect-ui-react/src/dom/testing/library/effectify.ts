import * as Effect from "effect/Effect"
import * as Predicate from "effect/Predicate"

/**
 * `Api` with the promise-returning methods named by `Async` returning Effects
 * instead. Everything else keeps its type. A generic method in `Async` loses
 * its type parameters, which TypeScript can't carry through the mapping.
 */
export type Effectified<Api, Async extends PropertyKey> = {
  readonly [K in keyof Api]: K extends Async
    ? Api[K] extends (...args: infer Args) => Promise<infer A> ? (...args: Args) => Effect.Effect<A> : never
    : Api[K]
}

/**
 * Wraps `api` so that the methods `isAsync` picks return Effects, which call
 * the method each time they run. A rejection is a defect. The methods are
 * picked by name, since calling one is the only other way to tell.
 */
export const effectify = <Api extends object, Async extends string>(
  api: Api,
  isAsync: (name: string) => name is Async
): Effectified<Api, Async> =>
  new Proxy(api, {
    get(target, key) {
      const value: unknown = Reflect.get(target, key)
      return Predicate.isString(key) && Predicate.isFunction(value) && isAsync(key)
        ? (...args: ReadonlyArray<unknown>) => Effect.promise(() => Reflect.apply(value, target, args))
        : value
    }
  }) as Effectified<Api, Async>
