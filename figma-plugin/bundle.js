import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { build } from "esbuild"
import { strToU8, zipSync } from "fflate"

const local = name => new URL(name, import.meta.url)

async function script(name) {
  const result = await build({
    // Keep source paths identical when npm runs the build from figma-plugin/.
    absWorkingDir: fileURLToPath(local("../")),
    entryPoints: [fileURLToPath(local(name))],
    bundle: true, format: "iife", target: "es2017", write: false,
  })
  return result.outputFiles[0].text
}

// Both the local plugin and the static site's download use these exact files.
export async function pluginFiles() {
  const [manifest, html, main, ui] = await Promise.all([
    readFile(local("manifest.json"), "utf8"), readFile(local("ui.html"), "utf8"),
    script("main.js"), script("ui.js"),
  ])
  return {
    "manifest.json": manifest,
    "main.js": main,
    "ui.html": html.replace("<!-- script -->", () => `<script>${ui}</script>`),
  }
}

async function pluginArchive() {
  const files = await pluginFiles()
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, value]) => [name, strToU8(value)])))
}

export function figmaDownload() {
  const fileName = "figma-plugin.zip"
  return {
    name: "figma-plugin-download",
    async generateBundle() {
      this.emitFile({ type: "asset", fileName, source: await pluginArchive() })
    },
    configureServer(server) {
      server.middlewares.use("/" + fileName, async (_req, res, next) => {
        try {
          res.setHeader("Content-Type", "application/zip")
          res.end(await pluginArchive())
        } catch (error) {
          next(error)
        }
      })
    },
  }
}
