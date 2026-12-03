/// <reference types="node" />
import { existsSync, realpathSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test } from "vitest"

// Regression: `effect-ui-react/nitro-ui` wraps NitroUI components (`List`, `View`)
// that read React context (`useRootContext`) provided by the app's NitroUI root.
// When pnpm installed two peer-variants of `nitro-ui-renderer` (one per distinct
// `@types/react` version), the bundle contained two module instances, two
// `RootContext` objects, and the app crashed with
// "NitroUI Renderer Error: List must be used inside a NitroUI root."
//
// Every package that participates in the NitroUI tree must resolve
// `nitro-ui-renderer` (and `react`) to the same physical directory.

const here = dirname(fileURLToPath(import.meta.url))
const libraryDir = resolve(here, "../..")
const exampleDir = resolve(libraryDir, "../example-nitro-ui")

/** Node/Metro-style lookup: walk up from `fromDir` through `node_modules`. */
function resolvePackageDir(fromDir: string, name: string): string {
  let dir = fromDir
  for (;;) {
    const candidate = join(dir, "node_modules", name)
    if (existsSync(candidate)) return realpathSync(candidate)
    const parent = dirname(dir)
    if (parent === dir) throw new Error(`Cannot resolve ${name} from ${fromDir}`)
    dir = parent
  }
}

const consumers = () => [
  { name: "effect-ui-react", dir: libraryDir },
  { name: "example-nitro-ui", dir: exampleDir },
  { name: "nitro-ui-navigation", dir: resolvePackageDir(exampleDir, "nitro-ui-navigation") },
  { name: "nitro-ui-glass", dir: resolvePackageDir(exampleDir, "nitro-ui-glass") }
]

test.each(["nitro-ui-renderer", "react"])(
  "%s resolves to a single module instance across the NitroUI tree",
  (pkg) => {
    const resolved = consumers().map(({ dir, name }) => ({
      consumer: name,
      path: resolvePackageDir(dir, pkg)
    }))
    const unique = new Set(resolved.map((entry) => entry.path))
    expect(unique.size, JSON.stringify(resolved, null, 2)).toBe(1)
  }
)

test("nitro-ui-navigation resolves to a single module instance across library and app", () => {
  const resolved = [
    { consumer: "effect-ui-react", path: resolvePackageDir(libraryDir, "nitro-ui-navigation") },
    { consumer: "example-nitro-ui", path: resolvePackageDir(exampleDir, "nitro-ui-navigation") }
  ]
  const unique = new Set(resolved.map((entry) => entry.path))
  expect(unique.size, JSON.stringify(resolved, null, 2)).toBe(1)
})
