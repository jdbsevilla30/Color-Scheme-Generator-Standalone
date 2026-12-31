import { defineConfig } from "@playwright/test"

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.js",
  testIgnore: ["**/live.spec.js", "**/chat.spec.js"],
  timeout: 45000,
  workers: 2,
  use: { baseURL: "http://127.0.0.1:4174" },
  webServer: {
    command: "npm run build && node tests/serve.js",
    port: 4174,
    timeout: 30000,
  },
})
