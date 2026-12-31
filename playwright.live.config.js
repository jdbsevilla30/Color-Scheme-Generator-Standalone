import { defineConfig } from "@playwright/test"

export default defineConfig({
  testDir: "./tests",
  testMatch: ["**/live.spec.js", "**/chat.spec.js"],
  timeout: 45000,
  workers: 1,
  use: { baseURL: "http://127.0.0.1:8788" },
  webServer: {
    command: "npm run build:live && wrangler dev --ip 127.0.0.1 --port 8788 --persist-to .wrangler/test-state --var LIVE_ORIGINS:http://127.0.0.1:4174",
    url: "http://127.0.0.1:8788/",
    timeout: 45000,
  },
})
