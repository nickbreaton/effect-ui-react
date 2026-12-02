import { Command, UiSchema } from "@effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { React } from "effect-ui-react"
import { ReactDomCommand } from "effect-ui-react/dom"
import { AddNote, WatchNotes } from "../notes-store"

const NoteInput = React.ref<HTMLInputElement>("NoteInput")

const Message = UiSchema.TaggedEnum({
  DraftChanged: { value: Schema.String },
  Submitted: {},
  FocusRequested: {}
})

const focusNoteInput = () => ReactDomCommand.Focus.make({ ref: NoteInput }).pipe(Command.asNoop)

export const NotesPage = React.component({
  name: "NotesPage",
  model: Schema.Struct({ draft: Schema.String }),
  message: Message,
  queries: {
    notes: { query: WatchNotes, args: () => ({}) }
  }
}).make({
  init: ($) => $.set({ draft: "" }).run(focusNoteInput()),
  update: {
    DraftChanged: ($, { value }) => $.evolve({ draft: () => value }),
    Submitted: ($) => {
      const text = $.model.draft.trim()
      if (text.length === 0) return $.run(focusNoteInput())
      return $.evolve({ draft: () => "" }).run(AddNote.make({ text }), focusNoteInput())
    },
    FocusRequested: ($) => $.run(focusNoteInput())
  },
  view: (h, model) => {
    const notes = AsyncResult.getOrElse(h.queries.notes, () => [])
    return h.element("section", {
      "data-page": "notes",
      className: "space-y-4",
      children: [
        h.element("div", {
          className: "flex items-center justify-between",
          children: [
            h.element("h1", { className: "text-base font-semibold", children: "Notes" }),
            h.element("button", {
              type: "button",
              "data-action": "focus-note-input",
              className: "cursor-pointer border border-neutral-800 px-2 py-0.5 text-xs text-neutral-400 hover:border-neutral-500 hover:text-neutral-200",
              onClick: h.event(Message.FocusRequested()),
              children: "[Focus Input]"
            })
          ]
        }),
        h.element("form", {
          className: "flex gap-2",
          onSubmit: h.event(Message.Submitted(), { preventDefault: true }),
          children: [
            h.element("input", {
              ref: NoteInput,
              type: "text",
              "data-input": "note",
              value: model.draft,
              placeholder: "Add a note...",
              className: "flex-1 border-b border-neutral-700 bg-transparent px-1 py-0.5 text-neutral-100 outline-none focus:border-neutral-400",
              onChange: h.event((event) =>
                Message.DraftChanged({ value: event.currentTarget.value })
              )
            }),
            h.element("button", {
              type: "submit",
              className: "cursor-pointer border border-neutral-700 px-2 py-0.5 hover:border-neutral-400",
              children: "[Add]"
            })
          ]
        }),
        h.element("ul", {
          className: "m-0 list-none space-y-1 p-0",
          children: notes.map((note) =>
            h.element("li", {
              key: String(note.id),
              "data-note": "true",
              children: `- ${note.text}`
            })
          )
        })
      ]
    })
  }
})
