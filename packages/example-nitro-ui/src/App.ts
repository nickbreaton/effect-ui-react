import { Command, Mount, UiSchema } from "@effect/ui"
import { Effect, Queue, Schema, Stream } from "effect"
import { React } from "effect-ui-react"
import {
  createStackNavigator,
  NavigationContainer,
  type StackNavigationProp
} from "nitro-ui-navigation"
import {
  List,
  ScrollView,
  ScrollViewContent,
  TapGestureRecognizer,
  Text,
  useSafeAreaInsets,
  View,
  type ColorSchemeName,
  type EdgeInsets,
  type ListDataSource,
  type ViewRef
} from "nitro-ui-renderer"
import type { ReactNode } from "react"
import {
  colorSchemeSub,
  CommentSchema,
  LoadComments,
  LoadPosts,
  PostSchema,
  PushPost,
  type Post,
  type PostRows
} from "./api"

type Routes = {
  Posts: undefined
  Post: { post: Post }
}

type Nav = StackNavigationProp<Routes>

function themeFor(scheme: ColorSchemeName) {
  const dark = scheme === "dark"
  return {
    bg: dark ? 0x000000ff : 0xffffffff,
    text: dark ? 0xffffffff : 0x000000ff,
    secondary: dark ? 0xaeaeb2ff : 0x666666ff,
    separator: dark ? 0x2c2c2eff : 0xe5e5eaff,
    card: dark ? 0x1c1c1eff : 0xf2f2f7ff
  }
}

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

// ---- Native tap gesture mount (zero React hooks / components) ------------

const OnTap = Mount.makeStream("OnTap", {}, (view: ViewRef) =>
  Stream.callback<void>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const recognizer = new TapGestureRecognizer()
        recognizer.onTap = () => {
          Queue.offerUnsafe(queue, undefined)
        }
        view.setGestureRecognizers([recognizer])
        return recognizer
      }),
      () =>
        Effect.sync(() => {
          view.setGestureRecognizers([])
        })
    )
  )
)

// ---- Post row ------------------------------------------------------------

const PostRowEvents = UiSchema.TaggedEnum({
  Pressed: { post: PostSchema }
})

const PostRowMsg = UiSchema.TaggedEnum({
  Tapped: {}
})

const PostRow = React.component({
  name: "PostRow",
  props: Schema.Struct({
    post: PostSchema,
    scheme: Schema.Literals(["light", "dark"])
  }),
  model: Schema.Struct({}),
  message: PostRowMsg,
  events: PostRowEvents
}).make({
  init: () => ({}),
  update: {
    Tapped: ($) => $.emit(PostRowEvents.Pressed({ post: $.props.post }))
  },
  view: (h) => {
    const theme = themeFor(h.props.scheme)
    return h.el(View)
      .props({
        layout: { flexDirection: "column" },
        style: { background: theme.bg }
      })
      .onMount(OnTap().pipe(Mount.map(() => PostRowMsg.Tapped())))
      .children(
        h.el(View)
          .props({ layout: { paddingHorizontal: 20, paddingVertical: 14, gap: 4 } })
          .children(
            h.el(Text)
              .props({
                fontSize: 17,
                fontWeight: "semibold",
                color: theme.text,
                numberOfLines: 1
              })
              .children(capitalize(h.props.post.title)),
            h.el(Text)
              .props({
                fontSize: 15,
                color: theme.secondary,
                numberOfLines: 2
              })
              .children(h.props.post.body.replace(/\n/g, " "))
          ),
        h.el(View).props({
          layout: { height: 1, marginLeft: 20 },
          style: { background: theme.separator }
        })
      )
  }
})

// ---- Safe area render-prop bridge ----------------------------------------

function SafeAreaInset(props: {
  readonly children: (insets: EdgeInsets) => ReactNode
}): ReactNode {
  return props.children(useSafeAreaInsets())
}

// ---- Posts list screen ---------------------------------------------------

const PostsMsg = UiSchema.TaggedEnum({
  Loaded: { dataSource: Schema.Any },
  Failed: {},
  OpenedPost: { post: PostSchema },
  ColorSchemeChanged: { scheme: Schema.Literals(["light", "dark"]) }
})

const PostsScreen = React.component({
  name: "PostsScreen",
  props: Schema.Struct({
    navigation: Schema.Any
  }),
  model: Schema.Struct({
    status: Schema.Literals(["loading", "ready", "error"]),
    dataSource: Schema.Any,
    scheme: Schema.Literals(["light", "dark"])
  }),
  message: PostsMsg
}).make({
  init: ($) =>
    $.set({
      status: "loading",
      dataSource: undefined,
      scheme: "light"
    }).run(
      LoadPosts.make({}).pipe(
        Command.match({
          onSuccess: ({ dataSource }) => PostsMsg.Loaded({ dataSource }),
          onFailure: () => PostsMsg.Failed()
        })
      )
    ),
  subscriptions: () => [
    colorSchemeSub((scheme) => PostsMsg.ColorSchemeChanged({ scheme }))
  ],
  update: {
    Loaded: ($, { dataSource }) =>
      $.evolve({
        status: () => "ready" as const,
        dataSource: () => dataSource
      }),
    Failed: ($) => $.evolve({ status: () => "error" as const }),
    OpenedPost: ($, { post }) =>
      $.run(PushPost.make({ navigation: $.props.navigation, post }).pipe(Command.asNoop)),
    ColorSchemeChanged: ($, { scheme }) => $.evolve({ scheme: () => scheme })
  },
  view: (h, model) => {
    const theme = themeFor(model.scheme)
    return h.el(SafeAreaInset).children((insets) => {
      if (model.status !== "ready" || model.dataSource === undefined) {
        return h.el(View)
          .props({
            layout: {
              flex: 1,
              justifyContent: "center",
              alignItems: "center",
              paddingTop: insets.top,
              paddingBottom: insets.bottom
            },
            style: { background: theme.bg }
          })
          .children(
            h.el(Text)
              .props({ color: theme.secondary })
              .children(model.status === "loading" ? "Loading posts…" : "Could not load posts.")
          )
      }

      return h.el(View)
        .props({
          layout: { flex: 1 },
          style: { background: theme.bg }
        })
        .children(
          h.el(List<PostRows>).props({
            dataSource: model.dataSource as ListDataSource<PostRows>,
            renderers: {
              post: h.render(({ item }) =>
                PostRow(h, {
                  props: { post: item.data, scheme: model.scheme },
                  onEmit: {
                    Pressed: ({ post }) => PostsMsg.OpenedPost({ post })
                  }
                })
              )
            },
            contentPadding: {
              top: insets.top,
              bottom: insets.bottom
            },
            layout: { flex: 1 },
            estimatedItemSize: 96
          })
        )
    })
  }
})

// ---- Post detail screen --------------------------------------------------

const PostMsg = UiSchema.TaggedEnum({
  CommentsLoaded: { comments: Schema.Array(CommentSchema) },
  CommentsFailed: {},
  ColorSchemeChanged: { scheme: Schema.Literals(["light", "dark"]) }
})

const PostScreen = React.component({
  name: "PostScreen",
  props: Schema.Struct({
    route: Schema.Struct({
      params: Schema.Struct({
        post: PostSchema
      })
    })
  }),
  model: Schema.Struct({
    comments: Schema.NullOr(Schema.Array(CommentSchema)),
    scheme: Schema.Literals(["light", "dark"])
  }),
  message: PostMsg
}).make({
  init: ($) =>
    $.set({
      comments: null,
      scheme: "light"
    }).run(
      LoadComments.make({ postId: $.props.route.params.post.id }).pipe(
        Command.match({
          onSuccess: (comments) => PostMsg.CommentsLoaded({ comments }),
          onFailure: () => PostMsg.CommentsFailed()
        })
      )
    ),
  subscriptions: () => [
    colorSchemeSub((scheme) => PostMsg.ColorSchemeChanged({ scheme }))
  ],
  update: {
    CommentsLoaded: ($, { comments }) => $.evolve({ comments: () => comments }),
    CommentsFailed: ($) => $.evolve({ comments: () => [] }),
    ColorSchemeChanged: ($, { scheme }) => $.evolve({ scheme: () => scheme })
  },
  view: (h, model) => {
    const theme = themeFor(model.scheme)
    const { post } = h.props.route.params
    return h.el(View)
      .props({
        layout: { flex: 1 },
        style: { background: theme.bg }
      })
      .children(
        h.el(ScrollView)
          .props({ layout: { flex: 1 } })
          .children(
            h.el(ScrollViewContent)
              .props({ layout: { padding: 20 } })
              .children(
                h.el(Text)
                  .props({
                    fontSize: 26,
                    fontWeight: "bold",
                    color: theme.text
                  })
                  .children(capitalize(post.title)),
                h.el(Text)
                  .props({
                    fontSize: 13,
                    color: theme.secondary,
                    layout: { marginTop: 6 }
                  })
                  .children(`User ${post.userId} · Post ${post.id}`),
                h.el(Text)
                  .props({
                    fontSize: 17,
                    lineHeight: 24,
                    color: theme.text,
                    layout: { marginTop: 16 }
                  })
                  .children(capitalize(post.body.replace(/\n/g, " "))),
                h.el(Text)
                  .props({
                    fontSize: 20,
                    fontWeight: "bold",
                    color: theme.text,
                    layout: { marginTop: 32, marginBottom: 8 }
                  })
                  .children(model.comments ? `Comments (${model.comments.length})` : "Comments"),
                model.comments === null
                  ? h.el(Text).props({ color: theme.secondary }).children("Loading…")
                  : null,
                ...(model.comments ?? []).map((comment) =>
                  h.el(View)
                    .key(String(comment.id))
                    .props({
                      layout: { padding: 12, marginTop: 10 },
                      style: { background: theme.card, cornerRadius: 12 }
                    })
                    .children(
                      h.el(Text)
                        .props({
                          fontWeight: "semibold",
                          color: theme.text
                        })
                        .children(comment.email),
                      h.el(Text)
                        .props({
                          fontSize: 15,
                          color: theme.secondary,
                          layout: { marginTop: 4 }
                        })
                        .children(capitalize(comment.body.replace(/\n/g, " ")))
                    )
                )
              )
          )
      )
  }
})

// ---- Root Navigation Stack -----------------------------------------------

const Stack = createStackNavigator<Routes>()

export const App = React.component({
  name: "EffectPostsApp",
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: {},
  view: (h) =>
    h.el(NavigationContainer).children(
      h.el(Stack.Navigator)
        .props({ initialRouteName: "Posts" })
        .children(
          h.el(Stack.Screen<"Posts">).props({
            name: "Posts",
            component: h.component(PostsScreen),
            options: { title: "Effect Posts" }
          }),
          h.el(Stack.Screen<"Post">).props({
            name: "Post",
            component: h.component(PostScreen),
            options: { title: "Post" }
          })
        )
    )
})

export type { Nav, Routes }
