import { test } from "@playwright/test"
import { build } from "vite"
import { unstable_dev } from "wrangler"

export default async function buildLive() {
  await build({ mode: "live", logLevel: "warn" })
}

// All browsers use the same loopback address. Give each spec file a fresh
// local Worker so its requests count against its own normal rate limits.
export function useLiveServer() {
  let worker
  test.beforeAll(async () => {
    worker = await unstable_dev("worker/index.js", {
      config: "wrangler.jsonc", local: true, persist: false, ip: "127.0.0.1", port: 8788, logLevel: "error",
      vars: { LIVE_ORIGINS: "http://127.0.0.1:4174" },
      experimental: { disableExperimentalWarning: true, disableDevRegistry: true, watch: false },
    })
  })
  test.afterAll(async () => { await worker?.stop() })
}
