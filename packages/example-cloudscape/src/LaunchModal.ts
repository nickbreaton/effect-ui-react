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
import { REGIONS, TYPES } from "./data"

const LaunchModalMessage = UiSchema.TaggedEnum({
  ChangedName: { name: Schema.String },
  ChangedType: { type: Schema.String },
  ChangedRegion: { region: Schema.String },
  ClickedLaunch: {},
  Dismissed: {}
})

export const LaunchModalEvents = UiSchema.TaggedEnum({
  Launched: { name: Schema.String, type: Schema.String, region: Schema.String },
  Closed: {}
})

interface Detail<A> {
  readonly detail: A
}

interface Option {
  readonly value?: string
}

const blank = { name: "", type: TYPES[0] as string, region: REGIONS[0] as string, submitted: false }

const options = (values: ReadonlyArray<string>) => values.map((value) => ({ label: value, value }))

/** A launch form in Cloudscape's `Modal`. The draft lives here; the parent decides whether it is open. */
export const LaunchModal = React.component({
  name: "LaunchModal",
  props: Schema.Struct({ visible: Schema.Boolean }),
  model: Schema.Struct({
    name: Schema.String,
    type: Schema.String,
    region: Schema.String,
    submitted: Schema.Boolean
  }),
  message: LaunchModalMessage,
  events: LaunchModalEvents
}).make({
  init: () => blank,
  update: {
    ChangedName: ($, { name }) => ({ ...$.model, name }),
    ChangedType: ($, { type }) => ({ ...$.model, type }),
    ChangedRegion: ($, { region }) => ({ ...$.model, region }),
    ClickedLaunch: ($) => {
      const name = $.model.name.trim()
      if (name === "") return { ...$.model, submitted: true }
      return $.set(blank).emit(LaunchModalEvents.Launched({ name, type: $.model.type, region: $.model.region }))
    },
    Dismissed: ($) => $.set(blank).emit(LaunchModalEvents.Closed())
  },
  view: (h, model) =>
    h.el(Modal)
      .props({
        visible: h.props.visible,
        header: "Launch instance",
        onDismiss: h.event(() => LaunchModalMessage.Dismissed()),
        footer: h.render(
          h.el(Box).props({ float: "right" }).children(
            h.el(SpaceBetween).props({ direction: "horizontal", size: "xs" }).children(
              h.el(Button)
                .props({ variant: "link", onClick: h.event(() => LaunchModalMessage.Dismissed()) })
                .children("Cancel"),
              h.el(Button)
                .props({ variant: "primary", onClick: h.event(() => LaunchModalMessage.ClickedLaunch()) })
                .children("Launch")
            )
          )
        )
      })
      .children(
        h.el(Form).children(
          h.el(SpaceBetween).props({ size: "m" }).children(
            h.el(FormField)
              .props({
                label: "Name",
                constraintText: "Shown in the instances table.",
                errorText: model.submitted && model.name.trim() === "" ? "Enter a name." : undefined
              })
              .children(
                h.el(Input).props({
                  value: model.name,
                  placeholder: "web-05",
                  onChange: h.event((event: Detail<{ readonly value: string }>) =>
                    LaunchModalMessage.ChangedName({ name: event.detail.value })
                  )
                })
              ),
            h.el(FormField).props({ label: "Instance type" }).children(
              h.el(Select).props({
                selectedOption: { label: model.type, value: model.type },
                options: options(TYPES),
                onChange: h.event((event: Detail<{ readonly selectedOption: Option }>) =>
                  LaunchModalMessage.ChangedType({ type: event.detail.selectedOption.value ?? model.type })
                )
              })
            ),
            h.el(FormField).props({ label: "Region" }).children(
              h.el(Select).props({
                selectedOption: { label: model.region, value: model.region },
                options: options(REGIONS),
                onChange: h.event((event: Detail<{ readonly selectedOption: Option }>) =>
                  LaunchModalMessage.ChangedRegion({ region: event.detail.selectedOption.value ?? model.region })
                )
              })
            )
          )
        )
      )
})
