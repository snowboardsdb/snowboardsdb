import path from "node:path"
import { fileURLToPath } from "node:url"

import react from "@vitejs/plugin-react"
import type { Plugin, ViteDevServer } from "vite"
import { defineConfig } from "vitest/config"

import { splitCatalog } from "./scripts/split-catalog.ts"

const root = path.dirname(fileURLToPath(import.meta.url))
const splitLock = globalThis as typeof globalThis & { __splitCatalog?: Promise<void> }

function splitCatalogPlugin() {
  const sourceDir = path.join(root, "public/snowboards")
  const outDir = path.join(sourceDir, "catalog")
  const run = () => {
    const current = (splitLock.__splitCatalog ?? Promise.resolve())
      .catch(() => undefined)
      .then(() => splitCatalog(sourceDir, outDir))
      .then(() => undefined)
    splitLock.__splitCatalog = current
    current.catch(error => {
      console.error("[split-catalog]", error)
    })
    return current
  }
  const refresh = (file: string) => {
    const normalized = file.split(path.sep).join("/")
    if (!normalized.includes("/public/snowboards/") || normalized.includes("/public/snowboards/catalog/")) return
    if (!normalized.endsWith(".json")) return
    void run()
  }
  return {
    name: "split-catalog",
    buildStart() {
      if (process.env.VITEST) return
      const pending = run()
      if (this.meta.watchMode) return pending.catch(() => undefined)
      return pending
    },
    configureServer(server: ViteDevServer) {
      server.watcher.on("add", refresh)
      server.watcher.on("change", refresh)
      server.watcher.on("unlink", refresh)
    },
  } satisfies Plugin
}

export default defineConfig({
  plugins: [splitCatalogPlugin(), react()],
  server: {
    watch: {
      ignored: ["**/public/snowboards/catalog/**"],
    },
  },
  build: {
    outDir: "build",
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/setupTests.ts"],
  },
})
