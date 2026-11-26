// Compile-time checks run by `pnpm build`; this file is not imported by the app.
import { DayPicker, type DateRange } from "@daypicker/react"
import { View } from "@effect/ui"
import type { ReactNode } from "react"
import { expectTypeOf } from "vitest"
import type { Elements } from "./component"

type Message = { readonly _tag: "Changed" }
const changed: Message = { _tag: "Changed" }

function Choice(_props:
  | { kind: "text"; onChange?: (value: string, revision: number) => void }
  | { kind: "number"; onChange?: (value: number) => void }
) { return null }

function Required(_props: { title: string; onSave?: () => void }) { return null }

export function checkReactTypes(h: View.WithTags<Message, {}, Elements>) {
  expectTypeOf(h.strong.children("Label").class("label").toReactElement()).toEqualTypeOf<ReactNode>()
  expectTypeOf(h.react(Required, { title: "Label" }).children("Child").toReactElement()).toEqualTypeOf<ReactNode>()
  // @ts-expect-error Conversion cannot satisfy Effect service requirements.
  h.div.children(new View.ContainerBuilder<Message, "ExampleService">("div")).toReactElement()
  // @ts-expect-error Void elements retain their original builder API.
  h.input.children("Not allowed")
  h.react(DayPicker, { mode: "single" }).on("onSelect", ([date, trigger, modifiers, event]) => {
    expectTypeOf(date).toEqualTypeOf<Date | undefined>()
    expectTypeOf(trigger).toEqualTypeOf<Date>()
    expectTypeOf(modifiers).not.toBeAny()
    expectTypeOf(event).not.toBeAny()
    return changed
  })
  h.react(DayPicker, { mode: "single", required: true, selected: undefined })
    .on("onSelect", ([date]) => {
      expectTypeOf(date).toEqualTypeOf<Date>()
      return changed
    })
  h.react(DayPicker, { mode: "multiple" }).on("onSelect", ([dates]) => {
    expectTypeOf(dates).toEqualTypeOf<Date[] | undefined>()
    return changed
  })
  h.react(DayPicker, { mode: "range" }).on("onSelect", ([range]) => {
    expectTypeOf(range).toEqualTypeOf<DateRange | undefined>()
    return changed
  })
  h.react(Choice, { kind: "text" }).key("choice").children("Child")
    .on("onChange", ([value, revision]) => {
      expectTypeOf(value).toEqualTypeOf<string>()
      expectTypeOf(revision).toEqualTypeOf<number>()
      return changed
    })
  h.react(Choice, { kind: "number" }).on("onChange", ([value]) => {
    expectTypeOf(value).toEqualTypeOf<number>()
    return changed
  })
  h.react(DayPicker)
  h.react(Required, { title: "Save" }).on("onSave", changed)
  // @ts-expect-error Required component props cannot be omitted.
  h.react(Required)
  // @ts-expect-error Prop values are checked against the component.
  h.react(Required, { title: 123 })
  // @ts-expect-error Unknown props are rejected.
  h.react(Required, { title: "Save", unknownProp: true })
  // @ts-expect-error Unknown callbacks are rejected.
  h.react(Required, { title: "Save" }).on("onTypo", changed)
  // @ts-expect-error Non-function props are not events.
  h.react(Required, { title: "Save" }).on("title", changed)
  // @ts-expect-error Handler arguments must match the selected union branch.
  h.react(Choice, { kind: "text" }).on("onChange", ([value]: [number]) => changed)
}
