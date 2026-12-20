import { Command, UiSchema, Renderer } from "effect/ui"
import { Effect, Option, Schema } from "effect"
import { React, ReactRefs } from "effect-ui-react"
import {
  ColorScheme,
  createStackNavigator,
  Gesture,
  List,
  NavigationContainer,
  SafeAreaInset,
  ScrollView,
  ScrollViewContent,
  Text,
  TextInput,
  View,
  type ColorSchemeName
} from "effect-ui-nitro"
import type { TextInputChange, TextInputRef } from "nitro-ui-renderer"
import { DismissKeyboard } from "./services/DismissKeyboard"
import { LoadMenu } from "./services/LoadMenu"
import { MenuListStore } from "./services/MenuListStore"
import { PizzaApi, type Pizza } from "./services/PizzaApi"
import { PlaceOrder } from "./services/PlaceOrder"
import { PushPizza, type Routes } from "./services/PushPizza"

function themeFor(scheme: ColorSchemeName) {
  const dark = scheme === "dark"
  return {
    bg: dark ? 0x000000ff : 0xffffffff,
    text: dark ? 0xffffffff : 0x000000ff,
    secondary: dark ? 0xaeaeb2ff : 0x666666ff,
    separator: dark ? 0x2c2c2eff : 0xe5e5eaff,
    card: dark ? 0x1c1c1eff : 0xf2f2f7ff,
    accent: dark ? 0xff9f0aff : 0xff9500ff,
    onAccent: 0xffffffff,
    error: dark ? 0xff453aff : 0xff3b30ff
  }
}

// The menu flags one pizza as controversial; this pizzeria calls it a favorite.
function details(pizza: Pizza) {
  return [
    `$${pizza.price.toFixed(2)}`,
    pizza.vegetarian ? "Vegetarian" : null,
    pizza.controversial ? "★ Favorite" : null
  ].filter((part) => part !== null).join(" · ")
}

// ---- Pizza row -----------------------------------------------------------

const PizzaRowEvents = UiSchema.TaggedEnum({
  Pressed: { pizza: PizzaApi.Pizza }
})

const PizzaRowMsg = UiSchema.TaggedEnum({
  Tapped: {}
})

const PizzaRow = React.component({
  name: "PizzaRow",
  props: Schema.Struct({
    pizza: PizzaApi.Pizza
  }),
  model: Schema.Struct({}),
  message: PizzaRowMsg,
  events: PizzaRowEvents,
  reads: { scheme: ColorScheme }
}).make({
  init: () => ({}),
  update: {
    Tapped: ($) => $.emit(PizzaRowEvents.Pressed({ pizza: $.props.pizza }))
  },
  view: (h) => {
    const theme = themeFor(h.reads.scheme)
    return View(h, {
      props: {
        layout: { flexDirection: "column" },
        style: { background: theme.bg },
        gestureRecognizers: [Gesture.tap(PizzaRowMsg.Tapped())]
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
            numberOfLines: 1,
            iosRenderer: "core-text"
          }
        }).children(h.props.pizza.name),
        Text(h, {
          props: {
            fontSize: 15,
            color: theme.secondary,
            numberOfLines: 1,
            iosRenderer: "core-text"
          }
        }).children(details(h.props.pizza))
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

// ---- Menu screen ---------------------------------------------------------

const MenuMsg = UiSchema.TaggedEnum({
  Loaded: { dataSource: MenuListStore.DataSource },
  Failed: {},
  PulledRefresh: {},
  OpenedPizza: { pizza: PizzaApi.Pizza }
})

const loadMenuCommand = () =>
  LoadMenu.make({}).pipe(
    Command.match({
      onSuccess: ({ dataSource }) => MenuMsg.Loaded({ dataSource }),
      onFailure: () => MenuMsg.Failed()
    })
  )

const MenuScreen = React.component({
  name: "MenuScreen",
  props: Schema.Struct({
    navigation: PushPizza.Navigation
  }),
  model: Schema.Struct({
    status: Schema.Literals(["loading", "ready", "error"]),
    dataSource: Schema.NullOr(MenuListStore.DataSource)
  }),
  message: MenuMsg,
  reads: { scheme: ColorScheme }
}).make({
  init: ($) =>
    $.set({
      status: "loading",
      dataSource: null
    }).run(loadMenuCommand()),
  update: {
    Loaded: ($, { dataSource }) =>
      $.evolve({
        status: () => "ready" as const,
        dataSource: () => dataSource
      }),
    Failed: ($) =>
      $.model.status === "ready" ? $ : $.evolve({ status: () => "error" as const }),
    PulledRefresh: ($) => $.run(loadMenuCommand()),
    OpenedPizza: ($, { pizza }) =>
      $.run(PushPizza.make({ navigation: $.props.navigation, pizza }).pipe(Command.asNoop))
  },
  view: (h, model) => {
    const theme = themeFor(h.reads.scheme)
    return SafeAreaInset(h, (insets) => {
      if (model.status !== "ready" || model.dataSource === null) {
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
          Text(h, {
            props: { color: theme.secondary, numberOfLines: 1, iosRenderer: "core-text" }
          }).children(
            model.status === "loading" ? "Loading the menu…" : "Could not load the menu."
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
            dataSource: model.dataSource,
            refreshControl: {
              refreshing: h.isRunning(LoadMenu),
              onRefresh: MenuMsg.PulledRefresh(),
              progressViewOffset: insets.top,
              tintColor: theme.secondary
            },
            contentPadding: {
              top: insets.top,
              bottom: insets.bottom
            },
            layout: { flex: 1 },
            estimatedItemSize: 72
          },
          renderers: {
            pizza: ({ item }) =>
              PizzaRow(h, {
                props: { pizza: item.data },
                onEmit: {
                  Pressed: ({ pizza }) => MenuMsg.OpenedPizza({ pizza })
                }
              })
          }
        })
      )
    })
  }
})

// ---- Pizza screen --------------------------------------------------------

const sizes = [
  { size: "S", label: "Small" },
  { size: "M", label: "Medium" },
  { size: "L", label: "Large" }
] as const

const dismissKeyboard = () => DismissKeyboard.make().pipe(Command.asNoop)

// The address field keeps its own text, so clearing it goes through its ref.
const addressInput = Renderer.ref<TextInputRef>("address-input")

const ClearAddress = Command.make("ClearAddress", {}, () =>
  ReactRefs.lookup(addressInput).pipe(
    Effect.map(Option.map((input) => input.setText("")))
  )
)

const PizzaMsg = UiSchema.TaggedEnum({
  PickedSize: { size: PizzaApi.Size },
  AddressChanged: { text: Schema.String },
  TappedOrder: {},
  TappedOutside: {},
  OrderPlaced: { order: PizzaApi.Order },
  OrderFailed: { message: Schema.String }
})

const PizzaScreen = React.component({
  name: "PizzaScreen",
  props: Schema.Struct({
    route: Schema.Struct({
      params: Schema.Struct({
        pizza: PizzaApi.Pizza
      })
    })
  }),
  model: Schema.Struct({
    size: PizzaApi.Size,
    address: Schema.String,
    order: Schema.NullOr(PizzaApi.Order),
    error: Schema.NullOr(Schema.String)
  }),
  message: PizzaMsg,
  reads: { scheme: ColorScheme }
}).make({
  init: () => ({ size: "M" as const, address: "", order: null, error: null }),
  update: {
    PickedSize: ($, { size }) => $.evolve({ size: () => size }),
    AddressChanged: ($, { text }) => $.evolve({ address: () => text }),
    TappedOrder: ($) =>
      $.evolve({ error: () => null }).run(dismissKeyboard()).run(
        PlaceOrder.make({
          pizzaId: $.props.route.params.pizza.id,
          size: $.model.size,
          address: $.model.address.trim()
        }).pipe(
          Command.match({
            onSuccess: (order) => PizzaMsg.OrderPlaced({ order }),
            onFailure: (message) => PizzaMsg.OrderFailed({ message })
          })
        )
      ),
    TappedOutside: ($) => $.run(dismissKeyboard()),
    OrderPlaced: ($, { order }) =>
      $.evolve({ order: () => order, address: () => "" }).run(
        ClearAddress.make().pipe(Command.asNoop)
      ),
    OrderFailed: ($, { message }) => $.evolve({ error: () => message })
  },
  view: (h, model) => {
    const theme = themeFor(h.reads.scheme)
    const { pizza } = h.props.route.params
    const placing = h.isRunning(PlaceOrder)

    return View(h, {
      props: {
        layout: { flex: 1 },
        style: { background: theme.bg },
        gestureRecognizers: [Gesture.tap(PizzaMsg.TappedOutside())]
      }
    }).children(
      ScrollView(h, { props: { layout: { flex: 1 } } }).children(
        ScrollViewContent(h, { props: { layout: { padding: 20 } } }).children(
          Text(h, {
            props: {
              fontSize: 30,
              fontWeight: "bold",
              color: theme.text,
              iosRenderer: "label"
            }
          }).children(pizza.name),
          Text(h, {
            props: {
              fontSize: 15,
              color: theme.secondary,
              layout: { marginTop: 6 },
              numberOfLines: 1,
              iosRenderer: "core-text"
            }
          }).children(details(pizza)),

          Text(h, {
            props: {
              fontSize: 20,
              fontWeight: "bold",
              color: theme.text,
              layout: { marginTop: 28, marginBottom: 10 },
              numberOfLines: 1,
              iosRenderer: "core-text"
            }
          }).children("Size"),
          View(h, { props: { layout: { flexDirection: "row", gap: 10 } } }).children(
            ...sizes.map(({ size, label }) => {
              const selected = model.size === size
              return View(h, {
                props: {
                  layout: { flex: 1, paddingVertical: 12, alignItems: "center" },
                  style: {
                    background: selected ? theme.accent : theme.card,
                    cornerRadius: 12
                  },
                  gestureRecognizers: [Gesture.tap(PizzaMsg.PickedSize({ size }))]
                }
              })
                .key(size)
                .children(
                  Text(h, {
                    props: {
                      fontWeight: "semibold",
                      color: selected ? theme.onAccent : theme.text,
                      numberOfLines: 1,
                      iosRenderer: "core-text"
                    }
                  }).children(label)
                )
            })
          ),

          Text(h, {
            props: {
              fontSize: 20,
              fontWeight: "bold",
              color: theme.text,
              layout: { marginTop: 28, marginBottom: 10 },
              numberOfLines: 1,
              iosRenderer: "core-text"
            }
          }).children("Delivery address"),
          TextInput(h, {
            props: {
              placeholder: "Street and city",
              onTextChanged: (change: TextInputChange) =>
                PizzaMsg.AddressChanged({ text: change.text }),
              layout: { paddingHorizontal: 12 },
              style: { background: theme.card, cornerRadius: 12 }
            }
          }).ref(addressInput),

          View(h, {
            props: {
              layout: { marginTop: 28, paddingVertical: 14, alignItems: "center" },
              style: { background: theme.accent, cornerRadius: 14 },
              gestureRecognizers: placing ? [] : [Gesture.tap(PizzaMsg.TappedOrder())]
            }
          }).children(
            Text(h, {
              props: {
                fontSize: 17,
                fontWeight: "semibold",
                color: theme.onAccent,
                numberOfLines: 1,
                iosRenderer: "core-text"
              }
            }).children(placing ? "Placing order…" : "Order")
          ),

          model.error === null
            ? null
            : Text(h, {
              props: { color: theme.error, layout: { marginTop: 12 }, iosRenderer: "label" }
            }).children(model.error),

          model.order === null
            ? null
            : View(h, {
              props: {
                layout: { padding: 14, marginTop: 16, gap: 4 },
                style: { background: theme.card, cornerRadius: 12 }
              }
            }).children(
              Text(h, {
                props: { fontWeight: "semibold", color: theme.text, numberOfLines: 1, iosRenderer: "core-text" }
              }).children(
                `Order #${model.order.id} ${model.order.status}`
              ),
              Text(h, { props: { fontSize: 15, color: theme.secondary, iosRenderer: "label" } }).children(
                `${model.order.pizza} (${model.order.size}) to ${model.order.address}, about ${model.order.etaMinutes} min`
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
  name: "EffectPizzaApp",
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: {},
  view: (h) =>
    NavigationContainer(h).children(
      Stack.Navigator(h, { props: { initialRouteName: "Menu" } }).children(
        Stack.Screen(h, {
          props: {
            name: "Menu",
            component: MenuScreen,
            options: { title: "Menu" }
          }
        }),
        Stack.Screen(h, {
          props: {
            name: "Pizza",
            component: PizzaScreen,
            options: { title: "Order" }
          }
        })
      )
    )
})

