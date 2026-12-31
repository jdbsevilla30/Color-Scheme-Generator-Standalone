import { expect, test } from "@playwright/test"
import { HARMONIES } from "../src/lib/palette.js"
import { shareUrl } from "../src/lib/snapshots.js"
import { palette } from "./fixtures.js"

const colorEndpoint = "https://www.thecolorapi.com/**"
const generate = (page) => page.getByRole("button", { name: "Generate palette" })
const swatch = (page, slot) => page.getByRole("button", { name: new RegExp("^Copy color " + slot + ":") })
const colors = (mode, first = "#25213A") => ({
  mode, colors: [first, ...palette.colors.slice(1)].map((value) => ({ hex: { value } })),
})

test("generation supports every harmony and superseded, malformed and timed-out requests leave a usable workspace", async ({ page }) => {
  let lookup
  const held = new Promise((resolve) => { lookup = resolve })
  let release
  const paused = new Promise((resolve) => { release = resolve })
  await page.route(colorEndpoint, async (route) => {
    const { searchParams } = new URL(route.request().url())
    const seed = searchParams.get("hex")
    const mode = searchParams.get("mode")
    if (seed === "111111" || seed === "555555") {
      lookup()
      await paused
      await route.fulfill({ json: colors(mode, "#111111") }).catch(() => {})
    } else if (seed === "333333") {
      await route.fulfill({ json: { colors: [] } })
    } else if (seed === "444444") {
      await route.abort()
    } else {
      await route.fulfill({ json: colors(mode, seed === "222222" ? "#222222" : undefined) })
    }
  })
  await page.goto(shareUrl(palette, "http://127.0.0.1:4174/"))
  for (const label of Object.values(HARMONIES)) {
    await page.getByRole("combobox", { name: "Harmony" }).press("Space")
    await page.getByRole("option", { name: label, exact: true }).click()
    await generate(page).press("Enter")
    await expect(page.getByText(label + " · 5 colors", { exact: true })).toBeVisible()
  }
  const seed = page.getByRole("textbox", { name: "Base color", exact: true })
  await seed.fill("#11")
  await seed.press("Enter")
  await expect(seed).toHaveAttribute("aria-invalid", "true")
  await seed.fill("#111")
  await seed.press("Enter")
  await held
  await seed.fill("#222")
  await seed.press("Enter")
  await expect(swatch(page, 1)).toHaveAccessibleName("Copy color 1: #222222")
  release()
  for (const [hex, status] of [["#333", /invalid palette/], ["#444", /unreachable/]]) {
    await seed.fill(hex)
    await seed.press("Enter")
    await expect(page.getByText(status)).toBeVisible()
    await expect(swatch(page, 1)).toHaveAccessibleName("Copy color 1: #222222")
  }
  await page.unroute(colorEndpoint)
  let finishRoute
  const keepOpen = new Promise((resolve) => { finishRoute = resolve })
  await page.route(colorEndpoint, async (route) => {
    await keepOpen
    await route.abort().catch(() => {})
  })
  try {
    await seed.fill("#555")
    await seed.press("Enter")
    await expect(page.getByText("Generation timed out. Try again.")).toBeVisible({ timeout: 12000 })
    await expect(swatch(page, 1)).toHaveAccessibleName("Copy color 1: #222222")
  } finally {
    finishRoute()
  }
})

test("image import updates the preview and history across reloads", async ({ page }) => {
  await page.goto(shareUrl(palette, "http://127.0.0.1:4174/"))
  await page.getByLabel("Template").selectOption("storefront")
  await page.getByRole("button", { name: /Lock color [1-4]$/ }).all().then(async (buttons) => {
    for (const button of buttons.reverse()) await button.click()
  })
  const sample = await page.evaluate(() => {
    const canvas = document.createElement("canvas")
    canvas.width = canvas.height = 24
    const context = canvas.getContext("2d")
    context.fillStyle = "#07A040"
    context.fillRect(0, 0, 20, 20)
    return canvas.toDataURL().split(",")[1]
  })
  await page.getByRole("button", { name: "Import image" }).click()
  const file = page.getByLabel("Image file")
  await file.setInputFiles({ name: "unreadable.png", mimeType: "image/png", buffer: Buffer.from("not a png") })
  await expect(page.getByRole("dialog").getByRole("status")).toContainText("This image could not be read.")
  await file.setInputFiles({ name: "transparent.png", mimeType: "image/png", buffer: Buffer.from(sample, "base64") })
  await expect(page.getByRole("button", { name: "Use #07A040 as base color" })).toBeVisible()
  await page.getByRole("button", { name: "Fill unlocked slots" }).click()
  await expect(swatch(page, 5)).toHaveAccessibleName("Copy color 5: #07A040")
  await expect(page.frameLocator("iframe").locator("body")).toHaveCSS("background-color", "rgb(7, 160, 64)")
  await page.reload()
  await expect(swatch(page, 5)).toHaveAccessibleName("Copy color 5: #07A040")
  await expect(page.getByLabel("Template")).toHaveValue("storefront")
  const history = page.getByRole("button", { name: "Recent palettes" })
  await history.click()
  await page.getByRole("button", { name: /Restore palette 2/ }).click()
  await expect(swatch(page, 5)).toHaveAccessibleName("Copy color 5: #FBF9FF")
  await history.click()
  await page.getByRole("listitem").filter({ hasText: "Image palette" }).getByRole("button", { name: /Restore palette/ }).click()
  await expect(swatch(page, 5)).toHaveAccessibleName("Copy color 5: #07A040")
})

test("mobile touch can edit, lock, and copy while the preview remains in the workspace", async ({ browser }) => {
  const context = await browser.newContext({ isMobile: true, hasTouch: true, viewport: { width: 375, height: 850 } })
  try {
    const page = await context.newPage()
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("Clipboard denied")) } })
    })
    await page.goto(shareUrl(palette, "http://127.0.0.1:4174/"))
    await page.getByRole("button", { name: "Edit color 1" }).tap()
    await page.getByLabel("Hex for color 1").fill("#123")
    await page.getByRole("button", { name: "Save color 1" }).tap()
    await page.getByRole("button", { name: "Lock color 1" }).tap()
    await expect(page.getByRole("button", { name: "Unlock color 1" })).toHaveAttribute("aria-pressed", "true")
    await swatch(page, 1).tap()
    await expect(page.getByLabel("Value to copy")).toHaveValue("#112233")
    await page.getByLabel("Viewport").selectOption("mobile")
    await expect(page.frameLocator("iframe").locator("body")).toHaveCSS("color", "rgb(17, 34, 51)")
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
  } finally {
    await context.close()
  }
})
