import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { strFromU8, unzipSync } from "fflate"
import { normalizeDesign, parseDesignJson } from "../src/design/contract.js"
import { renderWebsite } from "../src/design/render.js"
import { designShareUrl, ENCODED_DESIGN_LIMIT, readSharedDesign } from "../src/design/sharing.js"
import { addStop, defaultGradient, MAX_STOPS } from "../src/lib/gradients.js"
import { sessionData } from "../src/lib/sessions.js"
import { simulateVision } from "../src/lib/vision.js"

const url = process.env.PREVIEW_TEST_URL ?? "http://127.0.0.1:4174/"
const palette = {
  seed: "#123456", harmony: "analogic", colors: ["#123456", "#DDEEFF", "#456ABC", "#FFF5EE"],
  locks: [false, true, false, true], roles: { text: 0, background: 1, accent: 2, surface: 3 },
}
const select = page => page.getByRole("combobox", { name: "Apply gradient to" })
const frame = page => page.locator("#website-viewport iframe").contentFrame()
const button = (page, name) => page.getByRole("button", { name, exact: true })
const image = locator => locator.evaluate(el => getComputedStyle(el).backgroundImage)

test("invalid placements and unsafe stops never reach website CSS", () => {
  const design = { version: 1, palette }
  const gradient = defaultGradient(palette.colors)
  expect(normalizeDesign(design)).not.toHaveProperty("gradient")
  for (const target of ["constructor", "body", ".hero", "none", ["hero"], "hero{}"]) {
    const invalid = { ...gradient, target }
    expect(() => normalizeDesign({ ...design, gradient: invalid })).toThrow(/gradient/)
    expect(sessionData(design, {}, {}, { gradient: invalid }).tools.gradient).toEqual(gradient)
  }
  gradient.target = "hero"
  gradient.stops[0].source = "url(bad)"
  expect(() => normalizeDesign({ ...design, gradient })).toThrow(/gradient/)
  expect(sessionData(design, {}, {}, { gradient }).tools.gradient).toBeNull()
})

test("a 100-color themed design and eight custom stops fit the existing preview link", () => {
  const colors = Array.from({ length: 100 }, (_, i) => "#" + (0xABCDEF + i).toString(16).toUpperCase())
  let gradient = defaultGradient(colors)
  while (gradient.stops.length < MAX_STOPS) gradient = addStop(gradient, colors)
  gradient = {
    ...gradient, type: "radial", target: "buttons", center: { x: 100, y: 100 },
    stops: gradient.stops.map((_, i) => ({ source: colors[i], x: 100, y: 100, position: 100, spread: 150 })),
  }
  const theme = { background: colors[0], text: colors[1], surface: colors[2], accent: colors[3] }
  const design = normalizeDesign({
    version: 1, template: "storefront", themes: { light: theme, dark: theme }, gradient,
    palette: { ...palette, colors, locks: colors.map(() => false), roles: { text: 99, background: 98, surface: 97, accent: 96 } },
  })
  const link = designShareUrl(design, url + "?view=test#color-tools")
  expect(new URL(link).search.split("design=")[1].length).toBeLessThanOrEqual(ENCODED_DESIGN_LIMIT)
  expect(readSharedDesign(link).design).toEqual(design)
  expect(parseDesignJson(JSON.stringify(design, null, 2))).toEqual(design)
})

test("an optional tint follows the text color of each theme without modifying the gradient", () => {
  const gradient = { ...defaultGradient(palette.colors.slice(0, 2)), target: "hero" }
  const input = { version: 1, palette, gradient, themes: { dark: { text: "#FFFFFF" } } }
  gradient.stops[0].source = "#E4F0FF"
  const { css } = renderWebsite(input, "")
  const [light, dark] = css.split("html:has(#preview-dark-mode:checked)")
  expect(light).toContain("--site-gradient-tint: transparent")
  expect(light).toContain("linear-gradient(120deg, #E4F0FF 0%, #DDEEFF 100%)")
  expect(dark).toContain("--site-gradient-tint: #000000")
  expect(renderWebsite({ version: 1, palette }, "").css).not.toContain("gradient")
})

test("one placement changes at a time and clearing it preserves the gradient and iframe", async ({ page }) => {
  await page.goto(url)
  await page.getByRole("tab", { name: "Gradients" }).click()
  await expect(select(page)).toHaveValue("none")
  const site = frame(page)
  const email = site.locator("#signup-email")
  await email.fill("draft@example.org")
  await page.getByRole("spinbutton", { name: "Angle value" }).fill("42")
  const expected = await image(page.locator(".gradient-preview"))
  const placements = { hero: ".hero", page: "body", cards: "article.panel", buttons: ".button" }
  for (const target of [...Object.keys(placements), "none"]) {
    await select(page).selectOption(target)
    for (const [key, selector] of Object.entries(placements)) {
      await expect(site.locator(selector).first()).toBeAttached()
      for (const node of await site.locator(selector).all()) {
        await expect(node).toHaveCSS("background-image", target === key ? expected : "none")
      }
    }
    await expect(site.locator("form.panel")).toHaveCSS("background-image", "none")
    await expect(email).toHaveValue("draft@example.org")
  }
  await expect(page.locator(".gradient-preview")).toHaveCSS("background-image", expected)
  await select(page).selectOption("hero")
  await page.getByRole("link", { name: "View website preview" }).click()
  await expect(page.locator("#preview-title")).toBeInViewport()
  await button(page, "Reset gradient").click()
  await expect(select(page)).toHaveValue("none")
  await expect(site.locator(".hero")).toHaveCSS("background-image", "none")
  await expect(email).toHaveValue("draft@example.org")
})

test("buttons never style artwork or filters, and survive a template without actions", async ({ page }) => {
  await page.goto(url)
  await page.getByRole("tab", { name: "Gradients" }).click()
  await select(page).selectOption("buttons")
  await page.locator("#design-template").selectOption("dashboard")
  await expect(frame(page).locator("#dispatch-status")).toHaveCSS("background-image", "none")
  await expect(select(page).locator('option[value="buttons"]')).toBeDisabled()
  await expect(page.getByText(/dashboard has no buttons/)).toBeVisible()
  await page.locator("#design-template").selectOption("storefront")
  const site = frame(page)
  await expect(site.locator(".paper-notebook")).toHaveCSS("background-image", "none")
  await expect(site.locator(".button")).toHaveCount(4)
  for (const node of await site.locator(".button").all()) await expect(node).toHaveCSS("background-image", /linear-gradient/)
})

test("a placed mesh survives visits, fullscreen and sharing, with simulations excluded from exports", async ({ page }) => {
  await page.goto(url)
  await page.locator("#design-viewport").selectOption("1080p")
  await page.getByRole("tab", { name: "Gradients" }).click()
  await page.getByRole("radio", { name: "Mesh" }).click()
  await page.locator("#stop-hex").fill("#DD275C")
  await page.locator("#stop-hex").press("Enter")
  await select(page).selectOption("cards")
  const card = frame(page).locator("article.panel").first()
  const original = await image(page.locator(".gradient-preview"))
  await expect(card).toHaveCSS("background-image", original)
  await page.reload()
  await expect(select(page)).toHaveValue("cards")
  await expect(card).toHaveCSS("background-image", original)
  await page.getByRole("tab", { name: "Accessibility" }).click()
  await page.getByRole("radio", { name: "Grayscale" }).click()
  const tint = simulateVision("#DD275C", "grayscale")
  const gray = Number.parseInt(tint.slice(1, 3), 16)
  await expect.poll(() => image(card)).toContain(`rgb(${gray}, ${gray}, ${gray})`)
  await expect(page.locator("#website-viewport iframe")).toHaveAttribute("height", "1080")
  await button(page, "Fullscreen").click()
  const full = page.getByRole("dialog").locator("iframe").contentFrame().locator("article.panel").first()
  await expect(full).toHaveCSS("background-image", await image(card))
  await button(page, "Close fullscreen preview").click()

  await button(page, "Export design").click()
  const pending = page.waitForEvent("download")
  await page.getByRole("menuitem", { name: "Download website ZIP" }).click()
  const files = unzipSync(await readFile(await (await pending).path()))
  const css = strFromU8(files["styles.css"])
  const design = parseDesignJson(strFromU8(files["design.json"]))
  expect(design.gradient).toMatchObject({ target: "cards", type: "mesh" })
  expect(design.gradient.stops[0].source).toBe("#DD275C")
  expect(css).toContain("article.panel { background: radial-gradient(")
  expect(css).toContain("#DD275C 0%")
  expect(css).not.toContain("var(--site-gradient)")
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async text => { window.copied = text } } })
  })
  await button(page, "Copy preview link").click()
  const link = await page.evaluate(() => window.copied)
  expect(readSharedDesign(link).design).toEqual(design)
  await page.goto(link)
  await expect(select(page)).toHaveValue("cards")
  await expect(card).toHaveCSS("background-image", original)
  await expect(page.locator(".simulation-notice")).toHaveCount(0)
})

test("radial gradients retain swatch links, including when a linked color is removed", async ({ page }) => {
  await page.goto(url)
  await page.getByRole("tab", { name: "Gradients" }).click()
  await page.getByRole("radio", { name: "Radial" }).click()
  await select(page).selectOption("page")
  const site = frame(page).locator("body")
  await expect(site).toHaveCSS("background-image", /radial-gradient/)
  await button(page, "Edit color 1").click()
  const edit = page.getByLabel("Hex for color 1")
  await edit.fill("#C0FFEE")
  await edit.press("Enter")
  await expect(site).toHaveCSS("background-image", /rgb\(192, 255, 238\)/)
  const applied = await image(site)
  await button(page, "Delete color 1").click()
  await expect(page.locator("#stop-source")).toHaveValue("custom")
  await page.reload()
  await expect(select(page)).toHaveValue("page")
  await expect(site).toHaveCSS("background-image", applied)
})
