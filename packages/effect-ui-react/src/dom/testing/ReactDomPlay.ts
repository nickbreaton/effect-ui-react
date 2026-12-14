import { configure, createEvent, fireEvent, getConfig } from "@testing-library/dom"
import { userEvent } from "@testing-library/user-event"
import type * as Component from "effect/ui/Component"
import * as Renderer from "effect/ui/Renderer"
import type * as View from "effect/ui/View"
import type * as Html from "effect/ui/html/Html"
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator"
import type * as Case from "effect/ui/testing/Case"
import * as Locator from "effect/ui/testing/Locator"
import * as Play from "effect/ui/testing/Play"
import * as TestHost from "effect/ui/testing/TestHost"
import * as Cause from "effect/Cause"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as Layer from "effect/Layer"
import type * as Scope from "effect/Scope"
import * as Semaphore from "effect/Semaphore"
import { createElement, StrictMode } from "react"
import { createRoot } from "react-dom/client"
import type { HostNode, InternalHost } from "../../internal/host"
import type * as React from "../../React"
import { act } from "../../testing/act"
import { makeDomHost } from "../internal/domHost"
import { testDocument } from "./internal/testDocument"
import type * as ReactDomHost from "../ReactDomHost"

type Change =
  | string
  | { readonly value: string; readonly checked?: never; readonly files?: never }
  | { readonly checked: boolean; readonly value?: never; readonly files?: never }
  | { readonly files: ReadonlyArray<File>; readonly value?: never; readonly checked?: never }
type KeyDetails = Partial<Pick<Html.KeyPayload, "code" | "alt" | "ctrl" | "meta" | "shift" | "repeat" | "composing">>

type Step = Effect.Effect<void, Play.StepError>

/** The assertions `expect(locator)` offers: the Play's, plus checks on fields. */
export interface Expect extends Play.Expect {
  toHaveValue(value: string): Step
  toBeChecked(checked?: boolean): Step
  toBeDisabled(disabled?: boolean): Step
  /** Asserts that the element has focus, or doesn't with `false`. */
  toBeFocused(focused?: boolean): Step
  toHaveAccessibleName(name: string | RegExp): Step
}

/**
 * A cursor over a component tree rendered by React DOM. Each step acts on the
 * document as a user would, then settles the tree, its Commands and React.
 *
 * Locators see the whole document body, so they find content React portals
 * out of the tree, such as a dialog or a menu. Focus and the keyboard belong to
 * the document too, so it takes one Play at a time.
 *
 * An interaction counts as handled when it sends a message or changes the
 * document, since React components keep state of their own. One that does
 * neither has to be acknowledged with `expectIgnored()`.
 */
export interface ReactDomPlay<Model, Msg, Events, Props = never>
  extends Omit<Play.Play<Model, Msg, Events, Props>, "click" | "fire" | "mounted" | "expectMount" | "expect">
{
  /** Clicks the one element `target` matches. A string means `Locator.text(target)`. */
  click(target: string | Locator.Locator): Step
  /** Moves the pointer over the one element `locator` matches. */
  hover(locator: Locator.Locator): Step
  /** Replaces a field's value and sends one input event without moving focus. */
  type(locator: Locator.Locator, value: string): Step
  /**
   * Changes a field, selects an option, sets a checkbox or radio, or chooses files.
   * React handles checked changes through clicks. Select another radio to clear the current one.
   */
  change(locator: Locator.Locator, value: Change): Step
  /** Sends one bubbling keydown to the target without focusing it or performing the key's default action. */
  keydown(locator: Locator.Locator, key: string, details?: KeyDetails): Step
  /** Presses `key`, such as `"Enter"` or `"a"`, on the focused element. */
  press(key: string): Step
  /** Submits the form `locator` matches, or the one the matched element is in. */
  submit(locator: Locator.Locator): Step
  focus(locator: Locator.Locator): Step
  blur(locator: Locator.Locator): Step
  /**
   * Sends one DOM event, such as `"dblclick"` or `"drop"`, to the one element
   * `locator` matches, even when it is disabled or inert. `payload` has the
   * event's fields, and those in its `target` are set on the element first:
   *
   * ```ts
   * yield* play.fire(card, "drop", { dataTransfer })
   * ```
   *
   * Prefer a step that does what a user does, which sends every event of the
   * action. React doesn't listen for `mouseenter`, `focus` and `blur` by those
   * names, so use `hover`, `focus` and `blur` for them.
   */
  fire(locator: Locator.Locator, event: string, payload?: { readonly [field: string]: unknown }): Step
  /** Asserts on the elements `locator` matches, once the tree has settled. */
  expect(locator: Locator.Locator): Expect
}

/**
 * Mounts `component` with React DOM in a new element in `document.body`,
 * settles, and returns a cursor over it, for the life of the current `Scope`.
 *
 * It is Effect UI's `Play` with React as the renderer, so it needs
 * `TestHost.layer()` beneath the app's Layers, and `root`, `TestClock` and
 * the end check work as they do there.
 */
export const make = <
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
  ReactDomPlay<Model, Msg, Events, Props>,
  Play.StepError,
  Exclude<R | RP, React.Host> | TestHost.TestHost | Scope.Scope
> => start({ component, props } as Play.Start, make) as any

/** Mounts a `Case`, sends its messages, settles, and returns a cursor over it, as `Play.fromCase` does. */
export const fromCase = <C extends Case.AnyComponent, R>(
  c: Case.Case<C, R>
): Effect.Effect<
  ReactDomPlay<Component.Model<C>, Component.Message<C>, Component.Events<C>>,
  Play.StepError,
  Exclude<R, React.Host> | TestHost.TestHost | Scope.Scope
> => start(c, fromCase) as any

interface Run {
  readonly internal: InternalHost
  readonly page: Page
}

const Run = Context.Service<Run>("effect-ui-react/dom/testing/ReactDomPlay/Run")

const start = (start: Play.Start, caller: Function) =>
  Play.custom({
    module: "ReactDomPlay",
    caller,
    start: start as any,
    around: Effect.fnUntraced(function*<A, R>(run: Effect.Effect<A, Play.StepError, R>) {
      const testHost = yield* TestHost.TestHost
      const document = testDocument("ReactDomPlay")
      const internal = makeDomHost(document)
      const page = yield* Effect.acquireRelease(
        Effect.sync(() => makePage(document)),
        (page) => Effect.sync(() => page.element.remove())
      )
      const context = Context.merge(
        yield* Effect.context<R>(),
        yield* Layer.build(internal.rawLayer)
      ).pipe(
        Context.add(Renderer.Renderer, { host: makeHost(internal, page, testHost) }),
        Context.add(Run, { internal, page })
      )
      internal.setContext(context)
      return yield* Effect.provideContext(run, context)
    }),
    steps: Effect.fnUntraced(function*(driver) {
      const { internal, page } = yield* Run
      const testHost = yield* TestHost.TestHost
      const root = yield* Effect.acquireRelease(
        Effect.sync(() => createRoot(page.element)),
        (root) => Effect.sync(() => inAct(() => root.unmount()))
      )
      inAct(() => root.render(createElement(StrictMode, null, createElement(internal.Root))))
      page.refresh()
      return makeSteps(driver, page, testHost, yield* Semaphore.make(1))
    })
  })

/**
 * React as the renderer of the tree `TestHost` mounts. `TestHost` mounts into
 * an element of its own, which stands for the React host's container here:
 * what React renders is shown in it by `Page`.
 */
const makeHost = (
  internal: InternalHost,
  page: Page,
  testHost: TestHost.TestHost
): Renderer.Host<HostNode | TestHost.TestElement> => {
  const { host } = internal
  let container: TestHost.TestElement | undefined
  const own = (node: HostNode | TestHost.TestElement): HostNode => {
    if (!("_tag" in node)) return node
    container = node
    page.attach(node)
    return internal.container
  }
  return {
    ...host as Renderer.Host<any>,
    insertBefore: (parent, node, ref) => host.insertBefore(own(parent), own(node), ref && own(ref)),
    parentOf: (node) => {
      const parent = host.parentOf?.(own(node))
      return parent === internal.container ? container : parent
    },
    commit: () => {
      inAct(() => host.commit?.())
      page.refresh()
      testHost.host.commit?.()
    }
  }
}

/** The document a Play renders into, shown as the children of `TestHost`'s container. */
interface Page {
  readonly element: HTMLElement
  readonly attach: (container: TestHost.TestElement) => void
  /** Reads the document again. */
  readonly refresh: () => void
  readonly elementOf: (node: Locator.Node) => Element | undefined
  /** A string that changes when what the page shows does. */
  readonly contents: () => string
}

/** Marks the element a Play renders into, for as long as it is open. */
const pageAttribute = "data-react-dom-play"

const makePage = (document: Document): Page => {
  if (document.querySelector(`[${pageAttribute}]`) !== null) {
    throw new Error(
      "ReactDomPlay: another Play is open in this document, and they would share its focus and portals. " +
        "Close its Scope first, and don't run tests in one file concurrently."
    )
  }
  const element = document.createElement("div")
  element.setAttribute(pageAttribute, "")
  document.body.append(element)
  // Portals go anywhere in the body, so all of it is shown.
  const shown = (): ReadonlyArray<ChildNode> =>
    Array.from(document.body.childNodes).flatMap((node) => node === element ? Array.from(element.childNodes) : [node])
  let container: TestHost.TestElement | undefined
  let elements = new Map<Locator.Node, Element>()

  const read = (node: ChildNode, parent: TestHost.TestElement): ReadonlyArray<TestHost.TestNode> => {
    if (node.nodeType === 3) return [{ _tag: "Text", text: node.textContent ?? "", parent, fire }]
    if (node.nodeType !== 1) return []
    const element = node as Element
    const out: TestHost.TestElement = {
      _tag: "Element",
      tag: element.localName,
      attrs: Object.fromEntries(Array.from(element.attributes, ({ name, value }) => [name, value])),
      props: fieldProps(element),
      children: [],
      parent,
      handlers: {},
      eventOptions: {},
      owners: {},
      dispatch: undefined,
      fire
    }
    elements.set(out, element)
    for (const child of element.childNodes) out.children.push(...read(child, out))
    return [out]
  }

  return {
    element,
    attach: (node) => {
      container = node
    },
    refresh: () => {
      if (container === undefined) return
      elements = new Map()
      const { children } = container
      children.splice(0, children.length, ...shown().flatMap((node) => read(node, container!)))
    },
    elementOf: (node) => elements.get(node),
    contents: () =>
      JSON.stringify([
        shown().map((node) => node.nodeType === 1 ? (node as Element).outerHTML : node.textContent),
        Array.from(elements.values(), fieldProps)
      ])
  }
}

const fire = (): never => {
  throw new Error("ReactDomPlay: React handles this element's events. Use a step, such as `play.click`.")
}

const liveProps = ["value", "checked", "selected", "open"] as const

const fieldProps = (element: Element): Record<string, unknown> => {
  const props: Record<string, unknown> = {}
  // Custom elements can have unrelated properties with these names.
  if (element.localName.includes("-")) return props
  for (const name of liveProps) {
    if (name in element) props[name] = (element as unknown as Record<string, unknown>)[name]
  }
  return props
}

const isDisabled = (element: Element): boolean => element.closest(":disabled") !== null

const makeSteps = (
  driver: Play.Driver,
  page: Page,
  testHost: TestHost.TestHost,
  turn: Semaphore.Semaphore
) => {
  const document = page.element.ownerDocument
  const user = userEvent.setup({ document, delay: null })

  /** `locator`, reading the document again each time, since React also updates it on its own. */
  const live = (locator: Locator.Locator) =>
    Locator.make(locator.description, (root) => {
      page.refresh()
      return locator.all(root)
    })

  /** Sends an event, then runs what it started, so the next one finds an up-to-date document. */
  const dispatch = <A>(send: () => A): A => {
    const result = inAct(send)
    testHost.drain(testHost.budget)
    return result
  }

  const updates = () => driver.root.log().filter((entry) => entry._tag === "Update").length

  /**
   * An interaction whose events are sent between two of the driver's steps,
   * since a step can't wait for a Promise. Both are made right away, so a
   * failure in either points at the test.
   */
  const interact = (
    name: string,
    locator: Locator.Locator | undefined,
    body: (element: Element) => void | Promise<void>
  ): Step => {
    let element: Element = document.body
    let result: Exit.Exit<void, unknown> = Exit.void
    let handled = false
    const before = driver.step(name, (action) => {
      if (locator !== undefined) {
        const node = action.find(live(locator))
        element = page.elementOf(node)!
        if (name === "fire") return action.heard(true)
        if (name !== "blur" && element.closest("[inert]") !== null) {
          throw new Error(`ReactDomPlay.${name}: ${locator.description} is inert`)
        }
        if (isDisabled(element)) throw new Error(`ReactDomPlay.${name}: ${locator.description} is disabled`)
      }
      action.heard(true)
    })
    const after = driver.step(name, (action) => {
      if (Exit.isFailure(result)) throw Cause.squash(result.cause)
      action.heard(handled)
    })
    return Effect.gen(function*() {
      yield* before
      const updated = updates()
      const contents = page.contents()
      const focused = document.activeElement
      result = yield* Effect.exit(withEvents(dispatch, () => body(element)))
      yield* driver.settle
      page.refresh()
      handled = updates() > updated || page.contents() !== contents ||
        // Keyboard navigation can move focus without changing markup. A click that only moves focus still counts as ignored.
        ((name === "focus" || name === "blur" || name === "press") && document.activeElement !== focused)
      yield* after
    }).pipe(turn.withPermit)
  }

  return {
    click: (target: string | Locator.Locator) =>
      interact(
        "click",
        typeof target === "string" ? Locator.text(target) : target,
        (element) => user.click(element)
      ),
    hover: (locator: Locator.Locator) => interact("hover", locator, (element) => user.hover(element)),
    type: (locator: Locator.Locator, value: string) =>
      interact("type", locator, (element) => void fireEvent.input(element, { target: { value } })),
    change: (locator: Locator.Locator, value: Change) =>
      interact("change", locator, (element) => {
        const target: Exclude<Change, string> = typeof value === "string" ? { value } : value
        if (!element.matches('input[type="checkbox"], input[type="radio"]')) {
          if (target.checked !== undefined) throw new Error("ReactDomPlay.change: checked requires a checkbox or radio")
          if (target.files !== undefined && !element.matches('input[type="file"]')) {
            throw new Error("ReactDomPlay.change: files requires a file input")
          }
          fireEvent.change(element, { target })
          return
        }
        if (target.checked === undefined) throw new Error("ReactDomPlay.change: pass { checked } for a checkbox or radio")
        const input = element as HTMLInputElement
        if (input.checked === target.checked) return
        if (input.type === "radio" && !target.checked) {
          throw new Error("ReactDomPlay.change: select another radio to clear this one")
        }
        fireEvent.click(input)
      }),
    keydown: (locator: Locator.Locator, key: string, details: KeyDetails = {}) =>
      interact("keydown", locator, (element) => {
        fireEvent.keyDown(element, {
          key,
          code: details.code,
          altKey: details.alt,
          ctrlKey: details.ctrl,
          shiftKey: details.shift,
          metaKey: details.meta,
          repeat: details.repeat,
          isComposing: details.composing
        })
      }),
    press: (key: string) => interact("press", undefined, () => user.keyboard(`{${key}}`)),
    submit: (locator: Locator.Locator) => interact("submit", locator, (element) => dispatch(() => HtmlLocator.submit(element))),
    focus: (locator: Locator.Locator) => interact("focus", locator, (element) => {
      dispatch(() => (element as HTMLElement).focus())
      if (document.activeElement !== element) throw new Error(`ReactDomPlay.focus: ${locator.description} cannot take focus`)
    }),
    blur: (locator: Locator.Locator) => interact("blur", locator, (element) => {
      if (document.activeElement !== element) throw new Error(`ReactDomPlay.blur: ${locator.description} is not focused`)
      dispatch(() => (element as HTMLElement).blur())
    }),
    fire: (locator: Locator.Locator, event: string, payload?: { readonly [field: string]: unknown }) =>
      interact("fire", locator, (element) => void fireEvent(element, makeEvent(element, event, payload))),
    expect: (locator: Locator.Locator) => driver.expect(live(locator), matchers(page))
  }
}

/** An event of the class browsers use for `name`, or a `CustomEvent` for a name of the app's own. */
const makeEvent = (element: Element, name: string, payload: { readonly [field: string]: unknown } | undefined): Event => {
  const known = (Object.keys(createEvent) as Array<keyof typeof createEvent>).find((key) => key.toLowerCase() === name)
  return known === undefined
    ? createEvent(name, element, payload, { EventType: "CustomEvent", defaultInit: { bubbles: true, cancelable: true } })
    : createEvent[known](element, payload)
}

/**
 * Runs `body` with each event Testing Library sends going through `dispatch`,
 * then waits for React to finish, effects and what they schedule right away
 * included. A Promise can't be stopped, so an interruption waits for it.
 */
const withEvents = (
  dispatch: <A>(send: () => A) => A,
  body: () => void | Promise<void>
): Effect.Effect<void> =>
  Effect.promise(async () => {
    const { eventWrapper } = getConfig()
    configure({ eventWrapper: dispatch })
    try {
      await body()
    } finally {
      configure({ eventWrapper })
    }
  }).pipe(
    Effect.andThen(Effect.suspend(() => act(async () => {}))),
    Effect.uninterruptible
  )

/** Runs `f` in React's `act`, which commits the updates it causes. */
const inAct = <A>(f: () => A): A => {
  let result!: A
  act(() => {
    result = f()
  })
  return result
}

const matchers = (page: Page) => {
  const single = (check: (node: Locator.Node, root: Locator.Node) => string | undefined): Play.Matcher => (nodes, root) =>
    nodes.length === 1 ? check(nodes[0]!, root) : `${nodes.length} elements match`
  return {
    toHaveValue: (expected: string) =>
      single((node) => {
        const value = HtmlLocator.value(node)
        return value === expected ? undefined : `its value is ${JSON.stringify(value)}`
      }),
    toBeChecked: (expected = true) =>
      single((node) => {
        const checked = HtmlLocator.checked(node)
        return checked === expected
          ? undefined
          : `it is ${checked === undefined ? "not checkable" : checked ? "checked" : "unchecked"}`
      }),
    toBeDisabled: (expected = true) =>
      single((node) => {
        const disabled = isDisabled(page.elementOf(node)!)
        return disabled === expected ? undefined : `it is ${disabled ? "disabled" : "enabled"}`
      }),
    toBeFocused: (expected = true) =>
      single((node) => {
        const focused = page.element.ownerDocument.activeElement === page.elementOf(node)
        return focused === expected ? undefined : `it ${focused ? "has" : "doesn't have"} focus`
      }),
    toHaveAccessibleName: (expected: string | RegExp) =>
      single((node, root) => {
        const name = HtmlLocator.nameOf(root, node)
        return (typeof expected === "string" ? name === expected : expected.test(name))
          ? undefined
          : `its accessible name is ${JSON.stringify(name)}`
      })
  }
}
