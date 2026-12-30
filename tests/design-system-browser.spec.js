import { createHash } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { resolve } from "node:path"
import { expect, test } from "@playwright/test"
import { build } from "esbuild"
import { strFromU8, unzlibSync, unzipSync } from "fflate"
import { compile } from "tailwindcss"
import { parseDesignJson } from "../src/design/contract.js"
import { designShareUrl } from "../src/design/sharing.js"
import { designSystem } from "../src/design/system.js"
import { assignColors } from "../src/lib/assignment.js"
import { defaultGradient } from "../src/lib/gradients.js"

const url = process.env.PREVIEW_TEST_URL ?? "http://127.0.0.1:4174/"
const byName = (parent, name, role = "button") => parent.getByRole(role, { name, exact: true })
const dialog = page => byName(page, "Design system", "dialog")
const tab = (page, name) => byName(dialog(page), name, "tab")
const open = page => byName(page, "Design system").click()
const asText = archive => Object.fromEntries(Object.entries(archive).filter(([name]) => !name.includes("/"))
  .map(([name, contents]) => [name, strFromU8(contents)]))
const rgb = hex => "rgb(" + [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16)).join(", ") + ")"

function fixture(colors = ["#206342", "#092410", "#EEF9FE", "#C19360", "#278594"]) {
  return {
    version: 1, initialMode: "dark", template: "cafe", viewport: "tablet",
    palette: assignColors({ colors, seed: colors[0], harmony: "analogic", locks: colors.map((_, i) => i === 0) }),
    content: { siteName: "Fern & Olive", heading: "Make a little time for lunch." },
    typography: { heading: { font: "serif", weight: 700, scale: "generous" } },
    appearance: { radius: 20, shadows: true, spacing: "compact" },
    elementColors: { button: 0, card: "#B0E8CB", buttonText: "#FFFFFF" },
  }
}

async function download(page, name, fileName, role = "button") {
  const pending = page.waitForEvent("download")
  await byName(page, name, role).click()
  const item = await pending
  expect(item.suggestedFilename()).toBe(fileName)
  return readFile(await item.path())
}

async function clipboard(page, blocked = false) {
  await page.evaluate(blocked => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true, value: { writeText: async value => {
        if (blocked) throw new Error("Blocked")
        window.copied = value
      } },
    })
  }, blocked)
}

async function copyFile(page, path) {
  await dialog(page).getByLabel("Code format").selectOption(path)
  await byName(page, "Copy code").click()
  return page.evaluate(() => window.copied)
}

test("design tokens update after edits, restore on reload and leave template interactions alone", async ({ page }) => {
  await page.goto(url)
  await clipboard(page)
  await byName(page, "Edit color 2").click()
  await page.getByLabel("Hex for color 2").fill("#0561A4")
  await byName(page, "Save color 2").click()
  const site = page.locator("#website-viewport iframe").contentFrame()
  await site.locator("#signup-email").fill("draft@example.org")
  await site.locator("#preview-dark-mode").check()
  await page.locator("#seed-hex").fill("abcdef")
  const before = await page.evaluate(() => JSON.stringify(localStorage))
  await open(page)
  const model = JSON.parse(await copyFile(page, "tokens.json"))
  expect(model.mode).toBe("dark")
  expect(model.palette[1]).toBe("#0561A4")
  expect(model.seed).toBe("#24674E")
  expect(JSON.stringify(model)).not.toContain("draft@example.org")
  await byName(page, "Light", "radio").click()
  await byName(page, "Copy Primary " + model.themes.light.primary).click()
  expect(await page.evaluate(() => window.copied)).toBe(model.themes.light.primary)
  await tab(page, "Components").click()
  await byName(dialog(page), "Save").click()
  await expect(dialog(page).getByRole("status").filter({ hasText: "Enter a name" })).toBeVisible()
  await dialog(page).getByLabel("Project name").fill("Prototype")
  await byName(dialog(page), "Save").click()
  await expect(dialog(page)).toContainText("Your sample is ready.")
  await page.keyboard.press("Escape")
  await expect(byName(page, "Design system")).toBeFocused()
  expect(await page.evaluate(() => JSON.stringify(localStorage))).toBe(before)
  await expect(site.locator("#signup-email")).toHaveValue("draft@example.org")
  await expect(site.locator("#preview-dark-mode")).toBeChecked()
  await page.reload()
  await clipboard(page)
  await open(page)
  expect(JSON.parse(await copyFile(page, "tokens.json"))).toEqual(model)
})

test("the system ZIP matches copied files and supplies working offline, Tailwind v4 and React examples", async ({ page, browser }, testInfo) => {
  const design = fixture()
  design.content.siteName = "<img src=x onerror=alert(1)>"
  await page.goto(designShareUrl(design, url))
  await clipboard(page)
  await open(page)
  await byName(page, "Light", "radio").click()
  const archive = unzipSync(await download(page, "Download system ZIP", "design-system.zip"))
  const files = asText(archive)
  for (const path of ["design-system.css", "tokens.json", "tailwind.css", "components.jsx"]) {
    expect(files[path]).not.toContain("\r")
    expect(await copyFile(page, path)).toBe(files[path])
  }
  expect(archive["assets/dm-sans-latin-wght-normal.woff2"].length).toBeGreaterThan(1000)
  expect(strFromU8(archive["assets/DM-Sans-OFL.txt"])).toContain("SIL OPEN FONT LICENSE")
  const model = JSON.parse(files["tokens.json"])
  expect(model).toEqual({ ...designSystem(design), mode: "light" })
  for (const [name, text] of Object.entries(files)) {
    if (name !== "tokens.json") expect(text).not.toContain("onerror=")
  }
  const sample = await browser.newPage({ offline: true })
  const css = files["design-system.css"]
  await sample.setContent(files["index.html"].replace('<link rel="stylesheet" href="design-system.css">', "<style>" + css + "</style>"))
  for (const theme of ["light", "dark"]) {
    const section = sample.locator('[data-ds-theme="' + theme + '"]')
    await expect(section).toHaveCSS("background-color", rgb(model.themes[theme].background))
    await expect(section.locator(".ds-card")).toHaveCSS("border-radius", "20px")
    await expect(section.locator("input")).toHaveCSS("border-radius", "12px")
    await expect(section.locator(".ds-button").first()).toHaveCSS("background-color", rgb(design.palette.colors[0]))
    await expect(section.locator(".ds-notice").first()).toHaveCSS("color", rgb(model.themes[theme]["on-success"]))
  }
  const compiler = await compile(files["tailwind.css"] + "\n@tailwind utilities;", {
    loadStylesheet: async id => {
      expect(id).toBe("./design-system.css")
      return { path: id, base: "", content: css }
    },
  })
  const utilities = ["bg-primary", "text-on-primary", "rounded-card", "p-panel", "font-heading", "text-section", "shadow-card"]
  const title = ["bg-hero-background", "text-heading", "text-hero"]
  const generated = compiler.build([...utilities, ...title, "text-hero-mobile"])
  await sample.setContent(`<style>${generated}</style><main class="${utilities.join(" ")}">Sample</main>
    <h1 class="${title.join(" ")}">Title</h1><h2 class="text-hero-mobile">Mobile</h2>`)
  await expect(sample.locator("h1")).toHaveCSS("color", rgb(model.themes.light.heading))
  await expect(sample.locator("h1")).toHaveCSS("background-color", rgb(model.themes.light.hero))
  await expect(sample.locator("h1")).toHaveCSS("font-size", "64px")
  await expect(sample.locator("h2")).toHaveCSS("font-size", "46px")
  const node = sample.locator("main")
  for (const mode of ["light", "dark"]) {
    await node.evaluate((el, value) => el.dataset.dsTheme = value, mode)
    await expect(node).toHaveCSS("color", rgb(model.themes[mode]["on-primary"]))
    await expect(node).toHaveCSS("background-color", rgb(model.themes[mode].primary))
    await expect(node).toHaveCSS("font-family", "Georgia, serif")
    await expect(node).toHaveCSS("font-size", "36px")
    await expect(node).toHaveCSS("border-radius", "20px")
    await expect(node).toHaveCSS("padding", "15px")
    await expect(node).not.toHaveCSS("box-shadow", "none")
  }
  const folder = testInfo.outputPath("system")
  await mkdir(resolve(folder, "assets"), { recursive: true })
  for (const [path, bytes] of Object.entries(archive)) {
    expect(path).toMatch(/^(assets\/)?[a-zA-Z0-9.-]+$/)
    await writeFile(resolve(folder, path), bytes)
  }
  const result = await build({
    stdin: { contents: `
      import React from "react"
      import { Button, Card, Notice, TextField } from "./components.jsx"
      import { createRoot } from "react-dom/client"
      createRoot(document.querySelector("main")).render(<Card>
        <TextField label="Title" /><Button onClick={e => e.currentTarget.textContent = "Done"}>Save</Button>
        <Notice tone="warning">Sample warning</Notice>
      </Card>)`, resolveDir: folder, loader: "jsx" },
    bundle: true, write: false, outdir: "out", nodePaths: [resolve("node_modules")], loader: { ".woff2": "dataurl" },
  })
  const output = ext => result.outputFiles.find(file => file.path.endsWith(ext)).text
  await sample.setContent("<main></main>")
  await sample.addStyleTag({ content: output(".css") })
  await sample.addScriptTag({ content: output(".js") })
  await sample.getByLabel("Title").fill("Something")
  await byName(sample, "Save").click()
  await expect(byName(sample, "Done")).toBeVisible()
  await expect(sample.getByText("Sample warning")).toHaveCSS("color", rgb(model.themes.light["on-warning"]))
  await sample.close()
})

test("gradient effects follow the active placement while code and Figma keep the original theme colors", async ({ page }) => {
  const design = fixture()
  design.typography.body = { font: "mono", weight: 400 }
  design.gradient = { ...defaultGradient(design.palette.colors), target: "cards", enabled: true }
  await page.goto(designShareUrl(design, url))
  await open(page)
  await tab(page, "Components").click()
  await expect(dialog(page).locator(".ds-card")).toHaveCSS("background-image", /linear-gradient/)
  const archive = unzipSync(await download(page, "Download system ZIP", "design-system.zip"))
  expect(archive["assets/DM-Sans-OFL.txt"]).toBeUndefined()
  expect(strFromU8(archive["design-system.css"])).toContain("--ds-card-fill: linear-gradient")
  await tab(page, "Figma").click()
  const raw = await download(page, "Download Design JSON", "design.json")
  expect(parseDesignJson(raw.toString())).toEqual(parseDesignJson(JSON.stringify(design)))
})

test("brand kit PNG and single-page PDF contain the same full-resolution sheet", async ({ page }) => {
  const design = fixture()
  await page.goto(designShareUrl(design, url))
  await byName(page, "Export design").click()
  await byName(page, "Brand kit…", "menuitem").click()
  const png = await download(page, "Download PNG", "brand-kit.png")
  const pdf = await download(page, "Download PDF", "brand-kit.pdf")
  const preview = byName(page, "Brand sheet preview", "region")
  await byName(page, "Enlarge preview").click()
  await expect(preview).toBeFocused()
  await page.keyboard.press("ArrowRight")
  await expect.poll(() => preview.evaluate(el => el.scrollLeft)).toBeGreaterThan(0)
  await byName(page, "Fit sheet").click()
  await expect.poll(() => preview.evaluate(el => el.scrollWidth === el.clientWidth && el.scrollLeft === 0)).toBe(true)
  const image = preview.locator("img")
  const src = await image.getAttribute("src")
  expect(src === "data:image/png;base64," + png.toString("base64")).toBe(true)
  const previewDigest = await image.evaluate(async image => {
    await image.decode()
    const copy = document.createElement("canvas")
    copy.width = image.naturalWidth
    copy.height = image.naturalHeight
    const ctx = copy.getContext("2d")
    ctx.drawImage(image, 0, 0)
    const rgba = ctx.getImageData(0, 0, copy.width, copy.height).data
    const rgb = new Uint8Array(copy.width * copy.height * 3)
    for (let i = 0, j = 0; i < rgba.length; i++) if (i % 4 !== 3) rgb[j++] = rgba[i]
    return [...new Uint8Array(await crypto.subtle.digest("SHA-256", rgb))]
  })
  const w = png.readUInt32BE(16)
  const h = png.readUInt32BE(20)
  expect(w).toBe(2240)
  expect(h).toBeGreaterThan(2000)
  const body = pdf.toString("latin1")
  expect(body.startsWith("%PDF-1.4")).toBe(true)
  expect(body).toContain("/Count 1")
  expect(body).toContain("/Width " + w + " /Height " + h)
  const xref = Number(body.match(/startxref\n(\d+)/)[1])
  expect(body.slice(xref, xref + 4)).toBe("xref")
  const rows = body.slice(xref).split("\n").slice(3, 8)
  for (const [i, line] of rows.entries()) {
    expect(body.slice(Number(line.slice(0, 10)))).toMatch(new RegExp("^" + (i + 1) + " 0 obj"))
  }
  const raw = unzlibSync(pdf.subarray(body.indexOf("stream\n") + 7, body.indexOf("\nendstream")))
  expect(raw.length).toBe(w * h * 3)
  expect([...createHash("sha256").update(raw).digest()]).toEqual(previewDigest)
  for (const [i, color] of design.palette.colors.entries()) {
    const x = Math.round(w * (i + 1) / 6)
    const pos = (510 * w + x) * 3
    expect(Buffer.from(raw.subarray(pos, pos + 3)).toString("hex").toUpperCase()).toBe(color.slice(1))
  }
  await page.keyboard.press("Escape")
  await expect(byName(page, "Export design")).toBeFocused()
})

test("a missing design system module leaves the editor and its current work intact", async ({ page }) => {
  await page.goto(url)
  await page.locator("#design-template").selectOption("travel")
  const module = target => /\/design-system(?:-[-\w]+)?\.jsx?$/.test(target.pathname)
  await page.route(module, route => route.abort())
  await open(page)
  await expect(dialog(page).getByRole("alert")).toContainText("reload the editor")
  await page.keyboard.press("Escape")
  await expect(page.locator("#design-template")).toHaveValue("travel")
  await page.unroute(module)
  await page.reload()
  await open(page)
  await expect(tab(page, "Tokens")).toBeVisible()
  await expect(dialog(page)).toContainText("Travel")
})

test("100 colors, long text, keyboard access and blocked clipboard fit narrow light and dark layouts", async ({ browser }) => {
  const design = fixture(Array.from({ length: 100 }, (_, i) => "#" + (0x156487 + i * 1001).toString(16)))
  design.content.siteName = "W".repeat(60)
  design.content.heading = "長".repeat(120)
  design.content.buttonLabel = "W".repeat(48)
  design.media = { logo: "monogram" }
  const page = await browser.newPage({ hasTouch: true, viewport: { width: 320, height: 640 } })
  await page.goto(designShareUrl(design, url + "#design-system"))
  await clipboard(page, true)
  await byName(page, "Copy code").click()
  const manual = dialog(page).getByLabel("Value to copy")
  await expect(manual).toBeFocused()
  await expect(manual).toHaveValue(/--ds-swatch-100:/)
  await tab(page, "Tokens").press("ArrowRight")
  await expect(tab(page, "Components")).toHaveAttribute("aria-selected", "true")
  await expect(manual).toHaveCount(0)
  for (const [width, height] of [[320, 640], [375, 720], [768, 1024], [844, 390]]) {
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ colorScheme: width % 2 ? "dark" : "light" })
    for (const title of ["Tokens", "Components", "Brand kit", "Figma"]) {
      await tab(page, title).tap()
      if (title === "Brand kit") {
        const sheet = dialog(page).locator(".brand-sheet img")
        await expect(sheet).toBeVisible()
        await expect.poll(() => sheet.evaluate(img => img.naturalHeight)).toBeGreaterThan(3300)
      }
      expect(await dialog(page).evaluate(el => [document.documentElement, el, el.querySelector(".system-scroll")]
        .every(node => node.scrollWidth <= node.clientWidth + 1)), title + " at " + width).toBe(true)
    }
  }
  await page.close()
})
