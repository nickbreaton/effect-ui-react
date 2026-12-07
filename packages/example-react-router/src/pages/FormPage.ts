import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { React } from "effect-ui-react"
import { Route, Routes } from "react-router"

const FieldName = Schema.Literals(["name", "email", "company"])
const FieldReport = Schema.Struct({
  name: FieldName,
  label: Schema.String,
  value: Schema.String,
  error: Schema.NullOr(Schema.String)
})

const Name = Schema.String.check(Schema.isMinLength(2))
const Email = Schema.String.check(Schema.isPattern(/^[^\s@]+@[^\s@]+\.[^\s@]+$/))
const Company = Schema.String.check(Schema.isNonEmpty())

function fieldError(name: typeof FieldName.Type, value: string): string | null {
  const trimmed = value.trim()
  switch (name) {
    case "name": return Schema.is(Name)(trimmed) ? null : "Enter at least two characters."
    case "email": return Schema.is(Email)(trimmed) ? null : "Enter a valid email address."
    case "company": return Schema.is(Company)(trimmed) ? null : "Enter a company or remove this field."
  }
}

const FormMessage = UiSchema.TaggedEnum({
  ToggledReadOnly: {},
  Submitted: {},
  FieldsChanged: {}
})

const ProfileForm = React.component({
  name: "ProfileForm",
  model: Schema.Struct({
    readOnly: Schema.Boolean,
    attempted: Schema.Boolean,
    preview: Schema.NullOr(Schema.Array(FieldReport))
  }),
  message: FormMessage,
  shares: {
    value: ({ model }) => ({ readOnly: model.readOnly, attempted: model.attempted }),
    receives: ["ToggledReadOnly", "Submitted"],
    collects: {
      schema: FieldReport,
      onChange: () => FormMessage.FieldsChanged()
    }
  }
}).make({
  init: () => ({ readOnly: false, attempted: false, preview: null }),
  update: {
    ToggledReadOnly: ($) => $.evolve({ readOnly: (value) => !value }),
    FieldsChanged: ($) => $.evolve({ preview: () => null }),
    Submitted: ($) => {
      if ($.model.readOnly) return $.model
      const valid = $.collected.length >= 2 && $.collected.every((field) => field.error === null)
      return $.evolve({
        attempted: () => true,
        preview: () => valid ? [...$.collected] : null
      })
    }
  },
  parts: (p, model) => ({
    reports: p.collected,
    validCount: p.collected.filter((field) => field.error === null).length,
    preview: model.preview,
    readOnly: model.readOnly,
    invalid: model.attempted && model.preview === null && p.collected.some((field) => field.error !== null)
  })
})

const FieldMessage = UiSchema.TaggedEnum({
  Changed: { value: Schema.String },
  Blurred: {}
})

const ProfileField = React.component({
  name: "ProfileField",
  props: Schema.Struct({ name: FieldName, label: Schema.String }),
  model: Schema.Struct({ value: Schema.String, touched: Schema.Boolean }),
  message: FieldMessage,
  reads: {
    form: {
      provider: ProfileForm,
      report: (model, props) => ({
        name: props.name,
        label: props.label,
        value: model.value.trim(),
        error: fieldError(props.name, model.value)
      })
    }
  }
}).make({
  init: () => ({ value: "", touched: false }),
  update: {
    Changed: ($, { value }) => $.reads.form.readOnly ? $.model : $.evolve({ value: () => value }),
    Blurred: ($) => $.evolve({ touched: () => true })
  },
  view: (h, model) => {
    const error = model.touched || h.reads.form.attempted ? fieldError(h.props.name, model.value) : null
    const inputId = h.id("input")
    const errorId = h.id("error")
    return h.div.props({ className: "space-y-2", "data-field": h.props.name }).children(
      h.label.props({ htmlFor: inputId, className: "block text-sm text-neutral-200" }).children(h.props.label),
      h.input.props({
        id: inputId,
        name: h.props.name,
        type: h.props.name === "email" ? "email" : "text",
        autoComplete: h.props.name === "company" ? "organization" : h.props.name,
        value: model.value,
        readOnly: h.reads.form.readOnly,
        required: true,
        "aria-invalid": error !== null,
        "aria-describedby": error === null ? undefined : errorId,
        className: "w-full border border-neutral-700 bg-neutral-950 px-3 py-2 text-neutral-100 outline-none focus:border-neutral-400 read-only:text-neutral-500",
        onChange: h.event((event) => FieldMessage.Changed({ value: event.currentTarget.value })),
        onBlur: h.event(FieldMessage.Blurred())
      }),
      error === null ? null : h.p.props({ id: errorId, className: "text-sm text-rose-400" }).children(error)
    )
  }
})

const FieldsMessage = UiSchema.TaggedEnum({
  ToggledCompany: {},
  ToggledReadOnly: {},
  Submitted: {}
})

const buttonClass = "cursor-pointer border border-neutral-700 px-3 py-2 text-sm hover:border-neutral-400 disabled:cursor-default disabled:opacity-40"

/** Mounted by React Router beneath the form owner in FormPage. */
const FormFields = React.component({
  name: "RoutedFormFields",
  model: Schema.Struct({ company: Schema.Boolean }),
  message: FieldsMessage,
  reads: { form: ProfileForm }
}).make({
  init: () => ({ company: false }),
  update: {
    ToggledCompany: ($) => $.reads.form.readOnly ? $.model : $.evolve({ company: (value) => !value }),
    ToggledReadOnly: ($) => $.send(ProfileForm, FormMessage.ToggledReadOnly()),
    Submitted: ($) => $.send(ProfileForm, FormMessage.Submitted())
  },
  view: (h, model) => h.form.props({
    noValidate: true,
    className: "space-y-5",
    onSubmit: h.event(FieldsMessage.Submitted(), { preventDefault: true })
  }).children(
    ProfileField(h, { key: "name", props: { name: "name", label: "Full name" } }),
    ProfileField(h, { key: "email", props: { name: "email", label: "Email address" } }),
    model.company ? ProfileField(h, { key: "company", props: { name: "company", label: "Company" } }) : null,
    h.div.props({ className: "flex flex-wrap gap-3" }).children(
      h.button.props({
        type: "button",
        "data-action": "toggle-company",
        disabled: h.reads.form.readOnly,
        className: buttonClass,
        onClick: h.event(FieldsMessage.ToggledCompany())
      }).children(model.company ? "Remove company" : "Add company"),
      h.button.props({
        type: "button",
        "data-action": "toggle-read-only",
        "aria-pressed": h.reads.form.readOnly,
        className: buttonClass,
        onClick: h.event(FieldsMessage.ToggledReadOnly())
      }).children(h.reads.form.readOnly ? "Enable editing" : "Make read-only"),
      h.button.props({
        type: "submit",
        disabled: h.reads.form.readOnly,
        className: `${buttonClass} bg-neutral-200 text-neutral-950`
      }).children("Review profile")
    )
  )
})

export const FormPage = React.component({
  name: "FormPage",
  model: Schema.Null,
  message: Schema.Never
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => ProfileForm(h, {
    view: (form) => h.section.props({ "data-page": "form", className: "space-y-6" }).children(
      h.div.props({ className: "space-y-2" }).children(
        h.h1.props({ className: "text-base font-semibold" }).children("Contact profile"),
        h.p.props({ className: "text-sm text-neutral-400" }).children("Enter your details, then review your profile. Company details can be added or removed."),
        h.p.props({ "data-form-mode": "true", className: "text-xs text-neutral-500" }).children(form.readOnly ? "Read-only mode" : "Editing enabled")
      ),
      h.el(Routes).children(
        h.el(Route).props({ index: true, Component: h.component(FormFields) })
      ),
      h.aside.props({ className: "space-y-3 border border-neutral-800 p-4", "aria-label": "Form progress" }).children(
        h.p.props({ "data-form-summary": "true", "aria-live": "polite", className: "text-sm" }).children(`${form.validCount} of ${form.reports.length} fields ready`),
        h.ul.props({ className: "space-y-1 text-sm text-neutral-400" }).children(
          form.reports.map((field) => h.li.key(field.name).props({ "data-report": field.name }).children(`${field.label}: ${field.error === null ? "Ready" : "Needs attention"}`))
        )
      ),
      form.invalid ? h.p.props({ role: "alert", className: "text-sm text-rose-400" }).children("Check the highlighted fields.") : null,
      form.preview === null ? null : h.section.props({ "data-form-preview": "true", className: "space-y-3 border border-emerald-900 p-4" }).children(
        h.h2.props({ className: "text-sm font-semibold text-emerald-300" }).children("Profile preview"),
        h.dl.props({ className: "space-y-3 text-sm" }).children(
          form.preview.map((field) => h.div.key(field.name).children(
            h.dt.props({ className: "text-neutral-500" }).children(field.label),
            h.dd.props({ className: "break-words text-neutral-100" }).children(field.value)
          ))
        )
      )
    )
  })
})
