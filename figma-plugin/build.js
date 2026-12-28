import { copyFile } from "node:fs/promises"
import { build } from "esbuild"
import { fileURLToPath } from "node:url"

const local = (name) => fileURLToPath(new URL(name, import.meta.url))
await build({
  entryPoints: [local("./main.js")],
  outfile: local("./dist/main.js"),
  bundle: true,
  format: "iife",
  target: "es2017",
})
await Promise.all(["manifest.json", "ui.html"].map((file) =>
  copyFile(local("./" + file), local("./dist/" + file)),
))
