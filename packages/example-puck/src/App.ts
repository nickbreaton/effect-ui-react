import { UiSchema } from "effect/ui"
import { Predicate, Schema } from "effect"
import { React } from "effect-ui-react"
import "effect-ui-react/dom"
import { type Config, type Data, Puck, Render, type Slot } from "@puckeditor/core"
import { isValidElement, type ReactNode } from "react"
import {
  Columns,
  ColumnsBlock,
  Faq,
  FaqBlock,
  type FaqItem,
  Hero,
  HeroBlock,
  type HeroProps,
  type Plan,
  Pricing,
  PricingBlock,
  Signup,
  SignupBlock,
  type SignupProps,
  SubscriberCount,
  SubscriberCountBlock,
  type SubscriberCountProps
} from "./blocks"

interface PageComponents {
  Hero: HeroProps
  SubscriberCount: SubscriberCountProps
  Signup: SignupProps
  Pricing: { plans: Array<Plan> }
  Faq: { items: Array<FaqItem> }
  Columns: { left: Slot; right: Slot }
}

type PageConfig = Config<PageComponents>
type PageData = Data<PageComponents>

// Puck is generic over its config; pin it so `h.el` sees concrete props.
const PageEditor = Puck<PageConfig>
const PageRender = Render<PageConfig>

const categories: PageConfig["categories"] = {
  content: { title: "Content", components: ["Hero", "SubscriberCount", "Pricing", "Faq"] },
  interactive: { title: "Interactive", components: ["Signup"] },
  layout: { title: "Layout", components: ["Columns"] }
}

const PageDataSchema = Schema.declare((u: unknown): u is PageData => Predicate.isObject(u) && "content" in u)

const initialPage: PageData = {
  root: { props: { title: "Launch page" } },
  content: [
    {
      type: "Hero",
      props: {
        id: "hero",
        title: "A page builder, driven by Effect",
        subtitle: "Puck is React-only. Every block here is an Effect UI component with its own Model and services.",
        align: "center"
      }
    },
    { type: "SubscriberCount", props: { id: "count", ...SubscriberCountBlock.defaultProps } },
    { type: "Pricing", props: { id: "pricing", plans: [...PricingBlock.defaultProps.plans] } },
    {
      type: "Columns",
      props: {
        id: "columns",
        left: [{ type: "Faq", props: { id: "faq", items: [...FaqBlock.defaultProps.items] } }],
        right: [{ type: "Signup", props: { id: "signup", ...SignupBlock.defaultProps } }]
      }
    }
  ]
}

const AppMessage = UiSchema.TaggedEnum({
  EditedDraft: { data: PageDataSchema },
  Published: { data: PageDataSchema },
  ViewedLive: {},
  ReturnedToEditor: {}
})

/**
 * Puck's editor and renderer, with every block bridged from Effect UI through
 * `h.component` inside Puck's own `config`. The Model keeps the draft (so
 * switching views loses nothing) and the published page.
 */
export const App = React.component({
  name: "PageBuilder",
  model: Schema.Struct({
    view: Schema.Literals(["editor", "live"]),
    draft: PageDataSchema,
    published: PageDataSchema,
    publishes: Schema.Number
  }),
  message: AppMessage
}).make({
  init: () => ({ view: "editor" as const, draft: initialPage, published: initialPage, publishes: 0 }),
  update: {
    EditedDraft: ($, { data }) => ({ ...$.model, draft: data }),
    Published: ($, { data }) => ({ ...$.model, draft: data, published: data, publishes: $.model.publishes + 1 }),
    ViewedLive: ($) => ({ ...$.model, view: "live" as const }),
    ReturnedToEditor: ($) => ({ ...$.model, view: "editor" as const })
  },
  view: (h, model) => {
    const config = {
      categories,
      components: {
        Hero: { ...HeroBlock, render: h.component(Hero) },
        SubscriberCount: { ...SubscriberCountBlock, render: h.component(SubscriberCount) },
        Signup: { ...SignupBlock, render: h.component(Signup) },
        Pricing: { ...PricingBlock, render: h.component(Pricing) },
        Faq: { ...FaqBlock, render: h.component(Faq) },
        Columns: { ...ColumnsBlock, render: h.component(Columns) }
      }
    }

    if (model.view === "live") {
      return h.div.props({ className: "live" }).children(
        h.header.props({ className: "live-bar" }).children(
          h.span.props({ className: "live-dot" }),
          h.span(
            model.publishes === 0
              ? "Live page · showing the starter page (nothing published yet)"
              : `Live page · published ${model.publishes} time${model.publishes === 1 ? "" : "s"}`
          ),
          h.button
            .props({ type: "button", onClick: h.event(AppMessage.ReturnedToEditor()) })
            .children("Back to editor")
        ),
        h.main.props({ className: "page" }).children(h.el(PageRender).props({ config, data: model.published }))
      )
    }

    return h.el(PageEditor).props({
      config,
      data: model.draft,
      height: "100dvh",
      headerTitle: model.draft.root.props?.title ?? "Launch page",
      onChange: h.event((data: PageData) => AppMessage.EditedDraft({ data })),
      onPublish: h.event((data: PageData) => AppMessage.Published({ data })),
      overrides: {
        headerActions: h.render(({ children }: { readonly children: ReactNode }) =>
          h.div.props({ className: "header-actions" }).children(
            h.span.props({ className: "header-hint" }).children(h.kbd("⌘I"), " try the blocks"),
            h.button
              .props({ type: "button", className: "header-button", onClick: h.event(AppMessage.ViewedLive()) })
              .children(model.publishes === 0 ? "View live" : `View live · v${model.publishes}`),
            // Puck's own Publish button, kept in its own element: one
            // `.children()` call can't mix Effect UI views with React elements.
            h.span.props({ className: "puck-actions" }).children(isValidElement(children) ? children : null)
          )
        )
      }
    })
  }
})
