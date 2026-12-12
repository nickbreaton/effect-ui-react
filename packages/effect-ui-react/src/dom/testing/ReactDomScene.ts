import type * as Component from "effect/ui/Component"
import * as View from "effect/ui/View"
import type * as Html from "effect/ui/html/Html"
import * as HtmlScene from "effect/ui/html/testing/HtmlScene"
import * as Locator from "effect/ui/testing/Locator"
import type * as Effect from "effect/Effect"
import * as Predicate from "effect/Predicate"
import type * as Scope from "effect/Scope"
import { createElement, type CSSProperties, type JSXElementConstructor } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import type * as ReactDomHost from "../ReactDomHost"

type AnyComponent = Component.Component<any, any, any, any, any, any, any>

/** Passes when the component shows React elements, and otherwise names the host it needs. */
type ReactRoot<C> = ReactDomHost.ReactRoot<C extends { readonly "~V"?: infer V } ? V : never>

/** The scene's cursor: every step and assertion of `HtmlScene`. */
export type Steps<C extends AnyComponent> = HtmlScene.Steps<C>

/**
 * Starts a scene over a React view: Effect UI's `HtmlScene`, which reads the
 * view as a value, so it needs no document and renders nothing.
 *
 * React props are read as the HTML they stand for, so `className` is found as
 * `class`, and `click`, `type` and `submit` reach `onClick`, `onChange` and
 * `onSubmit`. Those handlers get a plain object with the event's common fields
 * (`target.value`, `key`, `clientX`), not an element or a real event. To cancel
 * an event, use `h.event(message, { preventDefault: true })`: a call to
 * `event.preventDefault()` isn't seen. A form's `action` runs on submit, with
 * the form's fields as `FormData`.
 *
 * A component passed to `h.el` isn't run. Find it with `component`, or by one of
 * its props with `Locator.attr`, and call its callbacks with a list of their arguments:
 * `scene.fire(switch, "onCheckedChange", [true])`. Content returned by a render
 * prop function isn't in the view either. Use `ReactDomPlay` to test those as
 * rendered.
 */
export const make = <C extends AnyComponent>(
  component: C & ReactRoot<C>,
  props: Component.Props<C>
): Effect.Effect<Steps<C>, never, Scope.Scope> => HtmlScene.make(asHtml<C>(component), props)

/** The cursor `make` gives, with no check at the end for pending work, as `HtmlScene.start` does. */
export const start = <C extends AnyComponent>(
  component: C & ReactRoot<C>,
  props: Component.Props<C>
): Steps<C> =>
  HtmlScene.start(asHtml<C>(component), props)

/**
 * The elements made from `type`, an imported React component passed to `h.el`.
 * A `ReactDomPlay` can't use it, since a document doesn't hold components.
 *
 * ```ts
 * scene.fire(ReactDomScene.component(Switch), "onCheckedChange", [true])
 * ```
 */
export const component = (type: JSXElementConstructor<any>): Locator.Locator =>
  Locator.make(
    `component ${componentName(type)}`,
    <N extends Locator.Node>(root: N): ReadonlyArray<N> =>
      Locator.elements(root).filter((node) => node.tag === "$react" && node.props?.$component === type)
  )

// `memo` and `forwardRef` components are objects, which may have no name.
const componentName = (type: JSXElementConstructor<any> & { readonly displayName?: string }): string =>
  type.displayName || type.name || "(unnamed)"

type Element = View.Element<any, any>
type Node = View.Node<any, any>

// The component itself is left alone: only the scene sees the HTML view.
const asHtml = <C extends AnyComponent>(component: C): C => {
  const view = component.view as (...args: ReadonlyArray<unknown>) => Node
  return Object.create(component, {
    view: { value: (...args: ReadonlyArray<unknown>) => htmlNode(view(...args)) }
  })
}

const htmlContent = (content: View.Content<any, any>): Node => htmlNode(View.toNode(content))

const htmlNode = (node: Node): Node => {
  if (node._tag === "Element") return htmlElement(node)
  if (node._tag !== "Child") return node
  // Content this view hands to a child is React's too.
  const { view, slots, fallback } = node
  return {
    ...node,
    view: view && ((parts) => htmlContent(view(parts))),
    slots: slots && Object.fromEntries(
      Object.entries(slots).map(([name, input]) => [name, View.children([input]).map(htmlNode)])
    ),
    fallback: fallback && ((result) => htmlContent(fallback(result)))
  }
}

const htmlElement = (node: Element): Element => {
  // Tags such as `$react` aren't HTML: their callbacks keep their own names and arguments.
  const isHtml = !node.tag.startsWith("$")
  const events = <A>(record: Readonly<Record<string, A>>, map: (value: A, prop: string) => A = (value) => value) =>
    isHtml ? htmlEvents(node, record, map) : record
  const children = node.children.map(htmlNode)
  // React takes a number as text, which the view keeps as a prop.
  if (Predicate.isNumber(node.props.children)) {
    children.push({ _tag: "Text", text: String(node.props.children) })
  }
  return {
    ...node,
    attrs: { ...node.attrs, ...htmlAttributes(node.props) },
    props: isHtml ? fieldState(node.props) : node.props,
    handlers: events(node.handlers, htmlHandler),
    // React always stops the browser's own submission when it runs an action.
    eventOptions: "action" in node.handlers && node.tag === "form"
      ? { submit: { preventDefault: "always" }, ...events(node.eventOptions) }
      : events(node.eventOptions),
    owned: node.owned?.map((layer) => ({
      ...layer,
      handlers: events(layer.handlers, htmlHandler),
      eventOptions: events(layer.eventOptions)
    })),
    children
  }
}

const attributeNames: Readonly<Record<string, string>> = {
  className: "class",
  htmlFor: "for",
  acceptCharset: "accept-charset",
  httpEquiv: "http-equiv"
}

// Attributes React writes as "true" and "false", along with `aria-*` and `data-*`.
const spelledOut = /^(aria-|data-|contenteditable$|draggable$|spellcheck$)/

// These are read from `props`, as `fieldState` leaves them.
const fieldProps = new Set(["value", "checked", "defaultValue", "defaultChecked", "children"])

const htmlAttributes = (props: Readonly<Record<string, unknown>>): Record<string, string> => {
  const attrs: Record<string, string> = {}
  for (const [prop, value] of Object.entries(props)) {
    if (prop.startsWith("$") || fieldProps.has(prop)) continue
    const name = attributeNames[prop] ?? prop.toLowerCase()
    if (Predicate.isString(value) || Predicate.isNumber(value)) attrs[name] = String(value)
    else if (Predicate.isBoolean(value)) {
      if (spelledOut.test(name)) attrs[name] = String(value)
      else if (value) attrs[name] = ""
    }
  }
  const style = Predicate.isObject(props.style) ? htmlStyle(props.style) : undefined
  if (style !== undefined) attrs.style = style
  return attrs
}

const entities: Readonly<Record<string, string>> = {
  "&quot;": "\"",
  "&#x27;": "'",
  "&lt;": "<",
  "&gt;": ">",
  "&amp;": "&"
}

// React writes the declarations itself, so units and prefixes match what it renders.
const htmlStyle = (style: CSSProperties): string | undefined =>
  /style="([^"]*)"/.exec(renderToStaticMarkup(createElement("div", { style })))?.[1]
    ?.replace(/&(?:quot|#x27|lt|gt|amp);/g, (entity) => entities[entity]!)

const fieldState = (props: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> => {
  const value = props.value ?? props.defaultValue
  const checked = props.checked ?? props.defaultChecked
  return {
    ...props,
    ...(value === undefined ? undefined : { value: Predicate.isNumber(value) ? String(value) : value }),
    ...(checked === undefined ? undefined : { checked })
  }
}

const htmlEvents = <A>(node: Element, record: Readonly<Record<string, A>>, map: (value: A, prop: string) => A): Record<string, A> => {
  const events: Record<string, A> = {}
  for (const [prop, value] of Object.entries(record)) {
    const name = eventName(node, prop)
    if (name in events) {
      throw new Error(`ReactDomScene: <${node.tag}> handles "${name}" twice, and a scene can send it to one handler only`)
    }
    events[name] = map(value, prop)
  }
  return events
}

// React's `onChange` fires for every edit of a text field, which HTML calls `input`.
const eventName = (node: Element, prop: string): string => {
  if (prop === "action" && node.tag === "form") return "submit"
  if (!/^on[A-Z]/.test(prop)) return prop
  if (prop === "onDoubleClick") return "dblclick"
  if (prop !== "onChange") return prop.slice(2).toLowerCase()
  const type = String(node.props.type ?? "text").toLowerCase()
  const isChoice = node.tag === "select" || (node.tag === "input" && /^(checkbox|radio|file)$/.test(type))
  return isChoice ? "change" : "input"
}

const htmlHandler = (handler: View.Handler<any, any>, prop: string): View.Handler<any, any> => {
  if (!Predicate.isFunction(handler)) return handler
  if (prop === "action") return (payload: Html.SubmitPayload) => handler([formData(payload)])
  return /^on[A-Z]/.test(prop) ? (payload: unknown) => handler([reactEvent(payload)]) : handler
}

// A form's `action` gets the form's fields rather than an event.
const formData = ({ entries }: Html.SubmitPayload): FormData => {
  const data = new FormData()
  for (const [name, value] of entries) data.append(name, value)
  return data
}

// The fields of `HtmlScene`'s payload under the names React gives them.
const reactEvent = (payload: unknown): object => {
  const from = (Predicate.isObject(payload) ? payload : {}) as Readonly<Record<string, unknown>>
  const target = { value: from.value, checked: from.checked, files: from.files }
  return {
    ...from,
    target,
    currentTarget: target,
    clientX: from.x,
    clientY: from.y,
    shiftKey: from.shift,
    ctrlKey: from.ctrl,
    altKey: from.alt,
    metaKey: from.meta,
    nativeEvent: { isComposing: from.composing, inputType: from.inputType },
    preventDefault() {},
    stopPropagation() {}
  }
}
