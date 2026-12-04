import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { React } from "effect-ui-react"
import Box from "@cloudscape-design/components/box"
import Button from "@cloudscape-design/components/button"
import Form from "@cloudscape-design/components/form"
import FormField from "@cloudscape-design/components/form-field"
import Input from "@cloudscape-design/components/input"
import Modal from "@cloudscape-design/components/modal"
import Select from "@cloudscape-design/components/select"
import SpaceBetween from "@cloudscape-design/components/space-between"
import { formatPrice, LOCATIONS, PIZZAS, priceOf, SIZES } from "./data"

const NewOrderModalMessage = UiSchema.TaggedEnum({
  ChangedCustomer: { customer: Schema.String },
  ChangedPizza: { pizza: Schema.String },
  ChangedSize: { size: Schema.String },
  ChangedLocation: { location: Schema.String },
  ClickedRecord: {},
  Dismissed: {}
})

export const NewOrderModalEvents = UiSchema.TaggedEnum({
  Recorded: { customer: Schema.String, pizza: Schema.String, size: Schema.String, location: Schema.String },
  Closed: {}
})

interface Detail<A> {
  readonly detail: A
}

interface Option {
  readonly value?: string
}

const blank = {
  customer: "",
  pizza: PIZZAS[0] as string,
  size: "M",
  location: LOCATIONS[0] as string,
  submitted: false
}

const options = (values: ReadonlyArray<string>) => values.map((value) => ({ label: value, value }))

/** An order form in Cloudscape's `Modal`. The draft lives here; the parent decides whether it is open. */
export const NewOrderModal = React.component({
  name: "NewOrderModal",
  props: Schema.Struct({ visible: Schema.Boolean }),
  model: Schema.Struct({
    customer: Schema.String,
    pizza: Schema.String,
    size: Schema.String,
    location: Schema.String,
    submitted: Schema.Boolean
  }),
  message: NewOrderModalMessage,
  events: NewOrderModalEvents
}).make({
  init: () => blank,
  update: {
    ChangedCustomer: ($, { customer }) => ({ ...$.model, customer }),
    ChangedPizza: ($, { pizza }) => ({ ...$.model, pizza }),
    ChangedSize: ($, { size }) => ({ ...$.model, size }),
    ChangedLocation: ($, { location }) => ({ ...$.model, location }),
    ClickedRecord: ($) => {
      const customer = $.model.customer.trim()
      if (customer === "") return { ...$.model, submitted: true }
      return $.set(blank).emit(NewOrderModalEvents.Recorded({
        customer,
        pizza: $.model.pizza,
        size: $.model.size,
        location: $.model.location
      }))
    },
    Dismissed: ($) => $.set(blank).emit(NewOrderModalEvents.Closed())
  },
  view: (h, model) =>
    h.el(Modal)
      .props({
        visible: h.props.visible,
        header: "New order",
        onDismiss: h.event(() => NewOrderModalMessage.Dismissed()),
        footer: h.render(
          h.el(Box).props({ float: "right" }).children(
            h.el(SpaceBetween).props({ direction: "horizontal", size: "xs" }).children(
              h.el(Button)
                .props({ variant: "link", onClick: h.event(() => NewOrderModalMessage.Dismissed()) })
                .children("Cancel"),
              h.el(Button)
                .props({ variant: "primary", onClick: h.event(() => NewOrderModalMessage.ClickedRecord()) })
                .children(`Record order · ${formatPrice(priceOf(model.pizza, model.size))}`)
            )
          )
        )
      })
      .children(
        h.el(Form).children(
          h.el(SpaceBetween).props({ size: "m" }).children(
            h.el(FormField)
              .props({
                label: "Customer",
                constraintText: "Shown in the orders table.",
                errorText: model.submitted && model.customer.trim() === "" ? "Enter a customer name." : undefined
              })
              .children(
                h.el(Input).props({
                  value: model.customer,
                  placeholder: "Ada",
                  onChange: h.event((event: Detail<{ readonly value: string }>) =>
                    NewOrderModalMessage.ChangedCustomer({ customer: event.detail.value })
                  )
                })
              ),
            h.el(FormField).props({ label: "Pizza" }).children(
              h.el(Select).props({
                selectedOption: { label: model.pizza, value: model.pizza },
                options: options(PIZZAS),
                onChange: h.event((event: Detail<{ readonly selectedOption: Option }>) =>
                  NewOrderModalMessage.ChangedPizza({ pizza: event.detail.selectedOption.value ?? model.pizza })
                )
              })
            ),
            h.el(FormField).props({ label: "Size" }).children(
              h.el(Select).props({
                selectedOption: { label: model.size, value: model.size },
                options: options(SIZES),
                onChange: h.event((event: Detail<{ readonly selectedOption: Option }>) =>
                  NewOrderModalMessage.ChangedSize({ size: event.detail.selectedOption.value ?? model.size })
                )
              })
            ),
            h.el(FormField).props({ label: "Location" }).children(
              h.el(Select).props({
                selectedOption: { label: model.location, value: model.location },
                options: options(LOCATIONS),
                onChange: h.event((event: Detail<{ readonly selectedOption: Option }>) =>
                  NewOrderModalMessage.ChangedLocation({ location: event.detail.selectedOption.value ?? model.location })
                )
              })
            )
          )
        )
      )
})
