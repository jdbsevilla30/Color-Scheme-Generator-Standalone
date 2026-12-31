import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises"
import { once } from "node:events"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { expect, test } from "@playwright/test"
import { strFromU8, unzipSync } from "fflate"
import { VIEWPORTS } from "../src/design/contract.js"
import { designShareUrl, readSharedDesign } from "../src/design/sharing.js"
import { shareUrl } from "../src/lib/snapshots.js"
import { fixture, palette } from "./fixtures.js"
import { staticServer } from "./serve.js"

const origin = "http://127.0.0.1:4174"
const project = origin + "/studio/"
const headings = {
  saas: "Make room for better work.",
  portfolio: "I build tools for curious people.",
  dashboard: "Dispatch overview",
  storefront: "Paper goods for everyday use.",
  restaurant: "Seasonal plates, slow evenings.",
  event: "A one-day forum on open neighborhood data.",
}
const preview = (page) => page.frameLocator("iframe")
const swatch = (page, index) => page.getByRole("button", { name: new RegExp("^Copy color " + index + ":") })
const generate = (page) => page.getByRole("button", { name: "Generate palette" })
const result = (mode, colors = palette.colors) => ({ mode, colors: colors.map((value) => ({ hex: { value } })) })

async function metrics(body) {
  return body.evaluate(async (element) => {
    const doc = element.ownerDocument
    await doc.fonts.ready
    const win = doc.defaultView
    const computed = (selector, property) => {
      const node = selector ? doc.querySelector(selector) : element
      return node ? win.getComputedStyle(node)[property] : null
    }
    return {
      width: win.innerWidth, contentWidth: doc.querySelector("main").offsetWidth,
      overflow: doc.documentElement.scrollWidth > win.innerWidth,
      main: doc.querySelector("main").textContent,
      background: computed(null, "backgroundColor"), text: computed(null, "color"),
      accent: computed(".button", "backgroundColor"), buttonText: computed(".button", "color"),
      border: computed(".panel", "borderTopColor"), surface: computed(".panel", "backgroundColor"),
      heading: ["fontSize", "fontFamily", "fontWeight", "lineHeight", "letterSpacing"].map((property) => computed("h1", property)),
      body: ["fontSize", "fontFamily", "fontWeight", "lineHeight", "letterSpacing"].map((property) => computed(null, property)),
      fonts: [...doc.fonts].map(({ family, status }) => [family, status]),
      columns: computed(".grid", "gridTemplateColumns").split(" ").length,
    }
  })
}

for (const [template, heading] of Object.entries(headings)) {
  test(template + " preview matches extracted offline ZIP at all widths", async ({ page, browser }) => {
    await page.setViewportSize({ width: 375, height: 900 })
    const design = fixture({
      template,
      typography: { heading: { font: "dm", weight: 600, scale: "generous", lineHeight: 1.25, letterSpacing: -0.04 },
        body: { font: "serif", weight: 700, scale: "compact", lineHeight: 1.7, letterSpacing: 0.02 } },
    })
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("Clipboard denied")) } })
    })
    await page.goto(designShareUrl(design, project))
    await expect(preview(page).getByRole("heading", { name: heading, exact: true })).toBeVisible()
    await page.getByLabel("Viewport").selectOption("mobile")
    const menu = page.getByRole("button", { name: "Export design" })
    await menu.click()
    const downloadEvent = page.waitForEvent("download")
    await page.getByRole("menuitem", { name: "Download website ZIP" }).click()
    const download = await downloadEvent
    expect(download.suggestedFilename()).toBe(template + "-website.zip")
    const zip = unzipSync(await readFile(await download.path()))

    const names = {
      HTML: "index.html", CSS: "styles.css", "Design JSON": "design.json",
      "Tailwind v4 theme CSS": "tailwind-theme.css", "shadcn/ui theme CSS": "shadcn-theme.css",
    }
    for (const [label, name] of Object.entries(names)) {
      await menu.click()
      await page.getByRole("menuitem", { name: "Copy " + label, exact: true }).click()
      await expect(page.getByLabel("Value to copy")).toHaveValue(strFromU8(zip[name]))
    }
    expect(JSON.parse(strFromU8(zip["design.json"])).viewport).toBe("mobile")

    const directory = await mkdtemp(join(tmpdir(), "color-design-"))
    const server = staticServer(directory)
    const context = await browser.newContext()
    try {
      for (const [name, bytes] of Object.entries(zip)) {
        const path = join(directory, name)
        await mkdir(dirname(path), { recursive: true })
        await writeFile(path, bytes)
      }
      server.listen(0, "127.0.0.1")
      await once(server, "listening")
      const local = `http://127.0.0.1:${server.address().port}`
      await context.route("**/*", (route) => route.request().url().startsWith(local + "/") ? route.continue() : route.abort())
      const standalone = await context.newPage()
      for (const [mode, { width }] of Object.entries(VIEWPORTS)) {
        await page.getByLabel("Viewport").selectOption(mode)
        await expect(page.locator("iframe")).toHaveAttribute("width", String(width))
        await expect(preview(page).getByRole("heading", { name: heading })).toBeVisible()
        await standalone.setViewportSize({ width, height: 800 })
        await standalone.goto(local + "/")
        const live = await metrics(preview(page).locator("body"))
        const exported = await metrics(standalone.locator("body"))
        expect(live).toEqual(exported)
        expect(live.width).toBe(width)
        expect(live.overflow).toBe(false)
        expect(live.columns).toBe({ "1080p": 3, desktop: 3, tablet: 2, mobile: 1 }[mode])
        expect(live.background).toBe("rgb(251, 249, 255)")
        expect(live.heading[2]).toBe("600")
        expect(live.body[2]).toBe("700")
        expect(live.fonts).toEqual([["DM Sans", "loaded"]])
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
      }

      const navLink = preview(page).getByRole("navigation").getByRole("link").last()
      const anchor = await navLink.getAttribute("href")
      await navLink.click()
      await expect.poll(() => page.frames()[1].url()).toMatch(new RegExp(anchor.replace(/[.*+?^$${}()|[\]\\]/g, "\\$&") + "$"))
      const emailLabel = { saas: "Email address", event: "Your email" }[template]
      if (emailLabel) {
        await standalone.getByLabel(emailLabel).fill("test@example.org")
        await standalone.getByLabel(emailLabel).press("Enter")
        await expect(standalone).toHaveURL(local + "/")
      }
      if (template === "restaurant") {
        await standalone.getByLabel("Party size (sample)").selectOption("4 guests")
        await standalone.getByRole("button", { name: "Check a table (sample)" }).click()
        await expect(standalone).toHaveURL(local + "/")
      }
      if (template === "dashboard") {
        await standalone.getByLabel("Status (sample)").selectOption("Ready")
        await expect(standalone.getByLabel("Status (sample)")).toHaveValue("Ready")
      }
    } finally {
      await context.close()
      server.close()
      await rm(directory, { recursive: true, force: true })
    }
  })
}

test("copied preview and palette links restore with blocked storage and no API call", async ({ page, browser }) => {
  const normalized = fixture({ template: "dashboard", viewport: "tablet" })
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { get() { throw new Error("Storage denied") } })
  })
  await page.goto(designShareUrl(normalized, project + "?campaign=a#sample"))
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"])
  await page.getByRole("button", { name: "Share preview" }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Copy preview link" }).click()
  await expect(page.getByText("Preview link copied.")).toBeVisible()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  expect(readSharedDesign(link).design).toEqual(normalized)
  expect(link).toContain("campaign=a")
  expect(link.endsWith("#sample")).toBe(true)
  const context = await browser.newContext()
  try {
    const requests = []
    await context.addInitScript(() => {
      Object.defineProperty(window, "localStorage", { get() { throw new Error("Storage denied") } })
    })
    await context.route("https://www.thecolorapi.com/**", (route) => {
      requests.push(route.request().url())
      return route.abort()
    })
    const visitor = await context.newPage()
    for (const url of [link, link.replace("/studio/", "/")]) {
      await visitor.goto(url)
      await expect(preview(visitor).getByRole("heading", { name: headings.dashboard })).toBeVisible()
      await expect(visitor.getByLabel("Viewport")).toHaveValue("tablet")
    }
    await page.getByRole("button", { name: "Done", exact: true }).click()
    await page.getByRole("button", { name: "Copy palette link", exact: true }).click()
    const legacy = await page.evaluate(() => navigator.clipboard.readText())
    expect(new URL(legacy).searchParams.has("design")).toBe(false)
    await visitor.goto(legacy.replace("#", "&design=%ZZ#"))
    await expect(visitor.getByText("This preview link is invalid. The shared palette was restored.")).toBeVisible()
    await expect(preview(visitor).getByRole("heading", { name: headings.saas })).toBeVisible()
    expect(requests).toEqual([])
  } finally {
    await context.close()
  }
})

test("palette changes, locks, history, contrast and typography share the live design state", async ({ page }) => {
  let requests = 0
  await page.route("https://www.thecolorapi.com/**", (route) => {
    requests++
    const mode = new URL(route.request().url()).searchParams.get("mode")
    return route.fulfill({ json: result(mode, ["#0F172A", "#4C1D95", "#99F6E4", "#E2E8F0", "#FFFFFF"]) })
  })
  await page.goto(shareUrl(palette, project))
  await page.getByLabel("Template").selectOption("portfolio")
  await page.getByLabel("Viewport").selectOption("mobile")
  await page.locator("#heading-font").selectOption("serif")
  await page.locator("#heading-weight").selectOption("400")
  await page.locator("#heading-scale").selectOption("compact")
  await page.locator("#heading-lineHeight").press("ArrowRight")
  await page.locator("#heading-letterSpacing").press("ArrowRight")
  await page.locator("#body-font").selectOption("mono")
  await page.locator("#body-weight").selectOption("700")
  await page.locator("#body-scale").selectOption("generous")
  await page.locator("#body-lineHeight").press("ArrowLeft")
  await page.locator("#body-letterSpacing").press("ArrowRight")
  const style = await metrics(preview(page).locator("body"))
  expect(style.heading).toEqual(["29px", "Georgia, serif", "400", "34.8px", "-0.58px"])
  expect(style.body).toEqual(["18px", '"Courier New", monospace', "700", "26.1px", "0.18px"])
  expect(requests).toBe(0)
  await page.getByRole("button", { name: "Edit color 1" }).click()
  await page.getByLabel("Hex for color 1").fill("#000000")
  await page.getByLabel("Hex for color 1").press("Enter")
  await expect(swatch(page, 1)).toHaveAccessibleName("Copy color 1: #000000")
  await page.getByRole("button", { name: "Lock color 1" }).click()
  await generate(page).click()
  await expect(swatch(page, 5)).toHaveAccessibleName("Copy color 5: #E2E8F0")
  await expect(swatch(page, 1)).toHaveAccessibleName("Copy color 1: #000000")
  await page.locator("#role-background").selectOption("0")
  await expect(page.getByRole("group", { name: /Text contrast/ }).getByText("1.00:1")).toBeVisible()
  await expect(page.getByText("Normal text fails AA")).toBeVisible()
  expect((await metrics(preview(page).locator("body"))).background).toBe("rgb(0, 0, 0)")
  await page.getByRole("button", { name: "Recent palettes" }).click()
  await page.getByRole("button", { name: /Restore palette 3/ }).click()
  await expect(swatch(page, 1)).toHaveAccessibleName("Copy color 1: #25213A")
  await expect(page.getByLabel("Template")).toHaveValue("portfolio")
  await expect(page.locator("#body-font")).toHaveValue("mono")
})

test("invalid preview recovers through default generation and a failed request can be retried", async ({ page }) => {
  let errors = 0
  await page.route("https://www.thecolorapi.com/**", (route) => {
    if (errors++ === 0) return route.fulfill({ status: 502 })
    const mode = new URL(route.request().url()).searchParams.get("mode")
    return route.fulfill({ json: result(mode) })
  })
  await page.goto(project + "?design=%ZZ")
  await expect(page.getByText("This share link is invalid. Using the default seed and harmony.")).toBeVisible()
  await expect(page.getByText(/The Color API returned an error/)).toBeVisible()
  await generate(page).press("Enter")
  await expect(preview(page).getByRole("heading", { name: headings.saas })).toBeVisible()
  await expect(page.getByText("Palette generated.")).toBeVisible()
})

test("production workspace fits the supported widths in both themes", async ({ page }, testInfo) => {
  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme })
    for (const width of [320, 375, 768, 1440]) {
      await page.setViewportSize({ width, height: 920 })
      await page.goto(designShareUrl(fixture({ viewport: width < 768 ? "mobile" : "desktop" }), project))
      await expect(page.locator("html")).toHaveAttribute("data-theme", colorScheme)
      await expect(page.locator("#website-viewport")).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      if (process.env.DESIGN_SCREENSHOTS && [375, 1440].includes(width)) {
        await page.locator("iframe").scrollIntoViewIfNeeded()
        await preview(page).getByRole("heading", { name: headings.saas }).waitFor()
        await metrics(preview(page).locator("body"))
        await page.screenshot({ path: testInfo.outputPath(`design-${width}-${colorScheme}.png`), fullPage: true })
      }
    }
  }
})

test("live preview opens a separate window and follows palette and viewport changes", async ({ page }) => {
  await page.goto(designShareUrl(fixture({ viewport: "mobile" }), project))
  const openPreview = page.getByRole("button", { name: "Open live preview" })
  const popupEvent = page.waitForEvent("popup")
  await openPreview.click()
  const popup = await popupEvent
  await expect(popup).toHaveTitle("SaaS landing page · Live preview")
  await expect(preview(popup).getByRole("heading", { name: headings.saas })).toBeVisible()
  await expect(popup.locator("iframe")).toHaveAttribute("width", "375")
  await page.getByLabel("Template").selectOption("portfolio")
  await page.getByLabel("Viewport").selectOption("tablet")
  await page.locator("#role-background").selectOption("2")
  await expect(popup).toHaveTitle("Developer portfolio · Live preview")
  await expect(popup.locator("iframe")).toHaveAttribute("width", "768")
  await expect(preview(popup).getByRole("heading", { name: headings.portfolio })).toBeVisible()
  await expect(preview(popup).locator("body")).toHaveCSS("background-color", "rgb(166, 146, 220)")
  await openPreview.click()
  expect(page.context().pages()).toHaveLength(2)
  await popup.close()
  const reopen = page.waitForEvent("popup")
  await openPreview.click()
  await expect(await reopen).toHaveTitle("Developer portfolio · Live preview")
})

test("live preview button explains how to recover when a popup is blocked", async ({ page }) => {
  await page.addInitScript(() => { window.open = () => null })
  await page.goto(designShareUrl(fixture(), project))
  await page.getByRole("button", { name: "Open live preview" }).click()
  await expect(page.getByText("Allow pop-ups for this site, then choose Open live preview again.")).toBeVisible()
  const message = await page.locator(".design-toolbar .field-error").boundingBox()
  const actions = await page.locator(".design-toolbar .palette-actions").boundingBox()
  expect(message.y).toBeGreaterThanOrEqual(actions.y + actions.height)
})
