# Changelog

## 0.3.0 (Unreleased)

### Breaking changes

- Remove the unchanged browser API aliases from `effect-ui-react/dom`. Import their original modules directly from `effect/ui/html`:

  | Removed alias | Replacement |
  | --- | --- |
  | `ReactDomFiles` | `HtmlFiles` |
  | `ReactDomHead` | `HtmlHead` |
  | `ReactDomImages` | `HtmlImages` |
  | `ReactDomKeyboard` | `HtmlKeyboard` |
  | `ReactDomRouter` | `BrowserRouter` |
  | `ReactDomScheduler` | `HtmlScheduler` |
  | `ReactDomSubscription` | `HtmlSubscription` |

- Remove `ReactDomCommand.WaitForPaint` and `ReactDomCommand.waitForPaint`. Use `HtmlCommand.WaitForPaint` and `HtmlCommand.waitForPaint` from `effect/ui/html` instead. Keep using `ReactDomCommand` for element actions that need React refs and commits.

### Examples

- Add Shift+1–9 shortcuts to toggle likes on visible posts in the SSR example, demonstrating shared browser keyboard utilities with React rendering. Shortcuts follow the filtered list and are inactive while typing in a field.
