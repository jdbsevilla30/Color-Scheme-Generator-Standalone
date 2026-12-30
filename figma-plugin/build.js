import { mkdir, writeFile } from "node:fs/promises"
import { pluginFiles } from "./bundle.js"

const out = new URL("./dist/", import.meta.url)
await mkdir(out, { recursive: true })
for (const [name, text] of Object.entries(await pluginFiles())) {
  await writeFile(new URL(name, out), text)
  console.log(`Built figma-plugin/dist/${name}`)
}
