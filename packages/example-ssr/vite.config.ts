import { readFile } from "node:fs/promises"
import type { Plugin } from "vite"
import { defineConfig } from "vitest/config"

// Renders `/` on the server through Vite's SSR module loader, then hands the
// page to the browser, where `entry-client.ts` hydrates it.
const ssr = (): Plugin => ({
  name: "example-ssr",
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      if (req.url !== "/") return next()
      try {
        const template = await server.transformIndexHtml(req.url, await readFile("index.html", "utf-8"))
        const { render } = (await server.ssrLoadModule("/src/entry-server.ts")) as typeof import("./src/entry-server")
        const { html, props } = await render()
        const page = template
          .replace("<!--ssr-html-->", html)
          .replace(
            "<!--ssr-props-->",
            `<script id="ssr-props" type="application/json">${JSON.stringify(props).replace(/</g, "\\u003c")}</script>`
          )
        res.setHeader("Content-Type", "text/html")
        res.end(page)
      } catch (error) {
        server.ssrFixStacktrace(error as Error)
        next(error)
      }
    })
  }
})

export default defineConfig({
  plugins: [ssr()],
  test: { environment: "happy-dom" }
})
