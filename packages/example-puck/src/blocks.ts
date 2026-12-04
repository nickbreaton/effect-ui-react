import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { React } from "effect-ui-react"
import "effect-ui-react/dom"
import type { Fields, SlotComponent } from "@puckeditor/core"
import { isValidElement } from "react"
import { Subscribe, WatchSubscriberCount } from "./subscribers"

// Each block pairs Puck's editing metadata (label, fields, defaults) with an
// Effect UI view. `App` joins them into Puck's config with `h.component`.

const formatCount = (n: number) => n.toLocaleString("en-US")

// ---------------------------------------------------------------------------
// Hero: a stateless view function.

export interface HeroProps {
  readonly title: string
  readonly subtitle: string
  readonly align: "left" | "center"
}

export const HeroBlock = {
  label: "Hero",
  fields: {
    title: { type: "text" },
    subtitle: { type: "textarea" },
    align: { type: "radio", options: [{ label: "Left", value: "left" }, { label: "Center", value: "center" }] }
  } satisfies Fields<HeroProps>,
  defaultProps: { title: "Ship pages, not tickets", subtitle: "Describe the launch in a sentence.", align: "center" } satisfies HeroProps
}

export const Hero = (h: React.H<never>, props: HeroProps) =>
  h.section.props({ className: `hero hero-${props.align}` }).children(
    h.h1.props({ className: "hero-title" }).children(props.title),
    h.p.props({ className: "hero-subtitle" }).children(props.subtitle)
  )

// ---------------------------------------------------------------------------
// SubscriberCount: a live number from an Effect query.

export interface SubscriberCountProps {
  readonly label: string
}

export const SubscriberCountBlock = {
  label: "Subscriber count",
  fields: { label: { type: "text" } } satisfies Fields<SubscriberCountProps>,
  defaultProps: { label: "builders already on the list" } satisfies SubscriberCountProps
}

export const SubscriberCount = React.component({
  name: "SubscriberCount",
  props: Schema.Struct({ label: Schema.String }),
  model: Schema.Struct({}),
  message: Schema.Never,
  queries: {
    count: { query: WatchSubscriberCount, args: () => ({}) }
  }
}).make({
  init: () => ({}),
  update: {},
  view: (h) => {
    const count = AsyncResult.getOrElse(h.queries.count, () => 0)
    return h.div.props({ className: "stat" }).children(
      // Keyed by value so each new subscriber replays the pop animation.
      h.strong.key(String(count)).props({ className: "stat-value" }).children(formatCount(count)),
      h.span.props({ className: "stat-label" }).children(h.props.label)
    )
  }
})

// ---------------------------------------------------------------------------
// Signup: a form with its own draft and status, submitting through a Command.

export interface SignupProps {
  readonly heading: string
  readonly buttonLabel: string
}

export const SignupBlock = {
  label: "Signup form",
  fields: {
    heading: { type: "text" },
    buttonLabel: { type: "text" }
  } satisfies Fields<SignupProps>,
  defaultProps: { heading: "Get launch updates", buttonLabel: "Join the list" } satisfies SignupProps
}

const SignupStatus = Schema.Literals(["idle", "invalid", "sending", "joined"])

const SignupMessage = UiSchema.TaggedEnum({
  ChangedEmail: { email: Schema.String },
  Submitted: {},
  Joined: {}
})

export const Signup = React.component({
  name: "Signup",
  props: Schema.Struct({ heading: Schema.String, buttonLabel: Schema.String }),
  model: Schema.Struct({ email: Schema.String, status: SignupStatus }),
  message: SignupMessage
}).make({
  init: () => ({ email: "", status: "idle" as const }),
  update: {
    ChangedEmail: ($, { email }) => ({ email, status: "idle" as const }),
    Submitted: ($) => {
      if (!/^\S+@\S+\.\S+$/.test($.model.email)) return { ...$.model, status: "invalid" as const }
      return $.set({ ...$.model, status: "sending" as const }).run(
        Subscribe.make({ email: $.model.email }).pipe(Command.as(SignupMessage.Joined()))
      )
    },
    Joined: () => ({ email: "", status: "joined" as const })
  },
  view: (h, model) =>
    h.form
      .props({ className: "signup", noValidate: true, onSubmit: h.event(SignupMessage.Submitted(), { preventDefault: true }) })
      .children(
        h.h3.props({ className: "signup-heading" }).children(h.props.heading),
        h.div.props({ className: "signup-row" }).children(
          h.input.props({
            type: "email",
            placeholder: "you@company.com",
            value: model.email,
            "aria-invalid": model.status === "invalid",
            onChange: h.event((event) => SignupMessage.ChangedEmail({ email: event.currentTarget.value }))
          }),
          h.button
            .props({ type: "submit", disabled: model.status === "sending" })
            .children(model.status === "sending" ? "Joining…" : h.props.buttonLabel)
        ),
        model.status === "invalid"
          ? h.p.props({ className: "signup-note error" }).children("That doesn't look like an email address.")
          : model.status === "joined"
          ? h.p.props({ className: "signup-note success" }).children("You're on the list. Watch the count go up.")
          : null
      )
})

// ---------------------------------------------------------------------------
// Pricing: a monthly/yearly toggle in the Model; plans come from Puck fields.

export interface Plan {
  readonly name: string
  readonly monthly: number
  readonly features: string
}

export interface PricingProps {
  readonly plans: ReadonlyArray<Plan>
}

export const PricingBlock = {
  label: "Pricing",
  fields: {
    plans: {
      type: "array",
      getItemSummary: (plan: Plan) => plan.name || "Plan",
      defaultItemProps: { name: "New plan", monthly: 10, features: "One feature per line" },
      arrayFields: {
        name: { type: "text" },
        monthly: { type: "number", min: 0 },
        features: { type: "textarea" }
      }
    }
  } satisfies Fields<{ plans: Array<Plan> }>,
  defaultProps: {
    plans: [
      { name: "Hobby", monthly: 0, features: "1 site\nCommunity support" },
      { name: "Team", monthly: 24, features: "10 sites\nShared drafts\nPriority support" },
      { name: "Scale", monthly: 99, features: "Unlimited sites\nSSO\nAudit log" }
    ]
  }
}

const PricingMessage = UiSchema.TaggedEnum({
  ToggledBilling: {},
  ChosePlan: { name: Schema.String }
})

export const Pricing = React.component({
  name: "Pricing",
  props: Schema.Struct({
    plans: Schema.Array(Schema.Struct({ name: Schema.String, monthly: Schema.Number, features: Schema.String }))
  }),
  model: Schema.Struct({ yearly: Schema.Boolean, chosen: Schema.String }),
  message: PricingMessage
}).make({
  init: () => ({ yearly: false, chosen: "" }),
  update: {
    ToggledBilling: ($) => ({ ...$.model, yearly: !$.model.yearly }),
    ChosePlan: ($, { name }) => ({ ...$.model, chosen: name })
  },
  view: (h, model) =>
    h.section.props({ className: "pricing" }).children(
      h.button
        .props({
          type: "button",
          className: "billing-toggle",
          role: "switch",
          "aria-checked": model.yearly,
          onClick: h.event(PricingMessage.ToggledBilling())
        })
        .children(
          h.span.props({ className: model.yearly ? "" : "active" }).children("Monthly"),
          h.span.props({ className: model.yearly ? "active" : "" }).children("Yearly · 2 months free")
        ),
      h.div.props({ className: "plans" }).children(
        ...h.props.plans.map((plan, index) => {
          const price = model.yearly ? plan.monthly * 10 : plan.monthly
          return h.article
            .key(`${index}-${plan.name}`)
            .props({ className: model.chosen === plan.name ? "plan chosen" : "plan" })
            .children(
              h.h3(plan.name),
              h.p.props({ className: "price" }).children(
                h.strong(price === 0 ? "Free" : `$${price}`),
                price === 0 ? null : h.span(model.yearly ? " / year" : " / month")
              ),
              h.ul(...plan.features.split("\n").filter((line) => line.trim() !== "").map((line, i) => h.li.key(String(i)).children(line))),
              h.button
                .props({ type: "button", onClick: h.event(PricingMessage.ChosePlan({ name: plan.name })) })
                .children(model.chosen === plan.name ? "Selected" : "Choose")
            )
        })
      )
    )
})

// ---------------------------------------------------------------------------
// Faq: an accordion whose open item lives in the Model.

export interface FaqItem {
  readonly question: string
  readonly answer: string
}

export interface FaqProps {
  readonly items: ReadonlyArray<FaqItem>
}

export const FaqBlock = {
  label: "FAQ",
  fields: {
    items: {
      type: "array",
      getItemSummary: (item: FaqItem) => item.question || "Question",
      defaultItemProps: { question: "New question?", answer: "An answer." },
      arrayFields: { question: { type: "text" }, answer: { type: "textarea" } }
    }
  } satisfies Fields<{ items: Array<FaqItem> }>,
  defaultProps: {
    items: [
      { question: "Is this React?", answer: "Puck is React-only. Every block on this page is an Effect UI component." },
      { question: "Where does block state live?", answer: "In each block's Model, which survives edits to its fields." },
      { question: "How do blocks share data?", answer: "Through Effect services: the signup form and the counter use the same one." }
    ]
  }
}

const FaqMessage = UiSchema.TaggedEnum({ Toggled: { index: Schema.Number } })

export const Faq = React.component({
  name: "Faq",
  props: Schema.Struct({ items: Schema.Array(Schema.Struct({ question: Schema.String, answer: Schema.String })) }),
  model: Schema.Struct({ open: Schema.Number }),
  message: FaqMessage
}).make({
  init: () => ({ open: 0 }),
  update: {
    Toggled: ($, { index }) => ({ open: $.model.open === index ? -1 : index })
  },
  view: (h, model) =>
    h.div.props({ className: "faq" }).children(
      ...h.props.items.map((item, index) =>
        h.div.key(String(index)).props({ className: model.open === index ? "faq-item open" : "faq-item" }).children(
          h.button
            .props({ type: "button", "aria-expanded": model.open === index, onClick: h.event(FaqMessage.Toggled({ index })) })
            .children(h.span(item.question), h.span.props({ className: "chevron" }).children("›")),
          model.open === index ? h.p(item.answer) : null
        )
      )
    )
})

// ---------------------------------------------------------------------------
// Columns: two Puck slots, so other blocks can be dropped side by side.

export interface ColumnsRenderProps {
  readonly left: SlotComponent
  readonly right: SlotComponent
}

export const ColumnsBlock = {
  label: "Two columns",
  fields: { left: { type: "slot" }, right: { type: "slot" } } satisfies Fields<{ left: []; right: [] }>,
  defaultProps: { left: [], right: [] }
}

// Puck builds a fresh `Slot` function whenever slot content changes, so it is
// called for its element (whose type is stable) rather than used as a
// component type, which would remount every block in the column on each edit.
const renderSlot = (Slot: SlotComponent) => {
  const node = Slot()
  return isValidElement(node) ? node : null
}

export const Columns = (h: React.H<never>, props: ColumnsRenderProps) =>
  h.div.props({ className: "columns" }).children(
    h.div.key("left").props({ className: "column" }).children(renderSlot(props.left)),
    h.div.key("right").props({ className: "column" }).children(renderSlot(props.right))
  )
