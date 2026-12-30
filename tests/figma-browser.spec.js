import { expect, test } from "@playwright/test"
import { readFile } from "node:fs/promises"
import { strFromU8, unzipSync } from "fflate"
import { parseDesignJson } from "../src/design/contract.js"
import { designToFigma } from "../figma-plugin/model.js"

const url = process.env.PREVIEW_TEST_URL ?? "http://127.0.0.1:4174/"
const button = (page, name) => page.getByRole("button", { name, exact: true })

async function download(page, element, expectedName) {
  const pending = page.waitForEvent("download")
  await element.click()
  const item = await pending
  expect(item.suggestedFilename()).toBe(expectedName)
  return readFile(await item.path())
}

async function image(page) {
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas")
    canvas.width = 300
    canvas.height = 180
    const ctx = canvas.getContext("2d")
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = "#" + ((i + 1) * 857843 % 0x1000000).toString(16).padStart(6, "0")
      ctx.fillRect((i % 30) * 10, Math.floor(i / 30) * 6, 10, 6)
    }
    return canvas.toDataURL().split(",")[1]
  })
  return { name: "tiles.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") }
}

async function pluginUI(page) {
  const plugin = unzipSync(await download(page, page.getByRole("link", { name: "Download Figma plugin" }), "figma-plugin.zip"))
  expect(Object.keys(plugin).sort()).toEqual(["main.js", "manifest.json", "ui.html"])
  const manifest = JSON.parse(strFromU8(plugin["manifest.json"]))
  expect(manifest).toMatchObject({ main: "main.js", ui: "ui.html", editorType: ["figma"], networkAccess: { allowedDomains: ["none"] } })
  const shell = await page.context().newPage()
  await shell.setContent('<iframe title="plugin" style="width:420px;height:430px"></iframe>')
  await shell.evaluate(html => {
    window.addEventListener("message", event => { window.result = event.data.pluginMessage })
    document.querySelector("iframe").srcdoc = html
  }, strFromU8(plugin[manifest.ui]))
  const frame = shell.frameLocator("iframe")
  await expect(button(frame, "Create editable design")).toBeVisible()
  return { shell, frame }
}

test("the downloadable plugin accepts the JSON from both export routes and converts local uploads to PNG", async ({ page }) => {
  await page.goto(url + "#website-customizer")
  await page.locator("#design-template").selectOption("travel")
  await page.locator("#design-viewport").selectOption("1080p")
  await page.locator("#website-siteName").fill("Summer & Snow")
  await page.getByRole("tab", { name: "Media" }).click()
  const upload = await image(page)
  await page.getByLabel("Choose logo").setInputFiles(upload)
  await page.getByLabel("Choose hero image").setInputFiles(upload)
  await expect(button(page, "Remove uploaded logo")).toBeVisible()
  await expect(button(page, "Remove uploaded hero image")).toBeVisible()
  await button(page, "Export design").click()
  const site = unzipSync(await download(page, page.getByRole("menuitem", { name: "Download website ZIP" }), "travel-website.zip"))
  await button(page, "Export design").click()
  await page.getByRole("menuitem", { name: "Export to Figma…" }).click()
  await expect(page.getByRole("dialog")).toContainText("JSON includes your uploaded images")
  const raw = await download(page, button(page, "Download Design JSON"), "design.json")
  expect(raw.toString()).toBe(strFromU8(site["design.json"]))
  expect(raw.length).toBeGreaterThan(8192)
  const design = parseDesignJson(raw.toString())
  expect(design.media.logoUpload).toMatch(/^data:image\/(webp|png);/)
  expect(designToFigma(design).width).toBe(1920)
  const { shell, frame } = await pluginUI(page)
  const input = frame.getByLabel("Design JSON file")
  await input.setInputFiles({ name: "design.json", mimeType: "application/json", buffer: raw })
  await expect(frame.getByLabel("Or paste design JSON")).toHaveValue(raw.toString())
  await button(frame, "Create editable design").click()
  await shell.waitForFunction(() => window.result?.type === "import")
  const result = await shell.evaluate(() => ({
    json: window.result.json, logo: [...window.result.images.logo.slice(0, 8)], hero: [...window.result.images.hero.slice(0, 8)],
  }))
  expect(result.json).toBe(raw.toString())
  const signature = [137, 80, 78, 71, 13, 10, 26, 10]
  expect(result.logo).toEqual(signature)
  expect(result.hero).toEqual(signature)
  await shell.evaluate(() => document.querySelector("iframe").contentWindow.postMessage({ pluginMessage: {
    type: "imported", name: "Summer & Snow", substitutions: ["heading · Georgia 700 → Inter Bold"],
  } }, "*"))
  await expect(frame.getByRole("status")).toContainText("Summer & Snow created")
  await expect(frame.getByRole("status")).toContainText("Inter Bold")
  await shell.close()
  await page.getByRole("tab", { name: "Brand kit" }).click()
  await expect(page.locator(".brand-sheet img")).toBeVisible()
  await button(page, "Close design system").click()
  await expect(button(page, "Export design")).toBeFocused()
  await expect(page.getByLabel("Choose logo")).toBeAttached()
})

test("plugin validation rejects invalid or oversized input before any document message and allows pasted JSON", async ({ page }) => {
  await page.goto(url)
  await button(page, "Design system").click()
  await page.getByRole("tab", { name: "Figma" }).click()
  const raw = await download(page, button(page, "Download Design JSON"), "design.json")
  const { shell, frame } = await pluginUI(page)
  const input = frame.getByLabel("Design JSON file")
  const textarea = frame.getByLabel("Or paste design JSON")
  await input.setInputFiles({ name: "large.json", mimeType: "application/json", buffer: Buffer.alloc(180000) })
  await expect(frame.getByRole("status")).toContainText("smaller")
  await input.setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from("{}") })
  await expect(frame.getByRole("status")).toContainText("version")
  await expect(textarea).toHaveValue("")
  await textarea.fill(JSON.stringify({ ...JSON.parse(raw.toString()), media: { logoUpload: "https://example.org/logo.png" } }))
  await button(frame, "Create editable design").click()
  await expect(frame.getByRole("status")).toContainText("Invalid website image")
  expect(await shell.evaluate(() => window.result)).toBeUndefined()
  await textarea.fill(raw.toString())
  await button(frame, "Create editable design").click()
  await expect(button(frame, "Create editable design")).toBeDisabled()
  await expect.poll(() => shell.evaluate(() => window.result)).toEqual({ type: "import", json: raw.toString(), images: {} })
  await shell.evaluate(() => document.querySelector("iframe").contentWindow.postMessage({ pluginMessage: {
    type: "error", message: "Font unavailable",
  } }, "*"))
  await expect(button(frame, "Create editable design")).toBeEnabled()
  await expect(frame.getByRole("status")).toHaveText("Font unavailable")
  await shell.close()
})
