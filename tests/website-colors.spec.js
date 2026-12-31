import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { strFromU8, unzipSync } from "fflate"
import { normalizeDesign, parseDesignJson, TEMPLATES } from "../src/design/contract.js"
import { CONTENT_FIELDS } from "../src/design/customization.js"
import { COLOR_FIELDS } from "../src/design/element-colors.js"
import { exportFiles } from "../src/design/exports.js"
import { designShareUrl, ENCODED_DESIGN_LIMIT, readSharedDesign } from "../src/design/sharing.js"
import { checkContrast, contrastFixes } from "../src/lib/contrast.js"
import { addStop, defaultGradient } from "../src/lib/gradients.js"
import { simulateVision } from "../src/lib/vision.js"

const url = process.env.PREVIEW_TEST_URL ?? "http://127.0.0.1:4174/"
const palette = {
  seed: "#24674E", harmony: "analogic", colors: ["#17362C", "#24674E", "#BFC99F", "#EAEFE1", "#FAF8F0"],
  locks: [false, false, false, false, false], roles: { background: 4, text: 0, surface: 3, accent: 1 },
}
const base = { version: 1, palette }
const panel = page => page.locator("#website-customizer")
const frame = page => page.locator("#website-viewport iframe").contentFrame()
const button = (root, name) => root.getByRole("button", { name, exact: true })
const tab = (page, name) => panel(page).getByRole("tab", { name, exact: true }).click()
const picker = page => page.locator(".element-popover")
const rgb = hex => "rgb(" + hex.slice(1).match(/../g).map(c => parseInt(c, 16)).join(", ") + ")"

async function start(page, design = base) {
  await page.goto(designShareUrl(design, url + "#website-customizer"))
  await expect(frame(page).locator("h1")).toBeVisible()
}

async function openColor(page, name) {
  await button(panel(page), name + " color").click()
  await expect(picker(page)).toHaveAccessibleName(name + " color")
  return picker(page)
}

async function setColor(page, name, source) {
  const editor = await openColor(page, name)
  if (typeof source === "number") await editor.getByRole("radio").nth(source).click()
  else if (source) await editor.getByLabel("Custom HEX").fill(source)
  else await button(editor, "Reset color").click()
  await button(editor, "Close picker").click()
  await expect(editor).toBeHidden()
}

async function previewLink(page) {
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", {
    configurable: true, value: { writeText: async value => { window.link = value } },
  }))
  await button(page, "Copy preview link").click()
  return page.evaluate(() => window.link)
}

async function download(page) {
  await button(page, "Export design").click()
  const pending = page.waitForEvent("download")
  await page.getByRole("menuitem", { name: "Download website ZIP" }).click()
  const files = unzipSync(await readFile(await (await pending).path()))
  const css = strFromU8(files["styles.css"])
  const html = strFromU8(files["index.html"]).replace('<link rel="stylesheet" href="styles.css">', "<style>" + css + "</style>")
  return { html, css, design: parseDesignJson(strFromU8(files["design.json"])) }
}

test("only known, valid website colors and opacities can reach the preview or export", () => {
  const input = { ...base, elementColors: { heading: "aBc", siteName: 0, badKey: "color: red;" } }
  expect(normalizeDesign(input).elementColors).toEqual({ heading: "#AABBCC", siteName: 0 })
  const files = exportFiles(input, "")
  expect(files["tailwind-theme.css"]).toContain("--color-element-heading: #AABBCC;")
  expect(files["shadcn-theme.css"]).toContain("--element-site-name: #17362C;")
  expect(files["shadcn-theme.css"]).toContain("--color-element-site-name: var(--element-site-name);")
  expect(normalizeDesign({ ...base, elementColors: {} })).toEqual(normalizeDesign(base))
  for (const value of [null, [], false, 123, "#aabbcc; display:none", "var(--red)", "url(bad)", "#12345678",
    "0", -1, 0.5, 5, { key: 0 }, ["#fff"]]) {
    const design = { ...base, elementColors: { heading: value } }
    expect(() => exportFiles(design, "")).toThrow(/color/)
    expect(readSharedDesign(url + "?design=" + encodeURIComponent(JSON.stringify(design))).invalid).toBeTruthy()
  }
  for (const value of [null, [], "red"]) {
    expect(() => normalizeDesign({ ...base, elementColors: value })).toThrow(/colors/)
  }
  for (const key of ["overlayOpacity", "logoTintOpacity"]) {
    for (const value of [101, -1, 2.5, "33%", null]) {
      expect(() => normalizeDesign({ ...base, media: { [key]: value } })).toThrow(/opacity/)
    }
  }
})

test("all custom colors with 100 swatches, maximum copy and eight stops round-trip in JSON and bounded links", () => {
  const colors = Array.from({ length: 100 }, (_, i) => "#" + (0x887766 + i).toString(16))
  const theme = { background: colors[0], text: colors[1], surface: colors[2], accent: colors[3] }
  let gradient = defaultGradient(colors)
  while (gradient.stops.length < 8) gradient = addStop(gradient, colors)
  const fields = Object.values(COLOR_FIELDS).flatMap(Object.keys)
  const image = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
  const design = normalizeDesign({
    version: 1, template: "real-estate", viewport: "1080p",
    palette: { ...palette, colors, locks: colors.map(() => false), source: "image", harmony: "analogic-complement",
      roles: { background: 99, text: 98, surface: 97, accent: 96 } },
    themes: { light: theme, dark: theme },
    elementColors: Object.fromEntries(fields.map((key, i) => [key, colors[i]])),
    gradient: { ...gradient, target: "buttons", stops: gradient.stops.map((_, i) =>
      ({ source: colors[i], x: 100, y: 100, position: 100, spread: 140 })) },
    content: Object.fromEntries(Object.entries(CONTENT_FIELDS).map(([key, { limit }]) => [key, '"'.repeat(limit)])),
    media: { logo: "monogram", image: "coffee", imageFit: "contain", imageAlt: '"'.repeat(120),
      logoUpload: image, imageUpload: image, overlayOpacity: 100, logoTintOpacity: 100 },
    appearance: { buttonStyle: "outline", radius: 32, spacing: "relaxed" },
  })
  const files = exportFiles(design, "")
  expect(parseDesignJson(files["design.json"])).toEqual(design)
  const link = designShareUrl(design, url)
  expect(new URL(link).search.slice("?design=".length).length).toBeLessThanOrEqual(ENCODED_DESIGN_LIMIT)
  expect(readSharedDesign(link).design).toEqual({
    ...design, media: { logo: "monogram", image: "coffee", overlayOpacity: 100 },
  })
})

test("contrast fixes distinguish custom button colors from linked and locked palette swatches", () => {
  const preview = { foreground: "buttonText", background: "buttonFill", colorMode: "palette" }
  const design = {
    ...base, palette: { ...palette, locks: [false, true, false, false, false] },
    elementColors: { buttonText: "#24674E", button: 1 },
  }
  const result = checkContrast(design, preview)
  expect(result.buttonRatio).toBe(1)
  expect(result.background.locked).toBe(true)
  const fixes = contrastFixes(design, preview)
  expect(fixes).toHaveLength(1)
  expect(fixes[0].design.palette).toEqual(design.palette)
  expect(fixes[0].selection.field).toBe("buttonText")
  expect(checkContrast(fixes[0].design, preview).buttonRatio).toBeGreaterThanOrEqual(4.5)
})

test("Text supports picker, HEX and palette edits without replacing the preview or losing keyboard focus", async ({ page }) => {
  await start(page)
  const site = frame(page)
  const email = site.locator("#signup-email")
  await email.fill("draft@example.org")
  await page.getByLabel("Main heading", { exact: true }).fill("A new start")
  const heading = site.locator("h1")
  const editor = await openColor(page, "Heading")
  const input = editor.getByLabel("Custom HEX")
  await expect(input).toHaveValue("#17362C")
  await editor.getByRole("radio").last().click()
  await expect(editor.locator(".element-contrast")).toContainText("1.00:1")
  await button(editor, "Reset color").click()
  await expect(heading).toHaveCSS("color", rgb("#17362C"))
  await input.fill("nope")
  await input.press("Enter")
  await expect(editor.getByRole("alert")).toContainText("3 or 6")
  await expect(heading).toHaveCSS("color", rgb("#17362C"))
  await input.fill("73a")
  await input.press("Enter")
  await expect(button(panel(page), "Heading color")).toBeFocused()
  await expect(heading).toHaveCSS("color", rgb("#7733AA"))
  await openColor(page, "Description")
  await editor.getByLabel("Pick a custom color").fill("#411a94")
  await page.keyboard.press("Escape")
  await expect(editor).toBeHidden()
  await expect(button(panel(page), "Description color")).toBeFocused()
  await expect(site.locator(".hero p")).toHaveCSS("color", rgb("#411A94"))
  await setColor(page, "Button text", 0)
  await setColor(page, "Site name", "#084A84")
  await panel(page).locator("summary").click()
  await setColor(page, "Section 1 heading", "#8400AA")
  await setColor(page, "Footer", 1)
  await expect(site.locator(".wordmark")).toHaveCSS("color", rgb("#084A84"))
  await expect(site.locator("nav a").first()).toHaveCSS("color", rgb("#17362C"))
  await expect(site.locator("#features h2")).toHaveCSS("color", rgb("#8400AA"))
  await expect(site.locator("#signup h2")).toHaveCSS("color", rgb("#17362C"))
  await expect(site.locator("footer p")).toHaveCSS("color", rgb("#24674E"))
  await expect(site.locator(".hero .button")).toHaveCSS("color", rgb("#17362C"))
  await site.locator("#preview-dark-mode").check()
  await expect(heading).toHaveCSS("color", rgb("#7733AA"))
  await setColor(page, "Heading", null)
  await expect(heading).toHaveText("A new start")
  expect(await heading.evaluate(e => getComputedStyle(e).color)).toBe(
    await site.locator("body").evaluate(e => getComputedStyle(e).color))
  await expect(site.locator("footer p")).toHaveCSS("color", rgb("#24674E"))
  await expect(email).toHaveValue("draft@example.org")
  await expect(site.locator("#preview-dark-mode")).toBeChecked()
})

test("linked colors track edits and keep their last value when their swatch is deleted", async ({ page }) => {
  await start(page)
  await setColor(page, "Heading", 2)
  await setColor(page, "Description", palette.colors[2])
  const heading = frame(page).locator("h1")
  await expect(heading).toHaveCSS("color", rgb("#BFC99F"))
  await button(page, "Edit color 3").click()
  await page.getByLabel("Hex for color 3").fill("0099CC")
  await button(page, "Save color 3").click()
  await expect(heading).toHaveCSS("color", rgb("#0099CC"))
  await expect(frame(page).locator(".hero p")).toHaveCSS("color", rgb("#BFC99F"))
  await button(page, "Delete color 1").click()
  expect(readSharedDesign(await previewLink(page)).design.elementColors).toEqual({ heading: 1, description: "#BFC99F" })
  await button(page, "Delete color 2").click()
  await expect(heading).toHaveCSS("color", rgb("#0099CC"))
  const expected = { heading: "#0099CC", description: "#BFC99F" }
  expect(readSharedDesign(await previewLink(page)).design.elementColors).toEqual(expected)
  await page.reload()
  await expect(heading).toHaveCSS("color", rgb("#0099CC"))
  await expect((await openColor(page, "Heading")).getByText("Custom", { exact: true })).toBeVisible()
})

test("Style controls affect the chosen sections, contrast, hover, keyboard focus and gradient placement", async ({ page }) => {
  await start(page, { ...base, template: "portfolio" })
  const site = frame(page)
  const action = site.locator(".hero .button")
  await tab(page, "Style")
  await setColor(page, "Button", "#F9BB00")
  await expect(action).toHaveCSS("color", rgb("#000000"))
  await expect(page.locator(".button-contrast")).toContainText("#000000 on #F9BB00")
  await expect(page.locator("#role-accent")).toHaveValue("1")
  const editor = await openColor(page, "Button hover")
  await editor.getByLabel("Custom HEX").fill("231155")
  await expect(action).toHaveCSS("background-color", rgb("#231155"))
  await button(editor, "Close picker").click()
  await expect(action).toHaveCSS("background-color", rgb("#F9BB00"))
  await action.hover()
  await expect(action).toHaveCSS("background-color", rgb("#231155"))
  await expect(action).toHaveCSS("color", rgb("#FFFFFF"))
  await page.mouse.move(5, 5)
  await page.keyboard.press("Tab")
  await action.focus()
  await expect(action).toHaveCSS("background-color", rgb("#231155"))
  await setColor(page, "Card", "#FAF0DB")
  await setColor(page, "Border", "#DEAC71")
  await setColor(page, "Hero", "#FFF7EE")
  await setColor(page, "Section 3", "#CCFFEE")
  await expect(site.locator(".panel").first()).toHaveCSS("background-color", rgb("#FAF0DB"))
  await expect(site.locator(".panel").first()).toHaveCSS("border-top-color", rgb("#DEAC71"))
  await expect(site.locator("#top")).toHaveCSS("background-color", rgb("#FFF7EE"))
  await expect(site.locator("#contact")).toHaveCSS("background-color", rgb("#CCFFEE"))
  await expect(site.locator("#experience")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)")
  await panel(page).getByRole("radio", { name: "Outline" }).check()
  await expect(action).toHaveCSS("border-top-color", rgb("#F9BB00"))
  await expect(page.locator(".button-contrast")).toContainText("#17362C on #FAF8F0")
  await page.getByRole("tab", { name: "Gradients" }).click()
  await page.getByLabel("Apply gradient to").selectOption("buttons")
  await expect(action).toHaveCSS("background-image", /linear-gradient/)
  await expect(page.locator(".button-contrast")).toContainText("#000000 on #F9BB00")
  await openColor(page, "Button")
  await expect(editor.locator(".element-contrast")).toHaveCount(0)
  await button(editor, "Use solid color").click()
  await expect(editor.locator(".element-contrast")).toBeVisible()
  await expect(action).toHaveCSS("background-image", "none")
  await expect(page.getByLabel("Apply gradient to")).toHaveValue("none")
  await expect(page.locator(".gradient-preview")).toHaveCSS("background-image", /linear-gradient/)
})

test("media colors follow the template, fullscreen, sessions, shared links and the offline website", async ({ page, browser }) => {
  await start(page, { ...base, template: "real-estate" })
  await setColor(page, "Heading", "#784260")
  await tab(page, "Style")
  await setColor(page, "Button", "#262989")
  await tab(page, "Media")
  await setColor(page, "Logo", 0)
  await setColor(page, "Illustration", "#902518")
  await setColor(page, "Image background", "#FFECDC")
  await panel(page).getByRole("checkbox", { name: "Image overlay" }).check()
  await setColor(page, "Image overlay", 1)
  const opacity = panel(page).getByRole("slider", { name: "Overlay opacity" })
  await opacity.fill("42")
  await expect(frame(page).locator(".card-art svg").first()).toHaveCSS("fill", rgb("#902518"))
  const verify = async root => {
    await expect(root.locator("h1")).toHaveCSS("color", rgb("#784260"))
    await expect(root.locator(".hero .button")).toHaveCSS("background-color", rgb("#262989"))
    await expect(root.locator(".logo svg")).toHaveCSS("fill", rgb("#17362C"))
    await expect(root.locator(".hero-art svg")).toHaveCSS("fill", rgb("#902518"))
    await expect(root.locator(".hero-art svg > path").first()).toHaveCSS("fill", rgb("#FFECDC"))
    await expect.poll(() => root.locator(".hero-art").evaluate(element => {
      const overlay = getComputedStyle(element, "::after")
      return [overlay.backgroundColor, overlay.opacity]
    })).toEqual([rgb("#24674E"), "0.42"])
  }
  await verify(frame(page))
  await page.locator("#design-template").selectOption("cafe")
  await verify(frame(page))
  await button(page, "Fullscreen").click()
  await verify(page.getByRole("dialog").locator("iframe").contentFrame())
  await button(page, "Close fullscreen preview").click()
  await page.reload()
  await verify(frame(page))
  const fresh = await browser.newPage()
  await fresh.goto(await previewLink(page))
  await verify(frame(fresh))
  await fresh.close()
  const { html, design } = await download(page)
  expect(design.elementColors).toMatchObject({ logo: 0, imageOverlay: 1, illustration: "#902518" })
  const offline = await browser.newPage({ offline: true })
  await offline.setContent(html)
  await verify(offline)
  await offline.close()
  await tab(page, "Media")
  await setColor(page, "Image overlay", null)
  await expect(opacity).toHaveValue("30")
  await expect(button(panel(page), "Image overlay color").locator("i")).toHaveCSS("background-color", rgb("#000000"))
  await panel(page).getByRole("checkbox", { name: "Image overlay" }).uncheck()
  await expect(opacity).toHaveCount(0)
  await expect(button(panel(page), "Image overlay color")).toHaveCount(0)
  await expect.poll(() => frame(page).locator(".hero-art").evaluate(el => getComputedStyle(el, "::after").content)).toBe("none")
  await expect(frame(page).locator(".hero-art svg")).toHaveCSS("fill", rgb("#902518"))
  await button(panel(page), "Reset media").click()
  await button(page, "Cancel").click()
  expect(readSharedDesign(await previewLink(page)).design.elementColors).toMatchObject({ logo: 0, illustration: "#902518" })
  await button(panel(page), "Reset media").click()
  await button(page, "Confirm reset").click()
  await expect(frame(page).locator(".hero-art svg")).toHaveCSS("fill", rgb("#24674E"))
  await expect(frame(page).locator(".logo svg")).toHaveCSS("fill", rgb("#24674E"))
  expect(readSharedDesign(await previewLink(page)).design.elementColors).toEqual({ heading: "#784260", button: "#262989" })
  await tab(page, "Text")
  await button(panel(page), "Reset text").click()
  await button(page, "Confirm reset").click()
  expect(readSharedDesign(await previewLink(page)).design.elementColors).toEqual({ button: "#262989" })
  await tab(page, "Style")
  await button(panel(page), "Reset style").click()
  await button(page, "Confirm reset").click()
  expect(readSharedDesign(await previewLink(page)).design).not.toHaveProperty("elementColors")
})

test("uploaded logo tint preserves transparency, resets independently and works offline without sharing the upload", async ({ page, browser }) => {
  await start(page, { ...base, template: "cafe" })
  await tab(page, "Media")
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas")
    canvas.width = canvas.height = 64
    canvas.getContext("2d").fillRect(0, 0, 32, 64)
    return canvas.toDataURL().split(",")[1]
  })
  const file = { name: "mark.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") }
  await page.getByLabel("Choose logo", { exact: true }).setInputFiles(file)
  await page.getByLabel("Choose hero image", { exact: true }).setInputFiles(file)
  const logo = frame(page).locator("img.logo")
  await expect(logo).toHaveCSS("filter", "none")
  await setColor(page, "Logo", "#FF0088")
  await panel(page).getByRole("slider", { name: "Logo tint opacity" }).fill("100")
  await panel(page).getByRole("checkbox", { name: "Image overlay" }).check()
  await setColor(page, "Image overlay", "#94ED55")
  await setColor(page, "Image background", "#114488")
  await expect(frame(page).locator(".hero-art")).toHaveCSS("background-color", rgb("#114488"))
  await expect(logo).toHaveCSS("filter", /#tint/)
  const link = readSharedDesign(await previewLink(page)).design
  expect(link.media).toEqual({ overlayEnabled: true })
  expect(link.elementColors.logo).toBe("#FF0088")
  const { design, html } = await download(page)
  expect(design.media.logoTintOpacity).toBe(100)
  expect(design.media.logoUpload).toBeTruthy()
  const offline = await browser.newPage({ offline: true })
  await offline.setContent(html)
  const screenshot = await offline.locator("img.logo").screenshot()
  const pixels = await offline.evaluate(async data => {
    const image = new Image()
    image.src = "data:image/png;base64," + data
    await image.decode()
    const ctx = document.createElement("canvas").getContext("2d")
    ctx.drawImage(image, 0, 0)
    const sample = x => [...ctx.getImageData(Math.floor(image.width * x), 10, 1, 1).data].slice(0, 3)
    return [sample(0.25), sample(0.75)]
  }, screenshot.toString("base64"))
  expect(pixels).toEqual([[255, 0, 136], [234, 239, 225]])
  await offline.close()
  await page.reload()
  await tab(page, "Media")
  await expect(logo).toHaveCSS("filter", /#tint/)
  await setColor(page, "Logo", null)
  await expect(logo).toHaveCSS("filter", "none")
  expect(await logo.getAttribute("src")).toBe(design.media.logoUpload)
  await expect(panel(page).getByRole("slider", { name: "Logo tint opacity" })).toHaveCount(0)
  await expect(panel(page).getByRole("slider", { name: "Overlay opacity" })).toHaveValue("30")
})

test("a 100-swatch picker fits a small touch screen, supports arrow keys and returns focus", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 640 }, hasTouch: true, colorScheme: "dark" })
  const colors = Array.from({ length: 100 }, (_, i) => "#" + (0xAA1199 + i).toString(16).toUpperCase())
  await start(page, { ...base, palette: { ...palette, colors, locks: colors.map(() => false) } })
  const trigger = button(panel(page), "Heading color")
  await trigger.tap()
  const editor = picker(page)
  const swatches = editor.getByRole("radio")
  await expect(swatches).toHaveCount(100)
  await swatches.last().tap()
  await expect(frame(page).locator("h1")).toHaveCSS("color", rgb(colors[99]))
  await swatches.last().press("ArrowLeft")
  await expect(swatches.nth(98)).toBeChecked()
  await expect(frame(page).locator("h1")).toHaveCSS("color", rgb(colors[98]))
  await expect(button(editor, "Close picker")).toBeInViewport()
  expect(await editor.evaluate(e => e.scrollWidth - e.clientWidth)).toBe(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.keyboard.press("Escape")
  await expect(trigger).toBeFocused()
  await expect(panel(page)).toBeVisible()
  await trigger.press("Enter")
  await expect(swatches.nth(98)).toBeChecked()
  await button(editor, "Reset color").tap()
  await expect(frame(page).locator("h1")).toHaveCSS("color", rgb(colors[0]))
  const hex = editor.getByLabel("Custom HEX")
  await hex.fill("invalid")
  await button(editor, "Close picker").tap()
  await expect(hex).toBeFocused()
  await expect(editor.getByRole("alert")).toBeInViewport()
  await hex.fill(colors[0])
  await button(editor, "Close picker").tap()
  await tab(page, "Style")
  await button(panel(page), "Button hover color").tap()
  await swatches.first().tap()
  await expect(frame(page).locator(".button").first()).toHaveCSS("background-color", rgb(colors[0]))
  await button(editor, "Close picker").tap()
  await expect(frame(page).locator(".button").first()).toHaveCSS("background-color", rgb(colors[1]))
  await page.close()
})

test("simulations change the preview only and preserve the original color in links and offline CSS", async ({ page }) => {
  const elementColors = { heading: "#AC1353", logo: 1, buttonText: "#00FFCC", button: "#574DB2" }
  await start(page, { ...base, template: "cafe", elementColors })
  await page.getByRole("tab", { name: "Accessibility" }).click()
  await page.getByRole("radio", { name: "Grayscale" }).check()
  const expected = rgb(simulateVision(elementColors.heading, "grayscale"))
  await expect(frame(page).locator("h1")).toHaveCSS("color", expected)
  await expect(frame(page).locator(".logo svg")).toHaveCSS("fill", rgb(simulateVision(palette.colors[1], "grayscale")))
  await expect(page.locator(".button-contrast")).toContainText("#00FFCC on #574DB2")
  await button(page, "Fullscreen").click()
  await expect(page.getByRole("dialog").locator("iframe").contentFrame().locator("h1")).toHaveCSS("color", expected)
  await button(page, "Close fullscreen preview").click()
  expect(readSharedDesign(await previewLink(page)).design.elementColors).toEqual(elementColors)
  const { design, css } = await download(page)
  expect(design.elementColors).toEqual(elementColors)
  expect(css).toContain("color: #AC1353;")
  expect(css).toContain("color: #00FFCC;")
})

test("all templates retain independent heading, description, section and footer colors on mobile", async ({ page }) => {
  await start(page, {
    ...base, viewport: "mobile", media: { image: "study", logo: "monogram" },
    elementColors: {
      heading: "#AA1100", description: "#465780", section1: "#330099", section2: "#0470A3",
      section1Background: "#FFE9CC", section2Background: "#EEF9FA", footer: "#112233",
      footerBackground: "#E5DECD", header: "#EAA9AB", card: "#CAEBAB", page: "#FAFFFE",
      logo: "#252525", hero: "#FCFC99", imageBackground: "#FEFEEC",
    },
  })
  for (const template of Object.keys(TEMPLATES)) {
    await page.locator("#design-template").selectOption(template)
    const site = frame(page)
    await site.locator('main[data-template="' + template + '"]').waitFor()
    await expect(site.locator("h1")).toHaveCSS("color", rgb("#AA1100"))
    await expect(site.locator(".hero-copy p:not(.eyebrow)")).toHaveCSS("color", rgb("#465780"))
    await expect(site.locator("header")).toHaveCSS("background-color", rgb("#EAA9AB"))
    await expect(site.locator(".logo")).toHaveCSS("background-color", rgb("#252525"))
    await expect(site.locator("body")).toHaveCSS("background-color", rgb("#FAFFFE"))
    await expect(site.locator("h2").first()).toHaveCSS("color", rgb("#330099"))
    await expect(site.locator("h2").nth(1)).toHaveCSS("color", rgb("#0470A3"))
    await expect(site.locator("main > section").nth(1)).toHaveCSS("background-color", rgb("#FFE9CC"))
    await expect(site.locator("main > section").nth(2)).toHaveCSS("background-color", rgb("#EEF9FA"))
    await expect(site.locator("footer")).toHaveCSS("background-color", rgb("#E5DECD"))
    await expect(site.locator("footer p")).toHaveCSS("color", rgb("#112233"))
    expect(await site.locator("html").evaluate(root => root.scrollWidth), template).toBe(375)
  }
})
