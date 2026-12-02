import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { React } from "effect-ui-react"
import {
  createStackNavigator,
  Gesture,
  GestureRecognizerState,
  Image,
  List,
  NavigationContainer,
  SafeAreaInset,
  ScrollView,
  ScrollViewContent,
  Text,
  View,
  type ListDataSource,
  type StackNavigationProp
} from "effect-ui-react/nitro-ui"
import { ColorScheme, type ColorSchemeName } from "./services/ColorScheme"
import { LoadComments } from "./services/LoadComments"
import { LoadPostImage } from "./services/LoadPostImage"
import { LoadPosts } from "./services/LoadPosts"
import type { ImageLoader } from "./services/PostImages"
import { PostsApi, type Post } from "./services/PostsApi"
import type { PostRows } from "./services/PostsListStore"
import { PushPost } from "./services/PushPost"
import { SharePostImage } from "./services/SharePostImage"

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

// ---- Post row ------------------------------------------------------------

const PostRowEvents = UiSchema.TaggedEnum({
  Pressed: { post: PostsApi.Post }
})

const PostRowMsg = UiSchema.TaggedEnum({
  Tapped: {}
})

const PostRow = React.component({
  name: "PostRow",
  props: Schema.Struct({
    post: PostsApi.Post,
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
    return View(h, {
      props: {
        layout: { flexDirection: "column" },
        style: { background: theme.bg },
        gestureRecognizers: [Gesture.tap(PostRowMsg.Tapped())]
      }
    }).children(
      View(h, {
        props: { layout: { paddingHorizontal: 20, paddingVertical: 14, gap: 4 } }
      }).children(
        Text(h, {
          props: {
            fontSize: 17,
            fontWeight: "semibold",
            color: theme.text,
            numberOfLines: 1
          }
        }).children(capitalize(h.props.post.title)),
        Text(h, {
          props: {
            fontSize: 15,
            color: theme.secondary,
            numberOfLines: 2
          }
        }).children(h.props.post.body.replace(/\n/g, " "))
      ),
      View(h, {
        props: {
          layout: { height: 1, marginLeft: 20 },
          style: { background: theme.separator }
        }
      })
    )
  }
})

// ---- Posts list screen ---------------------------------------------------

const PostsMsg = UiSchema.TaggedEnum({
  Loaded: { dataSource: Schema.Any },
  Failed: {},
  PulledRefresh: {},
  OpenedPost: { post: PostsApi.Post },
  ColorSchemeChanged: { scheme: Schema.Literals(["light", "dark"]) }
})

const loadPostsCommand = () =>
  LoadPosts.make({}).pipe(
    Command.match({
      onSuccess: ({ dataSource }) => PostsMsg.Loaded({ dataSource }),
      onFailure: () => PostsMsg.Failed()
    })
  )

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
    }).run(loadPostsCommand()),
  subscriptions: () => [
    ColorScheme.subscription((scheme) => PostsMsg.ColorSchemeChanged({ scheme }))
  ],
  update: {
    Loaded: ($, { dataSource }) =>
      $.evolve({
        status: () => "ready" as const,
        dataSource: () => dataSource
      }),
    Failed: ($) =>
      $.model.status === "ready" ? $ : $.evolve({ status: () => "error" as const }),
    PulledRefresh: ($) => $.run(loadPostsCommand()),
    OpenedPost: ($, { post }) =>
      $.run(PushPost.make({ navigation: $.props.navigation, post }).pipe(Command.asNoop)),
    ColorSchemeChanged: ($, { scheme }) => $.evolve({ scheme: () => scheme })
  },
  view: (h, model) => {
    const theme = themeFor(model.scheme)
    return SafeAreaInset(h, (insets) => {
      if (model.status !== "ready" || model.dataSource === undefined) {
        return View(h, {
          props: {
            layout: {
              flex: 1,
              justifyContent: "center",
              alignItems: "center",
              paddingTop: insets.top,
              paddingBottom: insets.bottom
            },
            style: { background: theme.bg }
          }
        }).children(
          Text(h, { props: { color: theme.secondary } }).children(
            model.status === "loading" ? "Loading posts…" : "Could not load posts."
          )
        )
      }

      return View(h, {
        props: {
          layout: { flex: 1 },
          style: { background: theme.bg }
        }
      }).children(
        List(h, {
          props: {
            dataSource: model.dataSource as ListDataSource<PostRows>,
            refreshControl: {
              refreshing: h.isRunning(LoadPosts),
              onRefresh: PostsMsg.PulledRefresh(),
              progressViewOffset: insets.top,
              tintColor: theme.secondary
            },
            contentPadding: {
              top: insets.top,
              bottom: insets.bottom
            },
            layout: { flex: 1 },
            estimatedItemSize: 96
          },
          renderers: {
            post: ({ item }) =>
              PostRow(h, {
                props: { post: item.data, scheme: model.scheme },
                onEmit: {
                  Pressed: ({ post }) => PostsMsg.OpenedPost({ post })
                }
              })
          }
        })
      )
    })
  }
})

// ---- Post detail screen --------------------------------------------------

const PostMsg = UiSchema.TaggedEnum({
  CommentsLoaded: { comments: Schema.Array(PostsApi.Comment) },
  CommentsFailed: {},
  ImageReady: { imageLoader: Schema.Any },
  LongPressedImage: {},
  ColorSchemeChanged: { scheme: Schema.Literals(["light", "dark"]) }
})

const PostScreen = React.component({
  name: "PostScreen",
  props: Schema.Struct({
    route: Schema.Struct({
      params: Schema.Struct({
        post: PostsApi.Post
      })
    })
  }),
  model: Schema.Struct({
    comments: Schema.NullOr(Schema.Array(PostsApi.Comment)),
    imageLoader: Schema.Any,
    scheme: Schema.Literals(["light", "dark"])
  }),
  message: PostMsg
}).make({
  init: ($) =>
    $.set({
      comments: null,
      imageLoader: undefined,
      scheme: "light"
    })
      .run(
        LoadComments.make({ postId: $.props.route.params.post.id }).pipe(
          Command.match({
            onSuccess: (comments) => PostMsg.CommentsLoaded({ comments }),
            onFailure: () => PostMsg.CommentsFailed()
          })
        )
      )
      .run(
        LoadPostImage.make({ postId: $.props.route.params.post.id }).pipe(
          Command.map((imageLoader) => PostMsg.ImageReady({ imageLoader }))
        )
      ),
  subscriptions: () => [
    ColorScheme.subscription((scheme) => PostMsg.ColorSchemeChanged({ scheme }))
  ],
  update: {
    CommentsLoaded: ($, { comments }) => $.evolve({ comments: () => comments }),
    CommentsFailed: ($) => $.evolve({ comments: () => [] }),
    ImageReady: ($, { imageLoader }) => $.evolve({ imageLoader: () => imageLoader }),
    LongPressedImage: ($) =>
      $.run(
        SharePostImage.make({
          postId: $.props.route.params.post.id,
          title: capitalize($.props.route.params.post.title)
        }).pipe(Command.asNoop)
      ),
    ColorSchemeChanged: ($, { scheme }) => $.evolve({ scheme: () => scheme })
  },
  view: (h, model) => {
    const theme = themeFor(model.scheme)
    const { post } = h.props.route.params
    return View(h, {
      props: {
        layout: { flex: 1 },
        style: { background: theme.bg }
      }
    }).children(
      ScrollView(h, { props: { layout: { flex: 1 } } }).children(
        ScrollViewContent(h, { props: { layout: { padding: 20 } } }).children(
          Image(h, {
            props: {
              image: model.imageLoader as ImageLoader | undefined,
              resizeMode: "cover",
              recyclingKey: `post-${post.id}`,
              layout: {
                width: "100%",
                height: 210,
                marginBottom: 16,
                overflow: "hidden"
              },
              style: {
                background: theme.card,
                cornerRadius: 14
              },
              gestureRecognizers: [
                Gesture.longPress((event) =>
                  event.state === GestureRecognizerState.Began
                    ? PostMsg.LongPressedImage()
                    : undefined
                )
              ]
            }
          }),
          Text(h, {
            props: {
              fontSize: 26,
              fontWeight: "bold",
              color: theme.text
            }
          }).children(capitalize(post.title)),
          Text(h, {
            props: {
              fontSize: 13,
              color: theme.secondary,
              layout: { marginTop: 6 }
            }
          }).children(`User ${post.userId} · Post ${post.id}`),
          Text(h, {
            props: {
              fontSize: 17,
              lineHeight: 24,
              color: theme.text,
              layout: { marginTop: 16 }
            }
          }).children(capitalize(post.body.replace(/\n/g, " "))),
          Text(h, {
            props: {
              fontSize: 20,
              fontWeight: "bold",
              color: theme.text,
              layout: { marginTop: 32, marginBottom: 8 }
            }
          }).children(model.comments ? `Comments (${model.comments.length})` : "Comments"),
          model.comments === null
            ? Text(h, { props: { color: theme.secondary } }).children("Loading…")
            : null,
          ...(model.comments ?? []).map((comment) =>
            View(h, {
              props: {
                layout: { padding: 12, marginTop: 10 },
                style: { background: theme.card, cornerRadius: 12 }
              }
            })
              .key(String(comment.id))
              .children(
                Text(h, {
                  props: {
                    fontWeight: "semibold",
                    color: theme.text
                  }
                }).children(comment.email),
                Text(h, {
                  props: {
                    fontSize: 15,
                    color: theme.secondary,
                    layout: { marginTop: 4 }
                  }
                }).children(capitalize(comment.body.replace(/\n/g, " ")))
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
    NavigationContainer(h).children(
      Stack.Navigator(h, { props: { initialRouteName: "Posts" } }).children(
        Stack.Screen(h, {
          props: {
            name: "Posts",
            component: PostsScreen,
            options: { title: "Effect Posts" }
          }
        }),
        Stack.Screen(h, {
          props: {
            name: "Post",
            component: PostScreen,
            options: { title: "Post" }
          }
        })
      )
    )
})

export type { Nav, Routes }
