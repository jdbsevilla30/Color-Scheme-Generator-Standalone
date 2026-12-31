import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { strFromU8, unzipSync } from "fflate"
import { compile } from "tailwindcss"
import { parseDesignJson, resolveTokens, TEMPLATES } from "../src/design/contract.js"
import { exportFiles } from "../src/design/exports.js"
import { designShareUrl, readSharedDesign } from "../src/design/sharing.js"
import { assignColors } from "../src/lib/assignment.js"
import { defaultGradient } from "../src/lib/gradients.js"
import { contrastRatio } from "../src/lib/preview.js"
import { readSharedPalette, shareUrl } from "../src/lib/snapshots.js"

const url = process.env.PREVIEW_TEST_URL ?? "http://127.0.0.1:4174/"
const legacy = {
  seed: "#24674E", harmony: "analogic", colors: ["#225C46", "#23605C", "#245665", "#244569", "#25326E"],
  locks: [false, false, false, false, false], roles: { background: 4, text: 0, surface: 3, accent: 1 },
}
const prefix = "chroma-session-v1:"
const frame = page => page.locator("#website-viewport iframe").contentFrame()
const button = (page, name) => page.getByRole("button", { name, exact: true })
const assignment = page => page.getByLabel("Color assignment", { exact: true })
const swatches = page => page.locator(".swatch .hex").allTextContents()
const rgb = hex => "rgb(" + hex.slice(1).match(/../g).map(c => parseInt(c, 16)).join(", ") + ")"
const sessions = page => page.evaluate(prefix => Object.entries(localStorage)
  .filter(([key]) => key.startsWith(prefix)).map(([, value]) => JSON.parse(value)), prefix)

async function mockGenerator(page) {
  const requests = []
  await page.route("https://www.thecolorapi.com/scheme?**", route => {
    const params = new URL(route.request().url()).searchParams
    requests.push(Object.fromEntries(params))
    const colors = Array.from({ length: Number(params.get("count")) }, (_, i) => ({
      hex: { value: legacy.colors[i % legacy.colors.length] },
    }))
    return route.fulfill({ json: { mode: params.get("mode"), colors } })
  })
  return requests
}

async function copy(page, label, menu) {
  await page.evaluate(() => {
    window.copied = null
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
      writeText: async text => { window.copied = text },
    } })
  })
  await button(page, label).click()
  if (menu) await page.getByRole("menuitem", { name: menu, exact: true }).click()
  return page.evaluate(() => window.copied)
}

async function download(page) {
  await button(page, "Export design").click()
  const pending = page.waitForEvent("download")
  await page.getByRole("menuitem", { name: "Download website ZIP" }).click()
  const archive = unzipSync(await readFile(await (await pending).path()))
  return Object.fromEntries(Object.entries(archive).filter(([name]) => !name.startsWith("assets/"))
    .map(([name, data]) => [name, strFromU8(data)]))
}

async function checkSite(root, palette, mode) {
  const tokens = resolveTokens(palette, mode)
  await expect(root.locator("html")).toHaveCSS("color-scheme", mode)
  await expect(root.locator("body")).toHaveCSS("background-color", rgb(tokens.background))
  await expect(root.locator("h1")).toHaveCSS("color", rgb(tokens.text))
  const card = root.locator("article.panel").first()
  await expect(card).toHaveCSS("color", rgb(tokens.text))
  await expect(card).toHaveCSS("background-color", rgb(tokens.surface))
  await expect(card).toHaveCSS("border-top-color", rgb(tokens.border))
  await expect(root.locator("footer p")).toHaveCSS("color", rgb(tokens.muted))
  const action = root.locator(".hero .button")
  await expect(action).toHaveCSS("background-color", rgb(tokens.accent))
  await expect(action).toHaveCSS("color", rgb(tokens["accent-foreground"]))
}

test("Generate assigns readable shades without editing the API colors and uses them in both previews", async ({ page }) => {
  const requests = await mockGenerator(page)
  await page.goto(url)
  await expect(assignment(page)).toHaveValue("auto")
  await button(page, "Generate palette").press("Enter")
  await expect(page.getByText("Palette generated.")).toBeVisible()
  expect(requests).toEqual([{ hex: "24674E", mode: "analogic", count: "5" }])
  expect(await swatches(page)).toEqual(legacy.colors)
  expect(await copy(page, "Copy palette", "Plain hex")).toBe(legacy.colors.join(", "))
  const palette = assignColors(legacy)
  await expect(page.locator(".check-summary")).toContainText("Page text 10.85:1")
  await expect(page.locator(".check-summary")).toContainText("Card text 8.96:1")
  await expect(page.locator(".check-summary")).toContainText("Button label 11.79:1")
  await expect(page.locator(".role-settings")).toContainText("Shade 50 of swatch 1")
  await expect(page.locator("#role-text option:checked")).toHaveText("#F1F5F3")
  await expect(page.locator(".contrast-output")).toContainText("#F1F5F3 on #25326E")
  await button(page, "Contrast checks").press("Enter")
  const table = page.getByRole("table", { name: "Website contrast by theme" })
  await expect(table).toBeVisible()
  await expect(table.locator('[data-passes="false"]')).toHaveCount(0)
  const site = frame(page)
  await checkSite(site, palette, "dark")
  const action = site.locator(".hero .button")
  const tokens = resolveTokens(palette, "dark")
  await action.hover()
  await expect(action).toHaveCSS("background-color", rgb(tokens.hover))
  await expect(action).toHaveCSS("color", rgb(tokens["hover-foreground"]))
  await page.mouse.move(0, 0)
  await page.keyboard.press("Tab")
  await action.focus()
  await expect(action).toHaveCSS("outline-color", rgb(tokens.focus))
  await expect(action).toHaveCSS("outline-style", "solid")
  await expect(action).toHaveCSS("background-color", rgb(tokens.hover))
  await site.locator("#preview-dark-mode").uncheck()
  await checkSite(site, palette, "light")
  await button(page, "Fullscreen").click()
  await checkSite(page.getByRole("dialog").locator("iframe").contentFrame(), palette, "light")
  await button(page, "Close fullscreen preview").click()
  await page.reload()
  await checkSite(frame(page), palette, "light")
  expect(requests).toHaveLength(1)
})

test("Manual and one-time repair preserve swatches and role sources until Reset to Auto", async ({ page }) => {
  await mockGenerator(page)
  await page.goto(url)
  await assignment(page).selectOption("manual")
  await button(page, "Generate palette").click()
  await expect(page.locator(".contrast-summary strong")).toHaveText("1.53:1")
  await expect(button(page, "Fix contrast")).toBeVisible()
  await button(page, "Fix contrast").press("Enter")
  await expect(assignment(page)).toHaveValue("manual")
  await expect(button(page, "Contrast checks")).toBeFocused()
  await expect(page.locator(".contrast-summary strong")).toHaveText("10.85:1")
  expect(await swatches(page)).toEqual(legacy.colors)
  await page.locator("#role-text").selectOption("4")
  await button(page, "Generate palette").click()
  await expect(page.getByText("Palette generated.")).toBeVisible()
  await expect(page.locator("#role-text")).toHaveValue("4")
  await expect(page.locator(".contrast-summary strong")).toHaveText("1.00:1")
  await page.reload()
  await expect(assignment(page)).toHaveValue("manual")
  await expect(page.locator("#role-text")).toHaveValue("4")
  await button(page, "Reset to Auto").press("Enter")
  await expect(assignment(page)).toHaveValue("auto")
  await expect(button(page, "Fix contrast")).toHaveCount(0)
  await checkSite(frame(page), assignColors(legacy), "dark")
  await page.locator("#role-text").selectOption("0")
  await expect(assignment(page)).toHaveValue("manual")
  await expect(page.locator(".contrast-summary strong")).toHaveText("1.53:1")
  await expect(page.locator("#role-accent option:checked")).toHaveText("#B3C6C4")
})

test("low-contrast sessions, recent palettes and old links offer repairs without rewriting the original", async ({ page }) => {
  const requests = await mockGenerator(page)
  const key = prefix + "old"
  const design = { version: 1, palette: legacy, content: { heading: "Old design" } }
  const saved = JSON.stringify({ savedAt: 10, design })
  await page.addInitScript(({ key, saved }) => {
    if (window === window.top && !localStorage.getItem(key)) localStorage.setItem(key, saved)
  }, { key, saved })
  const original = () => page.evaluate(key => localStorage.getItem(key), key)
  await page.goto(url)
  await expect(frame(page).locator("h1")).toHaveText("Old design")
  await expect(assignment(page)).toHaveValue("manual")
  await expect(page.locator(".contrast-summary strong")).toHaveText("1.53:1")
  await page.getByRole("link", { name: "Review fixes" }).click()
  await expect(button(page, "Fix contrast")).toBeInViewport()
  expect(await sessions(page)).toHaveLength(1)
  expect(await original()).toBe(saved)
  await button(page, "Fix contrast").click()
  await expect(page.locator(".contrast-summary strong")).toHaveText("10.85:1")
  expect(await sessions(page)).toHaveLength(2)
  expect(await original()).toBe(saved)
  await button(page, "Recent palettes").click()
  await button(page, "Restore palette 2, #24674E").click()
  await expect(page.locator(".contrast-summary strong")).toHaveText("1.53:1")
  for (const link of [designShareUrl(design, url), shareUrl(legacy, url)]) {
    await page.goto(link)
    await expect(button(page, "Fix contrast")).toBeVisible()
    await expect(frame(page).locator("body")).toHaveCSS("color", rgb(legacy.colors[0]))
    await expect(page.locator(".contrast-summary strong")).toHaveText("1.53:1")
    expect(await sessions(page)).toHaveLength(2)
    expect(await original()).toBe(saved)
  }
  expect(requests).toEqual([])
})

test("the active website theme survives preview sharing, copy, and an offline ZIP with a working toggle", async ({ page, browser }) => {
  await mockGenerator(page)
  await page.goto(url)
  await button(page, "Generate palette").click()
  await expect(page.locator(".contrast-summary strong")).toHaveText("10.85:1")
  const palette = assignColors(legacy)
  const paletteLink = await copy(page, "Copy palette link")
  expect(readSharedPalette(paletteLink).palette).toEqual(palette)
  await frame(page).locator("#preview-dark-mode").uncheck()
  const link = await copy(page, "Copy preview link")
  const shared = readSharedDesign(link).design
  expect(shared.initialMode).toBe("light")
  expect(shared.palette).toEqual(palette)
  const fresh = await browser.newPage()
  await fresh.goto(paletteLink)
  await checkSite(frame(fresh), palette, "dark")
  await fresh.goto(link)
  await checkSite(frame(fresh), palette, "light")
  await fresh.close()
  const files = await download(page)
  expect(parseDesignJson(files["design.json"])).toEqual(shared)
  expect(await copy(page, "Export design", "Copy CSS")).toBe(files["styles.css"])
  expect(await copy(page, "Export design", "Copy Design JSON")).toBe(files["design.json"])
  const offline = await browser.newPage({ offline: true })
  await offline.setContent(files["index.html"].replace('<link rel="stylesheet" href="styles.css">', "<style>" + files["styles.css"] + "</style>"))
  await checkSite(offline, palette, "light")
  await offline.locator("#preview-dark-mode").check()
  await checkSite(offline, palette, "dark")
  await offline.locator(".hero .button").hover()
  await expect(offline.locator(".hero .button")).toHaveCSS("background-color", rgb(resolveTokens(palette, "dark").hover))
  await offline.close()
})

test("Tailwind and shadcn theme utilities match the preview on first paint and after switching classes", async ({ page }) => {
  const palette = assignColors(legacy)
  const themes = { light: { accent: "#126644" }, dark: { text: "#F2F4F6" } }
  for (const initialMode of ["light", "dark"]) {
    const files = exportFiles({ version: 1, palette, themes, initialMode }, "")
    for (const [file, utilities] of Object.entries({
      "tailwind-theme.css": ["bg-site-background", "text-site-text", "bg-site-accent", "text-site-accent-foreground", "bg-site-hover"],
      "shadcn-theme.css": ["bg-background", "text-foreground", "bg-primary", "text-primary-foreground", "bg-primary-hover"],
    })) {
      const compiler = await compile(files[file] + "\n@tailwind utilities;")
      const [bg, text, accent, label, hover] = utilities
      await page.setContent(`<style>${compiler.build(utilities)}</style><main class="${bg} ${text}">
        <button class="${accent} ${label}">Action</button><div class="${hover}">Hover</div></main>`)
      for (const mode of ["", "light", "dark"]) {
        await page.locator("html").evaluate((el, mode) => { el.className = mode }, mode)
        const tokens = resolveTokens(palette, mode || initialMode, themes[mode || initialMode])
        await expect(page.locator("main")).toHaveCSS("color", rgb(tokens.text))
        await expect(page.locator("main")).toHaveCSS("background-color", rgb(tokens.background))
        await expect(page.locator("button")).toHaveCSS("background-color", rgb(tokens.accent))
        await expect(page.locator("button")).toHaveCSS("color", rgb(tokens["accent-foreground"]))
        await expect(page.locator("div")).toHaveCSS("background-color", rgb(tokens.hover))
      }
    }
  }
})

async function imageFile(page, colors) {
  const data = await page.evaluate(colors => {
    const canvas = document.createElement("canvas")
    canvas.width = colors.length * 32
    canvas.height = 32
    const ctx = canvas.getContext("2d")
    colors.forEach((hex, i) => {
      ctx.fillStyle = hex
      ctx.fillRect(i * 32, 0, 32, 32)
    })
    return canvas.toDataURL().split(",")[1]
  }, colors)
  return { name: "colors.png", mimeType: "image/png", buffer: Buffer.from(data, "base64") }
}

test("regeneration, fixes and resets protect locks, theme edits, element colors, gradients and local uploads", async ({ page }) => {
  await mockGenerator(page)
  const colors = ["#17362C", "#24674E", "#BFC99F", "#EAEFE1", "#FAF8F0"]
  const palette = assignColors({ ...legacy, colors, locks: [false, false, false, false, true] })
  const design = {
    version: 1, template: "cafe", palette,
    themes: { light: { surface: "#FDFDFD" }, dark: { text: "#F2F0EE" } },
    elementColors: { heading: 0, hero: 0, illustration: "#DE0903", buttonHover: 2 },
    content: { heading: "Our menu" }, gradient: { ...defaultGradient(colors), target: "buttons" },
  }
  await page.goto(designShareUrl(design, url + "#website-customizer"))
  await page.locator("#website-customizer").getByRole("tab", { name: "Media" }).click()
  const file = await imageFile(page, colors)
  await page.getByLabel("Choose logo", { exact: true }).setInputFiles(file)
  await page.getByLabel("Choose hero image", { exact: true }).setInputFiles(file)
  const site = frame(page)
  await expect(site.locator("img.logo")).toBeVisible()
  await expect(site.locator(".hero-art img")).toBeVisible()
  const logoUpload = await site.locator("img.logo").getAttribute("src")
  const imageUpload = await site.locator(".hero-art img").getAttribute("src")
  await button(page, "Generate palette").click()
  await expect(page.getByText("Palette generated.")).toBeVisible()
  const generated = [...legacy.colors.slice(0, 4), colors[4]]
  expect(await swatches(page)).toEqual(generated)
  await expect(site.locator("h1")).toHaveCSS("color", rgb(generated[0]))
  await expect(site.locator(".hero")).toHaveCSS("background-color", rgb(generated[0]))
  await expect(site.locator(".hero .button")).toHaveCSS("background-image", /linear-gradient/)
  await expect(page.locator(".check-summary")).toContainText("Low contrast")
  await button(page, "Fix contrast").click()
  await expect(button(page, "Reset heading color")).toBeVisible()
  await assignment(page).selectOption("manual")
  await button(page, "Reset to Auto").click()
  await page.reload()
  await expect(assignment(page)).toHaveValue("auto")
  await expect(site.locator("h1")).toHaveText("Our menu")
  await expect(site.locator("img.logo")).toHaveAttribute("src", logoUpload)
  await expect(site.locator(".hero-art img")).toHaveAttribute("src", imageUpload)
  const files = await download(page)
  const saved = parseDesignJson(files["design.json"])
  expect(saved).toMatchObject({
    ...design, palette: { assignment: "auto", colors: generated, locks: palette.locks },
    media: { logoUpload, imageUpload },
  })
  const shared = readSharedDesign(await copy(page, "Copy preview link")).design
  expect(shared.media?.imageUpload).toBeUndefined()
  expect(shared.media?.logoUpload).toBeUndefined()
  expect(shared.elementColors).toEqual(design.elementColors)
  await button(page, "Fix contrast").click()
  await button(page, "Reset heading color").click()
  const reset = parseDesignJson(await copy(page, "Export design", "Copy Design JSON"))
  expect(reset.elementColors).toEqual({ hero: 0, illustration: "#DE0903", buttonHover: 2 })
  expect(reset.media).toEqual(saved.media)
  expect(reset.themes).toEqual(saved.themes)
})

test("edits, deletion, an image and a one-swatch Generate all refresh Smart Auto", async ({ page }) => {
  const requests = await mockGenerator(page)
  await page.goto(url)
  await button(page, "Edit color 1").click()
  await page.getByLabel("Hex for color 1").fill("#E9E9E9")
  await button(page, "Save color 1").click()
  await expect(frame(page).locator("body")).toHaveCSS("color", rgb("#24674E"))
  await button(page, "Delete color 2").click()
  await expect(button(page, "Fix contrast")).toHaveCount(0)
  await button(page, "Lock color 4").click()
  await button(page, "Import image").click()
  const colors = ["#1B2D41", "#412B3D", "#272F11"]
  await page.getByLabel("Image file").setInputFiles(await imageFile(page, colors))
  await button(page, "Fill unlocked slots").click()
  await expect(page.getByText(/Image palette/)).toBeVisible()
  const applied = await swatches(page)
  expect(applied.slice(0, 3).sort()).toEqual([...colors].sort())
  expect(applied[3]).toBe("#FAF8F0")
  await expect(button(page, "Fix contrast")).toHaveCount(0)
  await button(page, "Unlock color 4").click()
  await page.getByLabel("Palette size").fill("1")
  await button(page, "Generate palette").click()
  await expect(page.getByText("Palette generated.")).toBeVisible()
  expect(requests).toHaveLength(1)
  expect(await swatches(page)).toEqual([legacy.colors[0]])
  await expect(button(page, "Fix contrast")).toHaveCount(0)
  await expect(page.locator(".role-settings")).toContainText("Shade 50 of swatch 1")
  await page.reload()
  await expect(assignment(page)).toHaveValue("auto")
  await expect(page.locator(".contrast-results")).toContainText("Normal text passes AA")
})

test("all 17 templates render readable solid text in both modes", async ({ page }) => {
  await page.goto(designShareUrl({ version: 1, palette: assignColors(legacy) }, url))
  const site = frame(page)
  for (const template of Object.keys(TEMPLATES)) {
    await page.locator("#design-template").selectOption(template)
    await site.locator('main[data-template="' + template + '"]').waitFor()
    for (const dark of [false, true]) {
      await site.locator("#preview-dark-mode").setChecked(dark)
      await expect(site.locator("html")).toHaveCSS("color-scheme", dark ? "dark" : "light")
      const pairs = await site.locator("body").evaluate(body => {
        const hex = value => "#" + value.match(/\d+/g).map(channel => Number(channel).toString(16).padStart(2, "0")).join("")
        const results = []
        for (const node of body.querySelectorAll("h1,h2,h3,p,a,.button,.control,label,span,summary,th,td,li,strong")) {
          if (!node.getClientRects().length || !node.textContent.trim() && !node.placeholder) continue
          let solid = node
          while (getComputedStyle(solid).backgroundColor === "rgba(0, 0, 0, 0)") solid = solid.parentElement
          const fill = hex(getComputedStyle(solid).backgroundColor)
          results.push([node.textContent || node.placeholder, hex(getComputedStyle(node).color), fill])
          if (node.placeholder) results.push([node.placeholder, hex(getComputedStyle(node, "::placeholder").color), fill])
        }
        return results
      })
      expect(pairs.length).toBeGreaterThan(5)
      const failures = pairs.filter(([, ink, fill]) => contrastRatio(ink, fill) < 4.5)
      expect(failures, template + (dark ? " dark" : " light")).toEqual([])
    }
  }
})

test("the notice, repair, checks and role picker fit a narrow touch screen and support keyboard navigation", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 640 }, hasTouch: true, colorScheme: "dark" })
  await page.goto(shareUrl(legacy, url))
  await page.getByRole("link", { name: "Review fixes" }).tap()
  await expect(button(page, "Contrast checks")).toBeFocused()
  await expect(button(page, "Contrast checks")).toHaveAttribute("aria-expanded", "true")
  await button(page, "Contrast checks").press("Enter")
  await expect(button(page, "Contrast checks")).toHaveAttribute("aria-expanded", "false")
  await button(page, "Contrast checks").press("Enter")
  const table = page.getByRole("table", { name: "Website contrast by theme" })
  await expect(table).toContainText("1.53:1")
  await expect(table.locator('[data-passes="false"]').first()).toBeVisible()
  await button(page, "Fix contrast").tap()
  await expect(table.locator('[data-passes="false"]')).toHaveCount(0)
  await button(page, "Reset to Auto").tap()
  await expect(assignment(page)).toHaveValue("auto")
  await page.locator("#role-text").focus()
  await page.keyboard.press("ArrowDown")
  await expect(assignment(page)).toHaveValue("manual")
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.close()
})
