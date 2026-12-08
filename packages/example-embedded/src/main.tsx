import { Layer } from "effect"
import { ReactDomHost } from "effect-ui-react/dom"
import { StrictMode, Suspense, useState } from "react"
import { createRoot } from "react-dom/client"
import { OvenTimer } from "./OvenTimer"

// The Effect UI component, made into a React component. Each rendered copy
// starts its own tree, and unmounting it releases that tree.
const EmbeddedOvenTimer = ReactDomHost.toReactComponent(OvenTimer, ({ pizza }) => pizza, Layer.empty)

// An existing React app. It knows nothing about Effect: it renders the
// embedded component like any other, inside a Suspense boundary.
function App() {
  const [showTimer, setShowTimer] = useState(true)
  return (
    <main className="app">
      <h1>Pizza oven</h1>
      <label className="toggle">
        <input type="checkbox" checked={showTimer} onChange={(event) => setShowTimer(event.currentTarget.checked)} />
        Bake pizza
      </label>
      {showTimer && (
        <Suspense>
          <EmbeddedOvenTimer pizza="pineapple" />
        </Suspense>
      )}
    </main>
  )
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
