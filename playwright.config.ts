import { defineConfig, devices } from "@playwright/test"

// One project per web example. Each starts its own Vite dev server on a fixed
// port (with `--bypass-lock`, so it can run next to a dev server you already
// have open) and runs that example's `e2e/*.e2e.ts` file.
const examples = [
  { name: "comparison", port: 4101 },
  { name: "react-router", port: 4102 },
  { name: "cloudscape", port: 4103 },
  { name: "ssr", port: 4104 },
  { name: "embedded", port: 4105 }
] as const

export default defineConfig({
  testMatch: "**/*.e2e.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  expect: { timeout: 5_000 },
  use: {
    ...devices["Desktop Chrome"],
    trace: "retain-on-failure"
  },
  projects: examples.map(({ name, port }) => ({
    name,
    testDir: `packages/example-${name}/e2e`,
    use: { baseURL: `http://localhost:${port}` }
  })),
  webServer: examples.map(({ name, port }) => ({
    command: `pnpm --filter example-${name} exec vite --port ${port} --strictPort --bypass-lock`,
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    timeout: 60_000
  }))
})
