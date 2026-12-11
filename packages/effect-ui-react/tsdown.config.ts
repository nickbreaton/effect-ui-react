import { defineConfig } from "tsdown"

export default defineConfig({
  entry: ["src/**/*.ts", "!src/**/*.test.ts", "!src/**/*.typecheck.ts"],
  root: "src",
  format: "esm",
  platform: "neutral",
  target: "es2022",
  unbundle: true,
  sourcemap: true,
  dts: { sourcemap: true },
  deps: { neverBundle: true },
})
