import {
  createElement,
  useImperativeHandle,
  useSyncExternalStore,
  type ComponentType,
  type ReactNode,
  type Ref
} from "react"
import type { TextInputChange, TextInputEdit } from "nitro-ui-renderer"

/**
 * A DOM stand-in for `nitro-ui-renderer`, shared by the NitroUI test files.
 * Each test file installs it before importing the module under test:
 *
 *   vi.mock("nitro-ui-renderer", async () => (await import("./testing/NitroRendererMock")).makeNitroRendererMock())
 *
 * and calls `resetNitroRendererMock()` in `beforeEach`.
 */


export const MockGestureState = {
  Possible: 0,
  Began: 1,
  Changed: 2,
  Ended: 3,
  Cancelled: 4,
  Failed: 5
} as const

export class FakeTapGestureRecognizer {
  isEnabled = true
  state = MockGestureState.Ended
  numberOfTouches = 1
  numberOfTapsRequired = 1
  numberOfTouchesRequired = 1
  disposed = false
  onTap?: ((recognizer: FakeTapGestureRecognizer, view: FakeViewHandle) => void) | undefined

  constructor() {
    taps.push(this)
  }

  dispose() {
    this.disposed = true
  }

  fire(view: FakeViewHandle) {
    this.onTap?.(this, view)
  }
}

export interface FakeViewHandle {
  readonly kind: string
  isUserInteractionEnabled: boolean
  recognizers: Array<FakeTapGestureRecognizer>
  setGestureRecognizers: (list?: Array<FakeTapGestureRecognizer>) => void
  setText?: (text: string) => void
  lastSetText?: string | undefined
}

export interface CapturedTextInputProps {
  readonly defaultValue?: string | undefined
  readonly placeholder?: string | undefined
  readonly multiline?: boolean | undefined
  readonly onBeforeTextChange?: ((edit: TextInputEdit) => string) | undefined
  readonly onTextChanged?: ((change: TextInputChange) => void) | undefined
  readonly onSelectionChanged?: ((change: TextInputChange) => void) | undefined
  readonly hasRawGestures: boolean
}

export const taps: Array<FakeTapGestureRecognizer> = []
export const handles: Array<FakeViewHandle> = []
export const textInputRenders: Array<CapturedTextInputProps> = []
let mockSystemColorScheme: "light" | "dark" = "light"
let mockRegisterApp: ((App: ComponentType) => void) | undefined
export function setMockRegisterApp(handler: ((App: ComponentType) => void) | undefined) {
  mockRegisterApp = handler
}
export const mockColorSchemeListeners = new Set<() => void>()
export function setMockSystemColorScheme(next: "light" | "dark") {
  if (mockSystemColorScheme === next) return
  mockSystemColorScheme = next
  for (const listener of mockColorSchemeListeners) listener()
}
function subscribeMockColorScheme(listener: () => void) {
  mockColorSchemeListeners.add(listener)
  return () => {
    mockColorSchemeListeners.delete(listener)
  }
}


export function resetNitroRendererMock() {
  taps.length = 0
  handles.length = 0
  textInputRenders.length = 0
  mockSystemColorScheme = "light"
  mockRegisterApp = undefined
  mockColorSchemeListeners.clear()
}

export function makeNitroRendererMock() {
  const makeMockView = (kind: string, attr: string) =>
    ({
      children,
      ref,
      layout,
      color,
      fontSize,
      resizeMode,
      recyclingKey,
      ...rest
    }: {
      readonly children?: ReactNode
      readonly ref?: Ref<FakeViewHandle>
      readonly layout?: Record<string, unknown>
      readonly color?: unknown
      readonly fontSize?: number
      readonly resizeMode?: string
      readonly recyclingKey?: string
      readonly [key: string]: unknown
    }) => {
      useImperativeHandle(
        ref,
        () => {
          const handle: FakeViewHandle = {
            kind,
            isUserInteractionEnabled: false,
            recognizers: [],
            setGestureRecognizers(list = []) {
              this.recognizers = list
            }
          }
          handles.push(handle)
          return handle
        },
        []
      )
      return createElement(
        "div",
        {
          [attr]: "true",
          "data-layout": layout ? JSON.stringify(layout) : undefined,
          "data-color": color !== undefined ? String(color) : undefined,
          "data-font-size": fontSize !== undefined ? String(fontSize) : undefined,
          "data-resize-mode": resizeMode,
          "data-recycling-key": recyclingKey,
          "data-has-raw-gestures": "gestureRecognizers" in rest ? "true" : "false"
        },
        children
      )
    }

  const MockMaskedView = ({
    maskElement,
    children,
    ref,
    layout,
    ...rest
  }: {
    readonly maskElement: ReactNode
    readonly children?: ReactNode
    readonly ref?: Ref<FakeViewHandle>
    readonly layout?: Record<string, unknown>
    readonly [key: string]: unknown
  }) => {
    useImperativeHandle(
      ref,
      () => {
        const handle: FakeViewHandle = {
          kind: "MaskedView",
          isUserInteractionEnabled: false,
          recognizers: [],
          setGestureRecognizers(list = []) {
            this.recognizers = list
          }
        }
        handles.push(handle)
        return handle
      },
      []
    )
    return createElement(
      "div",
      {
        "data-nitro-masked-view": "true",
        "data-layout": layout ? JSON.stringify(layout) : undefined,
        "data-has-raw-gestures": "gestureRecognizers" in rest ? "true" : "false"
      },
      createElement("div", { "data-nitro-mask-slot": "true" }, maskElement),
      createElement("div", { "data-nitro-masked-content": "true" }, children)
    )
  }

  const MockTextInput = ({
    ref,
    defaultValue,
    placeholder,
    multiline,
    onBeforeTextChange,
    onTextChanged,
    onSelectionChanged,
    ...rest
  }: {
    readonly ref?: Ref<FakeViewHandle>
    readonly defaultValue?: string
    readonly placeholder?: string
    readonly multiline?: boolean
    readonly onBeforeTextChange?: (edit: TextInputEdit) => string
    readonly onTextChanged?: (change: TextInputChange) => void
    readonly onSelectionChanged?: (change: TextInputChange) => void
    readonly [key: string]: unknown
  }) => {
    textInputRenders.push({
      defaultValue,
      placeholder,
      multiline,
      onBeforeTextChange,
      onTextChanged,
      onSelectionChanged,
      hasRawGestures: "gestureRecognizers" in rest
    })
    useImperativeHandle(
      ref,
      () => {
        const handle: FakeViewHandle = {
          kind: "TextInput",
          isUserInteractionEnabled: false,
          recognizers: [],
          setGestureRecognizers(list = []) {
            this.recognizers = list
          },
          setText(text: string) {
            this.lastSetText = text
          }
        }
        handles.push(handle)
        return handle
      },
      []
    )
    return createElement("input", {
      "data-nitro-text-input": "true",
      defaultValue,
      placeholder,
      "data-multiline": multiline ? "true" : "false",
      "data-has-raw-gestures": "gestureRecognizers" in rest ? "true" : "false"
    })
  }

  return {
    View: makeMockView("View", "data-nitro-view"),
    Text: makeMockView("Text", "data-nitro-text"),
    ScrollView: makeMockView("ScrollView", "data-nitro-scroll-view"),
    ScrollViewContent: makeMockView("ScrollViewContent", "data-nitro-scroll-content"),
    Image: makeMockView("Image", "data-nitro-image"),
    MaskedView: MockMaskedView,
    TextInput: MockTextInput,
    useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }),
    useColorScheme: () =>
      useSyncExternalStore(
        subscribeMockColorScheme,
        () => mockSystemColorScheme,
        () => mockSystemColorScheme
      ),
    Appearance: {
      getColorScheme: () => mockSystemColorScheme
    },
    GestureRecognizerState: MockGestureState,
    TapGestureRecognizer: FakeTapGestureRecognizer,
    registerApp: (App: ComponentType) => {
      mockRegisterApp?.(App)
    }
  }
}
