import { defineConfig } from "@playwright/test"

export default defineConfig({
  testDir: "./tests",
  testMatch: ["**/live.spec.js", "**/chat.spec.js"],
  timeout: 45000,
  workers: 1,
  use: { baseURL: "http://127.0.0.1:8788" },
  globalSetup: "./tests/live-server.js",
})
