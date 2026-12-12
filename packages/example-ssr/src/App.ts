import { UiSchema } from "effect/ui"
import { HtmlKeyboard, HtmlSubscription } from "effect/ui/html"
import { Schema } from "effect"
import { React } from "effect-ui-react"
import "effect-ui-react/dom"

const Post = Schema.Struct({ id: Schema.String, title: Schema.String, likes: Schema.Number })

const visiblePosts = (posts: ReadonlyArray<typeof Post.Type>, filter: string) => {
  const query = filter.trim().toLowerCase()
  return posts.filter((post) => post.title.toLowerCase().includes(query))
}

export const AppProps = Schema.Struct({
  renderedAt: Schema.String,
  posts: Schema.Array(Post)
})
export type AppProps = typeof AppProps.Type

export const AppMessage = UiSchema.TaggedEnum({
  Liked: { id: Schema.String },
  ChangedFilter: { filter: Schema.String }
})

/**
 * The same component renders on the server (to HTML) and on the client (to
 * hydrate that HTML). Its Model starts from props, so both renders agree.
 */
export const App = React.component({
  name: "App",
  props: AppProps,
  model: Schema.Struct({ liked: Schema.Array(Schema.String), filter: Schema.String }),
  message: AppMessage
}).make({
  init: () => ({ liked: [], filter: "" }),
  update: {
    Liked: ($, { id }) => ({
      ...$.model,
      liked: $.model.liked.includes(id) ? $.model.liked.filter((x) => x !== id) : [...$.model.liked, id]
    }),
    ChangedFilter: ($, { filter }) => ({ ...$.model, filter })
  },
  view: (h, model) => {
    const posts = visiblePosts(h.props.posts, model.filter)
    return h.main.props({ className: "app" }).children(
      h.h1("Server-rendered posts"),
      h.p.props({ className: "meta" }).children(`Rendered on the server at ${h.props.renderedAt}`),
      h.input.props({
        type: "search",
        placeholder: "Filter posts",
        value: model.filter,
        onChange: h.event((event) => AppMessage.ChangedFilter({ filter: event.currentTarget.value }))
      }),
      h.ul.props({ className: "posts" }).children(
        ...posts.map((post) => {
          const liked = model.liked.includes(post.id)
          return h.li.key(post.id).children(
            h.span(post.title),
            h.button
              .props({ type: "button", "aria-pressed": liked, onClick: h.event(AppMessage.Liked({ id: post.id })) })
              .children(`♥ ${post.likes + (liked ? 1 : 0)}`)
          )
        })
      ),
      posts.length === 0 ? h.p.props({ className: "meta" }).children("No posts match.") : null
    )
  },
  subscriptions: ({ props, model }) => [
    HtmlSubscription.onDocument(
      "keydown",
      // Match physical number keys: Shift changes event.key to symbols on many layouts.
      (payload) => HtmlKeyboard.shortcuts(
        visiblePosts(props.posts, model.filter).slice(0, 9).map((post, index) => ({
          key: `Digit${index + 1}`,
          shift: true,
          message: AppMessage.Liked({ id: post.id })
        }))
      )({ ...payload, key: payload.code }),
      { preventDefault: true }
    )
  ]
})
