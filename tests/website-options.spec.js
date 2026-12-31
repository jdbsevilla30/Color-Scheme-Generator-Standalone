import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { strFromU8, unzipSync } from "fflate"
import { normalizeDesign, parseDesignJson, TEMPLATES } from "../src/design/contract.js"
import { resolveAppearance } from "../src/design/customization.js"
import { elementOverrides, overlayEnabled, outlineButton } from "../src/design/element-colors.js"
import { exportFiles } from "../src/design/exports.js"
import { designShareUrl, readSharedDesign } from "../src/design/sharing.js"
import { assignColors } from "../src/lib/assignment.js"
import { defaultGradient, placedGradient, setPlacement } from "../src/lib/gradients.js"
import { sessionData } from "../src/lib/sessions.js"

const url = process.env.PREVIEW_TEST_URL ?? "http://127.0.0.1:4174/"
const palette = {
  seed: "#24674E", harmony: "analogic", colors: ["#17362C", "#24674E", "#BFC99F", "#EAEFE1", "#FAF8F0"],
  locks: [false, true, false, false, false], roles: { background: 4, text: 0, surface: 3, accent: 1 },
}
const legacy = {
  version: 1, palette, template: "cafe",
  appearance: { radius: 0, buttonStyle: "raised" },
  media: { overlayOpacity: 42 }, elementColors: { imageOverlay: 0 },
  gradient: { ...defaultGradient(palette.colors), target: "buttons" },
}
const panel = page => page.locator("#website-customizer")
const frame = page => page.locator("#website-viewport iframe").contentFrame()
const button = (root, name) => root.getByRole("button", { name, exact: true })
const tab = (page, name) => panel(page).getByRole("tab", { name, exact: true }).click()
const option = (page, name) => panel(page).getByRole("checkbox", { name, exact: true })
const placement = page => panel(page).getByLabel("Gradient placement")
const overlay = root => root.locator(".hero-art").evaluate(el => {
  const style = getComputedStyle(el, "::after")
  return style.content === "none" ? null : [style.backgroundColor, style.opacity]
})
const background = locator => locator.evaluate(el => getComputedStyle(el).backgroundImage)

async function start(page, design) {
  const editor = url + "#website-customizer"
  await page.goto(design ? designShareUrl(design, editor) : editor)
  await tab(page, "Style")
  await expect(frame(page).locator("h1")).toBeVisible()
}

async function copy(page, label) {
  await page.evaluate(() => {
    window.lastCopy = null
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
      writeText: async text => { window.lastCopy = text },
    } })
  })
  await button(page, label).click()
  return page.evaluate(() => window.lastCopy)
}

async function offlineSite(page, browser) {
  await button(page, "Export design").click()
  const pending = page.waitForEvent("download")
  await page.getByRole("menuitem", { name: "Download website ZIP" }).click()
  const files = unzipSync(await readFile(await (await pending).path()))
  const css = strFromU8(files["styles.css"])
  const html = strFromU8(files["index.html"])
  const site = await browser.newPage({ offline: true })
  await site.setContent(html.replace('<link rel="stylesheet" href="styles.css">', "<style>" + css + "</style>"))
  return { site, design: parseDesignJson(strFromU8(files["design.json"])), html, css }
}

test("website options validate booleans and keep earlier design data and defaults intact", () => {
  const original = structuredClone(legacy)
  const design = normalizeDesign(legacy)
  expect(design.appearance).toEqual(legacy.appearance)
  expect(design.media).toEqual(legacy.media)
  expect(design.gradient).toEqual(legacy.gradient)
  expect(overlayEnabled(design)).toBe(true)
  expect(placedGradient(design.gradient)).toEqual(legacy.gradient)
  expect(resolveAppearance(design.appearance)).toMatchObject({
    roundedCorners: false, shadows: true, cardBorders: true, showThemeSwitch: true,
  })
  expect(legacy).toEqual(original)
  expect(exportFiles(legacy, "")["index.html"]).toContain("preview-dark-mode")
  for (const invalid of [0, 1, "true", "false", null, [], {}]) {
    for (const key of ["shadows", "cardBorders", "roundedCorners", "showThemeSwitch"]) {
      expect(() => normalizeDesign({ ...legacy, appearance: { [key]: invalid } })).toThrow(/option/)
    }
    expect(() => normalizeDesign({ ...legacy, media: { overlayEnabled: invalid } })).toThrow(/option/)
    expect(() => normalizeDesign({ ...legacy, gradient: { ...legacy.gradient, enabled: invalid } })).toThrow(/gradient/)
  }
})

test("disabled gradients and overlays remain editable without leaking into the exported styles", () => {
  const gradient = setPlacement(legacy.gradient, false)
  const design = normalizeDesign({
    ...legacy, gradient, palette: assignColors(palette),
    appearance: { buttonStyle: "outline", roundedCorners: false, radius: 28, cardBorders: false, shadows: false, showThemeSwitch: false },
    media: { ...legacy.media, overlayEnabled: false },
  })
  expect(placedGradient(gradient)).toBeUndefined()
  expect(setPlacement(gradient, true)).toEqual({ ...legacy.gradient, enabled: true })
  expect(sessionData(design, {}, {}, { gradient }).tools.gradient).toEqual(gradient)
  expect(outlineButton(design)).toBe(true)
  expect(overlayEnabled(design)).toBe(false)
  expect(elementOverrides(design).imageOverlay).toBeUndefined()
  expect(readSharedDesign(designShareUrl(design, url)).design).toEqual(design)
  const files = exportFiles(design, "")
  expect(parseDesignJson(files["design.json"])).toEqual(design)
  expect(files["index.html"]).not.toContain("preview-dark-mode")
  expect(files["styles.css"]).not.toMatch(/gradient|hero-art::after|preview-dark-mode/)
  expect(files["styles.css"]).toContain("--radius: 0px")
  expect(files["styles.css"]).toContain("--card-border-width: 0px")
  for (const file of ["shadcn-theme.css", "tailwind-theme.css"]) {
    expect(files[file]).not.toContain("element-image-overlay")
  }
})

test("a fresh design and Generate both start with solid fills and only the three default options", async ({ page }) => {
  await page.route("https://www.thecolorapi.com/scheme?**", route => route.fulfill({
    json: { mode: "analogic", colors: ["#225C46", "#23605C", "#245665", "#244569", "#25326E"].map(value => ({ hex: { value } })) },
  }))
  await start(page)
  const defaults = async () => {
    for (const label of ["Enable gradient", "Enable shadows"]) await expect(option(page, label)).not.toBeChecked()
    for (const label of ["Rounded corners", "Card borders", "Show dark mode switch"]) await expect(option(page, label)).toBeChecked()
    await expect(placement(page)).toHaveCount(0)
    await expect(panel(page).getByRole("slider", { name: "Border radius" })).toHaveValue("10")
    const site = frame(page)
    for (const selector of ["body", ".hero", ".hero .button", "article.panel"]) {
      await expect(site.locator(selector).first()).toHaveCSS("background-image", "none")
    }
    await expect(site.locator("article.panel").first()).toHaveCSS("filter", "none")
    await expect(site.locator(".hero .button")).toHaveCSS("filter", "none")
    await expect(site.locator(".preview-theme")).toBeVisible()
    await tab(page, "Media")
    await expect(option(page, "Image overlay")).not.toBeChecked()
    await expect(button(panel(page), "Image overlay color")).toHaveCount(0)
    await expect(panel(page).getByLabel("Overlay opacity")).toHaveCount(0)
    await tab(page, "Style")
  }
  await defaults()
  await button(page, "Generate palette").click()
  await expect(page.getByText("Palette generated.")).toBeVisible()
  await defaults()
  await expect(page.getByLabel("Color assignment", { exact: true })).toHaveValue("auto")
  await expect(page.locator(".check-summary")).toContainText("Page text 10.85:1")
})

test("the Style checkbox, gradient editor and solid color action share one reversible placement", async ({ page }) => {
  await start(page)
  const site = frame(page)
  const email = site.locator("#signup-email")
  await email.fill("draft@example.org")
  const enabled = option(page, "Enable gradient")
  const target = page.getByLabel("Apply gradient to")
  const card = site.locator("article.panel").first()
  await enabled.check()
  await expect(placement(page)).toHaveValue("hero")
  await expect(site.locator(".hero")).toHaveCSS("background-image", /linear-gradient/)
  await placement(page).selectOption("cards")
  await button(panel(page), "Edit gradient").click()
  await expect(page.getByRole("tab", { name: "Gradients" })).toBeFocused()
  await expect(target).toHaveValue("cards")
  await expect(site.locator(".hero")).toHaveCSS("background-image", "none")
  await expect(card).toHaveCSS("background-image", /linear-gradient/)
  await enabled.uncheck()
  await expect(target).toHaveValue("none")
  await expect(placement(page)).toHaveCount(0)
  await page.getByRole("spinbutton", { name: "Angle value" }).fill("73")
  await page.locator("#stop-hex").fill("#F234CB")
  await page.locator("#stop-hex").press("Enter")
  const edited = await background(page.locator(".gradient-preview"))
  expect(await copy(page, "Copy CSS")).toContain("linear-gradient(73deg, #F234CB")
  await expect(card).toHaveCSS("background-image", "none")
  await expect(email).toHaveValue("draft@example.org")
  await page.reload()
  await tab(page, "Style")
  await expect(enabled).not.toBeChecked()
  await expect(target).toHaveValue("none")
  await enabled.check()
  await expect(card).toHaveCSS("background-image", edited)
  await expect(placement(page)).toHaveValue("cards")
  await target.selectOption("buttons")
  await expect(placement(page)).toHaveValue("buttons")
  await button(panel(page), "Button color").click()
  await button(page, "Use solid color").click()
  await button(page, "Close picker").click()
  await expect(enabled).not.toBeChecked()
  await expect(target).toHaveValue("none")
  await enabled.check()
  await expect(site.locator(".hero .button")).toHaveCSS("background-image", edited)
  await target.selectOption("none")
  await expect(enabled).not.toBeChecked()
  await enabled.check()
  await expect(target).toHaveValue("buttons")
  await button(panel(page), "Reset style").click()
  await button(page, "Confirm reset").click()
  await expect(enabled).not.toBeChecked()
  await expect(page.locator(".gradient-preview")).toHaveCSS("background-image", edited)
  await button(page, "Reset gradient").click()
  await enabled.check()
  await expect(placement(page)).toHaveValue("hero")
  await expect(page.locator(".gradient-preview")).not.toHaveCSS("background-image", edited)
})

test("corners, shadows and borders preserve button style, input state and keyboard focus", async ({ page }) => {
  await start(page)
  const site = frame(page)
  const email = site.locator("#signup-email")
  const card = site.locator("article.panel").first()
  const action = site.locator(".hero .button")
  const radius = panel(page).getByRole("slider", { name: "Border radius" })
  const shadows = option(page, "Enable shadows")
  const corners = option(page, "Rounded corners")
  const borders = option(page, "Card borders")
  const style = name => panel(page).getByRole("radio", { name, exact: true })
  await email.fill("keep@example.org")
  await radius.fill("24")
  await style("Pill").click()
  await corners.uncheck()
  await expect(radius).toHaveCount(0)
  for (const item of [card, email, action]) await expect(item).toHaveCSS("border-radius", "0px")
  await corners.check()
  await expect(radius).toHaveValue("24")
  await expect(card).toHaveCSS("border-radius", "24px")
  await expect(action).toHaveCSS("border-radius", "999px")
  await style("Raised").click()
  await expect(shadows).toBeChecked()
  for (const item of [card, action]) await expect(item).toHaveCSS("filter", /drop-shadow/)
  await shadows.uncheck()
  await expect(style("Raised")).toBeChecked()
  for (const item of [card, action]) await expect(item).toHaveCSS("filter", "none")
  await style("Outline").click()
  await button(panel(page), "Border color").click()
  await page.locator(".element-popover").getByLabel("Custom HEX").fill("#315646")
  await button(page, "Close picker").click()
  await borders.uncheck()
  await expect(card).toHaveCSS("border-top-width", "0px")
  await expect(email).toHaveCSS("border-top-width", "1px")
  await expect(action).toHaveCSS("border-top-width", "2px")
  await expect(email).toHaveValue("keep@example.org")
  await page.keyboard.press("Tab")
  await action.focus()
  await expect(action).toHaveCSS("outline-style", "solid")
  await expect(action).toHaveCSS("text-decoration-line", "underline")
  await page.reload()
  await tab(page, "Style")
  await expect(shadows).not.toBeChecked()
  await expect(borders).not.toBeChecked()
  await expect(style("Outline")).toBeChecked()
  await expect(card).toHaveCSS("border-top-width", "0px")
  await borders.check()
  await expect(card).toHaveCSS("border-top-width", "1px")
  await expect(card).toHaveCSS("border-top-color", "rgb(49, 86, 70)")
  await expect(radius).toHaveValue("24")
})

test("a hidden website switch leaves both editor themes available and exports the selected theme", async ({ page, browser }) => {
  await start(page)
  const site = frame(page)
  const email = site.locator("#signup-email")
  const visible = option(page, "Show dark mode switch")
  const editorMode = page.getByLabel("Preview theme", { exact: true })
  await email.fill("still-here@example.org")
  await site.locator("#preview-dark-mode").check()
  await visible.uncheck()
  await expect(site.locator(".preview-theme")).toBeHidden()
  await expect(editorMode).toHaveValue("dark")
  await editorMode.selectOption("light")
  await expect(site.locator("html")).toHaveCSS("color-scheme", "light")
  await expect(page.locator(".check-mode")).toHaveText("Light mode")
  await editorMode.selectOption("dark")
  await expect(site.locator("html")).toHaveCSS("color-scheme", "dark")
  await expect(email).toHaveValue("still-here@example.org")
  await option(page, "Card borders").uncheck()
  await option(page, "Enable shadows").check()
  await option(page, "Rounded corners").uncheck()
  await option(page, "Enable gradient").check()
  await placement(page).selectOption("cards")
  const fill = await background(site.locator("article.panel").first())
  const verify = async root => {
    await expect(root.locator(".preview-theme")).toBeHidden()
    await expect(root.locator("html")).toHaveCSS("color-scheme", "dark")
    const card = root.locator("article.panel").first()
    await expect(card).toHaveCSS("border-top-width", "0px")
    await expect(card).toHaveCSS("border-radius", "0px")
    await expect(card).toHaveCSS("filter", /drop-shadow/)
    await expect(card).toHaveCSS("background-image", fill)
    await expect(card).toHaveCSS("box-shadow", /inset/)
  }
  await button(page, "Fullscreen").click()
  await verify(page.getByRole("dialog").locator("iframe").contentFrame())
  await button(page, "Close fullscreen preview").click()
  await page.reload()
  await verify(site)
  await expect(editorMode).toHaveValue("dark")
  const url = await copy(page, "Copy preview link")
  const fresh = await browser.newPage()
  await fresh.goto(url)
  await verify(frame(fresh))
  await fresh.close()
  const offline = await offlineSite(page, browser)
  expect(offline.html).not.toContain("preview-dark-mode")
  expect(offline.design).toEqual(readSharedDesign(url).design)
  await verify(offline.site)
  await offline.site.close()
  await tab(page, "Style")
  await visible.check()
  await expect(editorMode).toHaveCount(0)
  await expect(site.locator("#preview-dark-mode")).toBeVisible()
  await expect(site.locator("#preview-dark-mode")).toBeChecked()
  await site.locator("#preview-dark-mode").uncheck()
  await expect(site.locator("html")).toHaveCSS("color-scheme", "light")
})

test("legacy placements, raised buttons, zero radius and linked tints survive opening and optional edits", async ({ page, browser }) => {
  const key = "chroma-session-v1:legacy-effects"
  const original = JSON.stringify({ savedAt: 10, design: { ...legacy, gradient: undefined }, tools: { gradient: legacy.gradient } })
  await page.addInitScript(({ key, original }) => {
    if (window === window.top && !localStorage.getItem(key)) localStorage.setItem(key, original)
  }, { key, original })
  await start(page)
  const site = frame(page)
  const action = site.locator(".hero .button")
  await expect(placement(page)).toHaveValue("buttons")
  await expect(action).toHaveCSS("filter", /drop-shadow/)
  await expect(action).toHaveCSS("background-image", /linear-gradient/)
  await expect(site.locator("article.panel").first()).toHaveCSS("filter", "none")
  await expect(option(page, "Enable shadows")).toBeChecked()
  await expect(option(page, "Rounded corners")).not.toBeChecked()
  await expect(panel(page).getByLabel("Border radius")).toHaveCount(0)
  expect(await overlay(site)).toEqual(["rgb(23, 54, 44)", "0.42"])
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe(original)
  await option(page, "Rounded corners").check()
  await expect(panel(page).getByLabel("Border radius")).toHaveValue("10")
  await option(page, "Enable shadows").uncheck()
  await option(page, "Enable gradient").uncheck()
  await tab(page, "Media")
  await expect(option(page, "Image overlay")).toBeChecked()
  await option(page, "Image overlay").uncheck()
  await expect(panel(page).getByLabel("Overlay opacity")).toHaveCount(0)
  await expect(button(panel(page), "Image overlay color")).toHaveCount(0)
  await expect.poll(() => overlay(site)).toBeNull()
  await expect(action).toHaveCSS("filter", "none")
  await expect(action).toHaveCSS("background-image", "none")
  const link = await copy(page, "Copy preview link")
  const saved = readSharedDesign(link).design
  expect(saved).toMatchObject({
    palette, appearance: { shadows: false, buttonStyle: "raised" }, elementColors: { imageOverlay: 0 },
    gradient: { enabled: false, target: "buttons" }, media: { overlayEnabled: false, overlayOpacity: 42 },
  })
  const offline = await offlineSite(page, browser)
  expect(offline.design).toEqual(saved)
  await expect(offline.site.locator(".preview-theme")).toBeVisible()
  expect(await overlay(offline.site)).toBeNull()
  await expect(offline.site.locator(".hero .button")).toHaveCSS("background-image", "none")
  await offline.site.close()
  const fresh = await browser.newPage()
  await fresh.goto(link)
  await tab(fresh, "Style")
  await option(fresh, "Enable gradient").check()
  await expect(placement(fresh)).toHaveValue("buttons")
  await tab(fresh, "Media")
  await option(fresh, "Image overlay").check()
  await expect.poll(() => overlay(frame(fresh))).toEqual(["rgb(23, 54, 44)", "0.42"])
  await fresh.close()
  await page.reload()
  await tab(page, "Media")
  await expect(option(page, "Image overlay")).not.toBeChecked()
  await option(page, "Image overlay").check()
  await expect.poll(() => overlay(site)).toEqual(["rgb(23, 54, 44)", "0.42"])
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe(original)
})

test("raised shadows follow the button's custom color in older designs and in offline exports", async ({ page, browser }) => {
  await start(page, { ...legacy, elementColors: { button: "#EE2200" } })
  const action = frame(page).locator(".hero .button")
  const customShadow = await action.evaluate(el => getComputedStyle(el).filter)
  expect(customShadow).toContain("drop-shadow")
  const offline = await offlineSite(page, browser)
  await expect(offline.site.locator(".hero .button")).toHaveCSS("filter", customShadow)
  await offline.site.close()
  await button(panel(page), "Button color").click()
  await button(page, "Reset color").click()
  await expect(action).not.toHaveCSS("filter", customShadow)
  await expect(action).toHaveCSS("filter", /drop-shadow/)
})

test("resetting an older overlay color keeps the picker open and restores default opacity", async ({ page }) => {
  await start(page, legacy)
  const site = frame(page)
  await tab(page, "Media")
  await button(panel(page), "Image overlay color").click()
  await button(page, "Reset color").click()
  await expect(option(page, "Image overlay")).toBeChecked()
  await button(page, "Close picker").click()
  await expect(button(panel(page), "Image overlay color")).toBeFocused()
  await expect.poll(() => overlay(site)).toEqual(["rgb(0, 0, 0)", "0.3"])
  await option(page, "Image overlay").uncheck()
  await option(page, "Image overlay").check()
  await expect.poll(() => overlay(site)).toEqual(["rgb(0, 0, 0)", "0.3"])
  await panel(page).getByLabel("Overlay opacity").fill("61")
  await button(panel(page), "Image overlay color").click()
  await expect(button(page, "Reset color")).toBeEnabled()
  await button(page, "Reset color").click()
  await expect(button(page, "Reset color")).toBeDisabled()
  await expect.poll(() => overlay(site)).toEqual(["rgb(0, 0, 0)", "0.3"])
})

test("turning off a tint preserves the upload, fit, alt text, opacity and deleted swatch color", async ({ page, browser }) => {
  await start(page)
  await tab(page, "Media")
  const image = await page.evaluate(() => {
    const canvas = document.createElement("canvas")
    const ctx = canvas.getContext("2d")
    ctx.fillStyle = "#B4D077"
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    return canvas.toDataURL().split(",")[1]
  })
  await page.getByLabel("Choose hero image").setInputFiles({
    name: "garden.png", mimeType: "image/png", buffer: Buffer.from(image, "base64"),
  })
  const site = frame(page)
  const photo = site.locator(".hero-art img")
  await expect(photo).toBeVisible()
  const src = await photo.getAttribute("src")
  await page.getByLabel("Image fit", { exact: true }).selectOption("contain")
  await page.getByLabel("Image description", { exact: true }).fill("Garden sample")
  const tint = option(page, "Image overlay")
  await tint.check()
  await expect.poll(() => overlay(site)).toEqual(["rgb(0, 0, 0)", "0.3"])
  await button(panel(page), "Image overlay color").click()
  await page.locator(".element-popover").getByRole("radio").nth(1).click()
  await button(page, "Close picker").click()
  await panel(page).getByLabel("Overlay opacity").fill("61")
  await tint.uncheck()
  await button(page, "Delete color 2").click()
  await page.reload()
  await tab(page, "Media")
  await expect(tint).not.toBeChecked()
  await expect(photo).toHaveAttribute("src", src)
  await expect(photo).toHaveAttribute("alt", "Garden sample")
  await expect(photo).toHaveCSS("object-fit", "contain")
  await expect.poll(() => overlay(site)).toBeNull()
  const shared = readSharedDesign(await copy(page, "Copy preview link")).design
  expect(shared.media).toEqual({ overlayEnabled: false, overlayOpacity: 61 })
  expect(shared.elementColors.imageOverlay).toBe("#24674E")
  const offline = await offlineSite(page, browser)
  await expect(offline.site.locator(".hero-art img")).toHaveAttribute("src", src)
  expect(await overlay(offline.site)).toBeNull()
  await offline.site.close()
  await tint.check()
  await expect.poll(() => overlay(site)).toEqual(["rgb(36, 103, 78)", "0.61"])
  await expect(photo).toHaveAttribute("src", src)
})

test("all templates keep optional settings through changes and tolerate missing buttons or images", async ({ page }) => {
  await start(page)
  await option(page, "Show dark mode switch").uncheck()
  await option(page, "Card borders").uncheck()
  await option(page, "Rounded corners").uncheck()
  await option(page, "Enable shadows").check()
  await option(page, "Enable gradient").check()
  await placement(page).selectOption("buttons")
  const site = frame(page)
  for (const template of Object.keys(TEMPLATES)) {
    await page.locator("#design-template").selectOption(template)
    await site.locator('main[data-template="' + template + '"]').waitFor()
    await expect(site.locator(".preview-theme")).toBeHidden()
    await expect(placement(page)).toHaveValue("buttons")
    if (template === "dashboard") {
      await expect(placement(page).locator('option[value="buttons"]')).toBeDisabled()
      await expect(site.locator(".button")).toHaveCount(0)
      continue
    }
    const action = site.locator(".hero .button")
    await expect(action).toHaveCSS("filter", /drop-shadow/)
    await expect(action).toHaveCSS("background-image", /linear-gradient/)
    await expect(action).toHaveCSS("border-radius", "0px")
    const card = site.locator("article.panel").first()
    if (await card.count()) await expect(card).toHaveCSS("border-top-width", "0px")
  }
})

test("manual-copy links disappear when the gradient or exported theme changes", async ({ page }) => {
  await start(page)
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", {
    value: { writeText: async () => { throw new Error("Clipboard unavailable") } },
  }))
  const fallback = page.locator("#preview-manual-copy")
  const copyLink = async () => {
    await button(page, "Copy preview link").click()
    await expect(fallback).toBeVisible()
    return readSharedDesign(await fallback.inputValue()).design
  }
  expect((await copyLink()).gradient).toBeUndefined()
  await option(page, "Enable gradient").check()
  await expect(fallback).toHaveCount(0)
  expect((await copyLink()).gradient).toMatchObject({ target: "hero", enabled: true })
  await option(page, "Enable gradient").uncheck()
  await expect(fallback).toHaveCount(0)
  await option(page, "Show dark mode switch").uncheck()
  expect((await copyLink()).gradient).toMatchObject({ target: "hero", enabled: false })
  await page.getByLabel("Preview theme", { exact: true }).selectOption("dark")
  await expect(fallback).toHaveCount(0)
  expect((await copyLink()).initialMode).toBe("dark")
})

test("checkboxes support touch and keyboard without leaving hidden controls in the tab order", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 640 }, hasTouch: true, colorScheme: "dark" })
  await start(page)
  const gradient = option(page, "Enable gradient")
  const corners = option(page, "Rounded corners")
  await gradient.focus()
  await page.keyboard.press("Tab")
  await expect(option(page, "Enable shadows")).toBeFocused()
  await gradient.press("Space")
  await page.keyboard.press("Tab")
  await expect(placement(page)).toBeFocused()
  await placement(page).selectOption("page")
  await corners.tap()
  await expect(corners).not.toBeChecked()
  await corners.focus()
  await page.keyboard.press("Tab")
  await expect(option(page, "Card borders")).toBeFocused()
  await option(page, "Show dark mode switch").tap()
  await page.getByLabel("Preview theme", { exact: true }).selectOption("dark")
  await expect(frame(page).locator("html")).toHaveCSS("color-scheme", "dark")
  for (const width of [320, 375, 620, 768, 940, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    const overflow = await page.evaluate(() => {
      const nodes = [document.documentElement, ...document.querySelectorAll(".website-options, .design-toolbar, .website-customizer")]
      return nodes.filter(node => node.scrollWidth > node.clientWidth + 1).map(node => node.className)
    })
    expect(overflow, String(width)).toEqual([])
  }
  await page.setViewportSize({ width: 320, height: 640 })
  await tab(page, "Media")
  const tint = option(page, "Image overlay")
  await tint.tap()
  await tint.focus()
  await page.keyboard.press("Tab")
  await expect(button(panel(page), "Image overlay color")).toBeFocused()
  await tint.press("Space")
  await page.keyboard.press("Tab")
  await expect(button(panel(page), "Reset media")).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(button(page, "Customize website")).toBeFocused()
  await page.close()
})
