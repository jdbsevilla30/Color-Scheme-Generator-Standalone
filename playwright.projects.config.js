import { defineConfig } from "@playwright/test"

const port = Number(process.env.PROJECT_TEST_PORT ?? 8796)
const baseURL = "http://127.0.0.1:" + port
export default defineConfig({
  testDir: "./tests",
  testMatch: ["**/projects.checks.js", "**/projects.spec.js", "**/projects-model.spec.js"],
  timeout: 45000,
  workers: 1,
  use: { baseURL },
  webServer: {
    command: "npm run build:live && wrangler dev --local --ip 127.0.0.1 --port " + port + " --persist-to .wrangler/project-tests",
    url: baseURL,
    timeout: 60000,
  },
})
