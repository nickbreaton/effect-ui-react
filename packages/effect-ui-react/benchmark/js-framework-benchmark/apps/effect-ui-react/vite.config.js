import { defineConfig } from "vite"

export default defineConfig({
  // Library mode leaves `process.env.NODE_ENV` alone; React needs it to pick its production build.
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    target: "esnext",
    modulePreload: { polyfill: false },
    lib: {
      name: "main",
      formats: ["iife"],
      entry: "src/main.ts",
      fileName: () => "main.js"
    }
  }
})
