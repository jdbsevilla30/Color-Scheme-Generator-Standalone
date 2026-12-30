import { fileURLToPath, URL } from "node:url"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { figmaDownload } from "./figma-plugin/bundle.js"

export default defineConfig({
  base: "./",
  build: { license: { fileName: "third-party-licenses.md" } },
  plugins: [react(), tailwindcss(), figmaDownload()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
})
