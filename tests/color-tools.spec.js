import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { strFromU8, unzipSync } from "fflate"
import { contrastRatio } from "../src/lib/preview.js"
import { shareUrl } from "../src/lib/snapshots.js"
import { simulateVision } from "../src/lib/vision.js"

const url = process.env.PREVIEW_TEST_URL ?? "http://127.0.0.1:4174/"
const tab = (page, name) => page.getByRole("tab", { name, exact: true })
const button = (page, name) => page.getByRole("button", { name, exact: true })
const radio = (page, name) => page.getByRole("radio", { name, exact: true })
const number = (page, name) => page.getByRole("spinbutton", { name, exact: true })
const readClipboard = async page => (await page.evaluate(() => navigator.clipboard.readText())).replaceAll("\r\n", "\n")
const snapshot = {
  seed: "#797951", harmony: "analogic",
  colors: ["#797951", "#FFFFFF", "#7A7A37", "#FF0000", "#000000"],
  locks: [false, true, false, false, false],
  roles: { text: 0, background: 1, surface: 2, accent: 3 },
}

async function checkGradientCopy(page) {
  await button(page, "Copy CSS").click()
  await expect(page.getByText("Gradient CSS copied.")).toBeVisible()
  const css = await readClipboard(page)
  const rendered = await page.locator(".gradient-preview").evaluate((preview, css) => {
    const probe = document.createElement("div")
    probe.style.cssText = css
    return [probe.style.background, preview.style.background]
  }, css)
  expect(rendered[0]).toBeTruthy()
  expect(rendered[0]).toBe(rendered[1])
  expect(await page.locator(".gradient-code code").textContent()).toBe(css)
  return css
}

test("shade steps copy exact colors, export complete scales and add locked swatches", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await page.goto(url + "#color-tools")
  await expect(tab(page, "Shades")).toBeInViewport()
  const source = page.locator("#shade-source")
  await source.selectOption("3")
  await expect(page.locator(".shade")).toHaveCount(11)
  await button(page, "Copy shade 500 Base #EAEFE1").press("Enter")
  await expect.poll(() => readClipboard(page)).toBe("#EAEFE1")
  await button(page, "Copy scale CSS").click()
  await expect(page.getByText("Shade scale CSS copied.")).toBeVisible()
  const css = await readClipboard(page)
  expect(css).toContain("--color-4-500: #EAEFE1;")
  expect(css.match(/--color-/g)).toHaveLength(11)

  for (const [label, filename] of [
    ["Download this scale as CSS", "color-4-shades.css"],
    ["Download all scales as CSS", "palette-shades.css"],
    ["Download Tailwind v4 theme", "palette-shades-tailwind.css"],
    ["Download all scales as JSON", "palette-shades.json"],
  ]) {
    await button(page, "Export scales").click()
    const pending = page.waitForEvent("download")
    await page.getByRole("menuitem", { name: label, exact: true }).click()
    const download = await pending
    expect(download.suggestedFilename()).toBe(filename)
    const contents = await readFile(await download.path(), "utf8")
    if (filename === "color-4-shades.css") expect(contents).toBe(css)
    else if (filename.endsWith(".json")) {
      const scales = JSON.parse(contents)
      expect(Object.keys(scales)).toHaveLength(5)
      expect(scales["color-4"]["500"]).toBe("#EAEFE1")
    } else {
      expect(contents.match(/--color-/g)).toHaveLength(55)
      expect(contents.startsWith(filename.includes("tailwind") ? "@theme {" : ":root {")).toBe(true)
    }
  }

  const first = await page.locator(".shade .hex").first().textContent()
  await button(page, "Add shade to palette").click()
  await expect(page.getByRole("menuitem", { name: /500.*In palette/ })).toBeDisabled()
  await page.getByRole("menuitem", { name: new RegExp("^50\\s*" + first) }).click()
  await expect(button(page, "Copy color 6: " + first)).toBeVisible()
  await expect(button(page, "Unlock color 6")).toBeVisible()
  await page.reload()
  await expect(source).toHaveValue("3")
  await expect(button(page, "Copy color 6: " + first)).toBeVisible()
})

test("gradient controls support mouse, keyboard, valid CSS and a clean reset", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await page.goto(url)
  await tab(page, "Shades").press("ArrowRight")
  await expect(tab(page, "Gradients")).toHaveAttribute("aria-selected", "true")
  const input = page.locator("#stop-hex")
  await input.fill("invalid")
  await input.press("Enter")
  await expect(input).toHaveAttribute("aria-invalid", "true")
  await button(page, "Reset gradient").click()
  await expect(input).toHaveAttribute("aria-invalid", "false")
  await expect(input).toHaveValue("#17362C")
  await input.fill("#c4f")
  await input.press("Enter")
  await expect(input).toHaveValue("#CC44FF")
  await expect(page.locator("#stop-source")).toHaveValue("custom")
  await number(page, "Angle value").fill("63")
  await page.getByRole("slider", { name: "Stop 1 position" }).press("Shift+ArrowRight")
  await expect(number(page, "Position value")).toHaveValue("10")
  expect(await checkGradientCopy(page)).toContain("linear-gradient(63deg, #CC44FF 10%")

  await radio(page, "Radial").click()
  const center = page.getByRole("button", { name: /^Radial center/ })
  await center.press("Shift+ArrowUp")
  await number(page, "Center X").fill("28")
  expect(await checkGradientCopy(page)).toContain("radial-gradient(circle at 28% 40%")
  await radio(page, "Mesh").click()
  const point = page.getByRole("button", { name: /^Mesh point 1,/ })
  await point.scrollIntoViewIfNeeded()
  const stage = await page.locator(".gradient-stage").boundingBox()
  const bounds = await point.boundingBox()
  const x = bounds.x + bounds.width / 2
  const y = bounds.y + bounds.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + stage.width * 0.15, y + stage.height * 0.1, { steps: 5 })
  await page.mouse.up()
  await expect(number(page, "Point X")).toHaveValue("31")
  await expect(number(page, "Point Y")).toHaveValue("32")
  await number(page, "Spread value").fill("100")
  const css = await checkGradientCopy(page)
  expect(css.match(/radial-gradient/g)).toHaveLength(5)
  expect(css).toContain("ellipse 100% 100% at 31% 32%, #CC44FF")
  await button(page, "Hide handles").click()
  await expect(point).toBeHidden()
  await button(page, "Show handles").click()
  await expect(point).toBeVisible()

  const stops = page.getByRole("group", { name: "Color stops" }).getByRole("button")
  await button(page, "Add stop").click()
  await expect(stops).toHaveCount(6)
  await expect(stops.last()).toBeFocused()
  await page.locator("#stop-source").selectOption("1")
  await expect(input).toHaveValue("#24674E")
  for (let i = 0; i < 4; i++) await button(page, "Remove stop").click()
  await expect(stops).toHaveCount(2)
  await expect(button(page, "Remove stop")).toBeDisabled()
  await button(page, "Reset gradient").click()
  await expect(stops).toHaveCount(5)
  await expect(radio(page, "Linear")).toBeChecked()
  await expect(number(page, "Angle value")).toHaveValue("120")
})

test("blocked clipboard leaves a selectable fallback and editing clears stale CSS", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: undefined }))
  await page.goto(url)
  await button(page, "Copy scale CSS").click()
  const fallback = page.locator("#tools-manual-copy")
  await expect(fallback).toHaveValue(/--color-2-500: #24674E;/)
  await fallback.focus()
  expect(await fallback.evaluate(el => el.selectionEnd - el.selectionStart === el.value.length)).toBe(true)
  await tab(page, "Gradients").click()
  await expect(fallback).toHaveCount(0)
  await button(page, "Copy CSS").click()
  await expect(fallback).toHaveValue(/^background: linear-gradient/)
  await radio(page, "Radial").click()
  await expect(fallback).toHaveCount(0)
})

test("WCAG checks distinguish rounded boundaries and AA fixes never edit locked swatches", async ({ page }) => {
  await page.goto(shareUrl(snapshot, url))
  await button(page, "Review AA fixes").click()
  await expect(tab(page, "Accessibility")).toBeFocused()
  const ratio = page.locator(".contrast-metrics strong")
  const rows = page.getByRole("table", { name: "WCAG 2.2 text contrast" }).locator("tbody tr")
  const fixes = page.getByRole("button", { name: /^Apply AA fix/ })
  await expect(ratio).toHaveText("<4.50:1")
  await expect(rows.nth(0).getByRole("cell").first()).toContainText("Fail")
  await expect(rows.nth(1).getByRole("cell").first()).toContainText("Pass")
  await expect(fixes).toHaveCount(1)
  await page.locator("#check-foreground").selectOption("2")
  await expect(ratio).toHaveText("4.50:1")
  await expect(rows.nth(0).getByRole("cell").first()).toContainText("Pass")
  await expect(rows.nth(0).getByRole("cell").last()).toContainText("Fail")
  await expect(fixes).toHaveCount(0)
  await page.locator("#check-foreground").selectOption("4")
  await expect(ratio).toHaveText("21.00:1")
  await expect(rows.getByText(/Fail/)).toHaveCount(0)
  await page.locator("#check-foreground").selectOption("1")
  await expect(ratio).toHaveText("1.00:1")
  await expect(fixes).toHaveCount(0)
  await expect(page.getByText(/same color source/)).toBeVisible()
  await page.locator("#check-foreground").selectOption("text")
  await button(page, "Lock color 1").click()
  await expect(fixes).toHaveCount(0)
  await expect(page.getByText(/Text uses locked color 1/)).toBeVisible()
  await button(page, "Unlock color 1").click()
  await expect(fixes).toHaveAccessibleName(/^Apply AA fix to Text/)
  await fixes.press("Enter")
  await expect(page.locator(".contrast-details")).toBeFocused()
  await expect(fixes).toHaveCount(0)
  const updated = await page.locator(".swatch .hex").allTextContents()
  expect(contrastRatio(updated[0], updated[1])).toBeGreaterThanOrEqual(4.5)
  expect(updated.slice(1)).toEqual(snapshot.colors.slice(1))
  await expect(button(page, "Unlock color 2")).toBeVisible()
  await expect(page.locator("#role-text")).toHaveValue("0")
  await expect(page.locator(".contrast-results")).toContainText("Normal text passes AA")
  await page.reload()
  await expect(tab(page, "Accessibility")).toHaveAttribute("aria-selected", "true")
  await expect(button(page, "Copy color 1: " + updated[0])).toBeVisible()
})

test("preview theme fixes change only that mode and survive a local reload", async ({ page }) => {
  await page.goto(url)
  await page.locator("#role-mode").selectOption("dark")
  await page.locator("#role-text").fill("#aaaabb")
  await page.locator("#role-background").fill("#abaabb")
  const original = await page.locator(".swatch .hex").allTextContents()
  await button(page, "Review AA fixes").click()
  await expect(page.getByRole("combobox", { name: "Website color mode" })).toHaveValue("dark")
  await page.getByRole("button", { name: /^Apply AA fix to Text/ }).click()
  const newText = await page.locator("#role-text").inputValue()
  expect(contrastRatio(newText, "#ABAABB")).toBeGreaterThanOrEqual(4.5)
  expect(await page.locator(".swatch .hex").allTextContents()).toEqual(original)
  await page.reload()
  await expect(page.locator("#role-text")).toHaveValue(newText)
  await expect(page.locator("#role-background")).toHaveValue("#abaabb")
  const site = page.locator("#website-viewport iframe").contentFrame()
  await site.getByRole("checkbox", { name: "Dark mode" }).uncheck()
  await expect(page.locator(".contrast-metrics .hex")).toHaveText("#17362C on #FAF8F0")
  await expect(page.locator(".contrast-settings legend")).toHaveText("Text contrast (light mode)")
})

test("vision simulations update both previews without changing contrast, shares, or exported colors", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await page.goto(shareUrl(snapshot, url))
  await page.locator("#design-viewport").selectOption("1080p")
  await tab(page, "Accessibility").click()
  const viewport = page.locator("#website-viewport iframe")
  const accent = frame => frame.contentFrame().locator("html").evaluate(el => getComputedStyle(el).getPropertyValue("--site-accent").trim())
  for (const mode of ["Protanopia", "Deuteranopia", "Tritanopia", "Grayscale"]) {
    await radio(page, mode).click()
    await expect.poll(() => accent(viewport)).toBe(simulateVision("#FF0000", mode.toLowerCase()))
    await expect(page.locator(".contrast-metrics strong")).toHaveText("<4.50:1")
    await expect(button(page, "Copy color 4: #FF0000")).toBeVisible()
  }
  await expect(viewport).toHaveAttribute("width", "1920")
  await expect(viewport).toHaveAttribute("height", "1080")
  await button(page, "Fullscreen").click()
  await expect.poll(() => accent(page.getByRole("dialog").locator("iframe"))).toBe("#7F7F7F")
  await button(page, "Close fullscreen preview").click()
  await button(page, "Export design").click()
  const pending = page.waitForEvent("download")
  await page.getByRole("menuitem", { name: "Download website ZIP" }).click()
  const files = unzipSync(await readFile(await (await pending).path()))
  expect(strFromU8(files["styles.css"])).toContain("--site-accent: #FF0000;")
  expect(JSON.parse(strFromU8(files["design.json"])).palette).toEqual(snapshot)
  await button(page, "Copy preview link").click()
  await expect(page.getByText("Preview link copied.")).toBeVisible()
  const link = await readClipboard(page)
  expect(link).not.toContain("grayscale")
  await button(page, "Show original colors").click()
  await expect.poll(() => accent(viewport)).toBe("#FF0000")
  await expect(radio(page, "Original colors")).toBeChecked()
  await page.goto(link)
  await expect(page.locator("#design-viewport")).toHaveValue("1080p")
  await expect.poll(() => accent(viewport)).toBe("#FF0000")
})

test("session restore keeps linked and custom stops, direct swatch checks and color vision", async ({ page }) => {
  await page.goto(url)
  await page.locator("#shade-source").selectOption("3")
  await tab(page, "Gradients").click()
  await radio(page, "Mesh").click()
  await number(page, "Point X").fill("83")
  const stop2 = page.getByRole("button", { name: /^Select stop 2,/ })
  const stop3 = page.getByRole("button", { name: /^Select stop 3,/ })
  await stop3.click()
  await page.locator("#stop-hex").fill("#BADA55")
  await page.locator("#stop-hex").press("Enter")
  await button(page, "Edit color 2").click()
  await page.getByLabel("Hex for color 2").fill("#CCDDFF")
  await button(page, "Save color 2").click()
  await expect(stop2).toHaveAccessibleName("Select stop 2, #CCDDFF")

  await tab(page, "Accessibility").click()
  await page.locator("#check-foreground").selectOption("1")
  await page.locator("#check-background").selectOption("3")
  await button(page, "Swap contrast colors").click()
  await radio(page, "Tritanopia").click()
  await button(page, "Delete color 1").click()
  await expect(page.locator("#check-foreground")).toHaveValue("2")
  await expect(page.locator("#check-background")).toHaveValue("0")
  await page.reload()
  await expect(tab(page, "Accessibility")).toHaveAttribute("aria-selected", "true")
  await expect(radio(page, "Tritanopia")).toBeChecked()
  await expect(page.locator("#contrast-foreground")).toHaveValue("2")
  await expect(page.locator("#contrast-background")).toHaveValue("0")
  await button(page, "Saved sessions").click()
  await button(page, "New session").click()
  await expect(tab(page, "Shades")).toHaveAttribute("aria-selected", "true")
  await expect(page.locator(".simulation-notice")).toHaveCount(0)
  await button(page, "Saved sessions").click()
  await button(page, "Restore session 1").click()
  await expect(radio(page, "Tritanopia")).toBeChecked()
  await tab(page, "Shades").click()
  await expect(page.locator("#shade-source")).toHaveValue("2")
  await tab(page, "Gradients").click()
  await expect(radio(page, "Mesh")).toBeChecked()
  await expect(stop3).toHaveAttribute("aria-pressed", "true")
  await expect(page.locator("#stop-hex")).toHaveValue("#BADA55")
  await stop2.click()
  await expect(page.locator("#stop-source")).toHaveValue("0")
  await expect(page.locator("#stop-hex")).toHaveValue("#CCDDFF")
  await button(page, "Select stop 1, #17362C").click()
  await expect(number(page, "Point X")).toHaveValue("83")
  await expect(page.locator("#stop-source")).toHaveValue("custom")
})

test("the tools fit small screens with one or one hundred colors", async ({ page }) => {
  for (const count of [1, 100]) {
    const palette = {
      ...snapshot, locks: Array(count).fill(false),
      colors: Array.from({ length: count }, (_, i) => "#" + (0x123400 + i).toString(16)),
      roles: { text: 0, background: count - 1, surface: 0, accent: count - 1 },
    }
    await page.goto(shareUrl(palette, url))
    await expect(page.locator("#shade-source")).toHaveValue(String(count - 1))
    for (const name of ["Shades", "Gradients", "Accessibility"]) {
      await tab(page, name).click()
      if (name === "Gradients") {
        await radio(page, "Mesh").click()
        await page.locator(".gradient-code summary").click()
        await expect(page.locator(".gradient-code code")).not.toContainText("undefined")
      }
      for (const width of [320, 375, 390, 768, 820, 1024, 1440]) {
        await page.setViewportSize({ width, height: 800 })
        const fits = await page.locator("#color-tools").evaluate(el => ({
          page: document.documentElement.scrollWidth <= innerWidth,
          tools: el.scrollWidth <= el.clientWidth,
          focusable: [...el.querySelectorAll("button, input, select")].every(control => {
            const rect = control.getBoundingClientRect()
            return rect.left >= 0 && rect.right <= innerWidth
          }),
        }))
        expect(fits, name + " at " + width + " px").toEqual({ page: true, tools: true, focusable: true })
      }
    }
  }
})

test.describe("touch controls", () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true, colorScheme: "dark" })

  test("a touch drag repositions a mesh point without scrolling the editor", async ({ page, context, browserName }) => {
    test.skip(browserName !== "chromium", "Touch drag uses the Chromium DevTools protocol")
    await page.goto(url + "#color-tools")
    await tab(page, "Gradients").tap()
    await radio(page, "Mesh").tap()
    const point = page.getByRole("button", { name: /^Mesh point 1,/ })
    const stage = await page.locator(".gradient-stage").boundingBox()
    const { x, y, width, height } = await point.boundingBox()
    const before = await page.evaluate(() => scrollY)
    const client = await context.newCDPSession(page)
    const touch = (type, touchPoints) => client.send("Input.dispatchTouchEvent", { type, touchPoints })
    const start = { x: x + width / 2, y: y + height / 2 }
    await touch("touchStart", [start])
    for (let step = 1; step <= 5; step++) {
      await touch("touchMove", [{ x: start.x + step * stage.width * 0.05, y: start.y + step * stage.height * 0.06 }])
    }
    await touch("touchEnd", [])
    await expect(number(page, "Point X")).toHaveValue("41")
    await expect(number(page, "Point Y")).toHaveValue("52")
    expect(await page.evaluate(() => scrollY)).toBe(before)
    await button(page, "Add stop").tap()
    await expect(page.getByRole("button", { name: /^Mesh point 6,/ })).toBeVisible()
    await button(page, "Remove stop").tap()
    await expect(page.getByRole("button", { name: /^Mesh point 6,/ })).toHaveCount(0)
  })
})

test("rapid drags commit the release position once and clicks still select stops", async ({ page }) => {
  await page.goto(url + "#color-tools")
  await tab(page, "Gradients").click()
  const angle = page.getByRole("slider", { name: "Angle", exact: true })
  const range = await angle.boundingBox()
  await page.mouse.move(range.x + range.width / 3, range.y + range.height / 2)
  await page.mouse.down()
  await page.mouse.move(range.x + range.width * 0.75, range.y + range.height / 2, { steps: 4 })
  await page.mouse.up()
  const degrees = await angle.inputValue()
  expect(Number(degrees)).toBeGreaterThan(250)
  await radio(page, "Mesh").click()
  await page.getByLabel("Apply gradient to").selectOption("cards")
  const card = page.locator("#website-viewport iframe").contentFrame().locator("article.panel").first()
  const image = locator => locator.evaluate(el => getComputedStyle(el).backgroundImage)
  const first = page.getByRole("button", { name: /^Mesh point 1,/ })
  const second = page.getByRole("button", { name: /^Mesh point 2,/ })
  await second.click()
  await expect(page.locator("#stop-source")).toHaveValue("1")
  await first.press("Enter")
  await expect(page.locator("#stop-source")).toHaveValue("0")

  await page.evaluate(() => {
    const write = Storage.prototype.setItem
    window.commits = []
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith("chroma-session-v1:")) window.commits.push(JSON.parse(value).tools.gradient.stops[0])
      write.call(this, key, value)
    }
  })
  const stage = await page.locator(".gradient-stage").boundingBox()
  for (const [index, steps] of [1, 2, 8].entries()) {
    const { x, y, width, height } = await first.boundingBox()
    const destination = index % 2 ? { x: 16, y: 22 } : { x: 37, y: 47 }
    await page.mouse.move(x + width / 2, y + height / 2)
    await page.mouse.down()
    await page.mouse.move(stage.x + stage.width * destination.x / 100, stage.y + stage.height * destination.y / 100, { steps })
    if (steps === 8) {
      await expect.poll(() => image(card)).toContain(`at ${destination.x}% ${destination.y}%`)
      expect(await image(card)).toBe(await image(page.locator(".gradient-preview")))
      expect(await page.evaluate(() => window.commits)).toHaveLength(index)
    }
    await page.mouse.up()
    await expect.poll(() => page.evaluate(() => window.commits.length)).toBe(index + 1)
    expect(await page.evaluate(() => window.commits.at(-1))).toMatchObject(destination)
  }
  await page.reload()
  await expect(number(page, "Point X")).toHaveValue("37")
  await expect(number(page, "Point Y")).toHaveValue("47")
  await radio(page, "Linear").click()
  await expect(angle).toHaveValue(degrees)
})
