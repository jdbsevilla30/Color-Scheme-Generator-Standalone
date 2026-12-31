import { expect, test } from "@playwright/test"
import { designShareUrl, readSharedDesign } from "../src/design/sharing.js"
import { defaultGradient } from "../src/lib/gradients.js"
import { resizePalette } from "../src/lib/palette.js"
import { shareUrl } from "../src/lib/snapshots.js"
import { STARTER_PALETTE } from "../src/projects/model.js"

const url = process.env.PREVIEW_TEST_URL ?? "http://127.0.0.1:4174/"
const button = (page, name) => page.getByRole("button", { name, exact: true })
const swatches = page => page.locator(".swatch-footer .hex")
const results = ["#17362C", "#BFC99F", "#3100FF", "#FFBB30", "#D40078"]
const generate = page => button(page, "Generate palette")

test("the static editor explains why cloud projects are unavailable", async ({ page }) => {
  await page.goto(url)
  await button(page, "Projects").click()
  await expect(button(page, "Cloud")).toBeDisabled()
  await expect(page.getByRole("dialog").getByText(/Cloud projects need the live editor/)).toBeVisible()
})

test("generation reserves all locked values before filling available slots", () => {
  for (const locked of [[0], [2], [0, 2]]) {
    const locks = results.map((_, index) => locked.includes(index))
    const previous = { ...STARTER_PALETTE, locks }
    const next = resizePalette(previous, 5, [results[0], ...results])
    expect(new Set(next.colors).size).toBe(5)
    for (const index of locked) expect(next.colors[index]).toBe(previous.colors[index])
    expect(() => resizePalette(previous, 5, results.slice(0, 3))).toThrow(/distinct colors/)
  }
})

test("a short image palette can be retried and fills distinct colors around a lock", async ({ page }) => {
  await page.goto(url)
  await button(page, "Lock color 3").click()
  await button(page, "Import image").click()
  const field = page.getByLabel("Choose image file")
  const apply = button(page, "Fill unlocked slots")
  async function load(colors) {
    const png = await page.evaluate(colors => {
      const canvas = document.createElement("canvas")
      canvas.width = colors.length * 10
      canvas.height = 10
      const ctx = canvas.getContext("2d")
      colors.forEach((color, i) => {
        ctx.fillStyle = color
        ctx.fillRect(i * 10, 0, 10, 10)
      })
      return canvas.toDataURL().split(",")[1]
    }, colors)
    await field.setInputFiles({ name: "foreground.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") })
    await expect(page.locator("#image-name")).toHaveText("foreground.png")
  }
  await load([results[1]])
  await expect(page.getByText("Found 1 color.")).toBeVisible()
  await expect(apply).toBeDisabled()
  await expect(page.getByText(/0 of 4 distinct colors/)).toBeVisible()
  await load(results)
  await apply.click()
  const colors = await swatches(page).allTextContents()
  expect(colors[2]).toBe(results[1])
  expect(new Set(colors)).toEqual(new Set(results))
})

// Ignore aborts on purpose. A stale transport response must be harmless even
// if cancellation arrives after the network has completed.
async function controlledGenerator(page) {
  await page.addInitScript(() => {
    const original = window.fetch
    window.fetch = (request, options) => {
      if (!String(request).includes("thecolorapi.com/scheme")) return original(request, options)
      const mode = new URL(request).searchParams.get("mode")
      return new Promise(resolve => {
        window.answer = values => resolve(values
          ? Response.json({ mode, colors: values.map(value => ({ hex: { value } })) })
          : new Response(null, { status: 503 }))
      })
    }
  })
  await page.goto(url)
}

test("a committed edit wins against both late success and late failure", async ({ page }) => {
  await controlledGenerator(page)
  const input = page.getByLabel("Hex for color 1")
  for (const [color, late] of [["#EEDDAA", results], ["#112255", null]]) {
    await generate(page).click()
    await button(page, "Edit color 1").click()
    await input.fill("xx")
    await input.press("Enter")
    await expect(generate(page)).toHaveAttribute("aria-busy", "true")
    await input.fill(color)
    await input.press("Enter")
    await page.evaluate(values => window.answer(values), late)
    await expect(generate(page)).toHaveAttribute("aria-busy", "false")
    await expect(swatches(page).first()).toHaveText(color)
    await expect(page.locator("#palette-status")).toContainText(color)
    await expect(page.locator(".generator-feedback [role=status]")).toHaveText("")
  }
  await generate(page).click()
  await page.evaluate(values => window.answer(values), results)
  await expect(swatches(page)).toHaveText(results)
})

test("generator feedback, retention and retry stay within reach on small screens", async ({ page }) => {
  await controlledGenerator(page)
  const feedback = page.locator(".generator-feedback [role=status]")
  for (const [width, height] of [[320, 568], [375, 812], [768, 1024], [1280, 800]]) {
    await page.setViewportSize({ width, height })
    const previous = await swatches(page).allTextContents()
    await generate(page).click()
    await expect(feedback).toContainText("Generating")
    await expect(feedback).toBeInViewport({ ratio: 1 })
    await page.evaluate(() => window.answer(null))
    await expect(feedback).toContainText("503")
    await expect(feedback).toBeInViewport({ ratio: 1 })
    await expect(button(page, "Retry")).toBeInViewport({ ratio: 1 })
    await expect(swatches(page)).toHaveText(previous)
    await button(page, "Retry").click()
    await expect(generate(page)).toBeFocused()
    await page.evaluate(values => window.answer(values), results)
    await expect(feedback).toHaveText("Palette generated.")
    await expect(feedback).toBeInViewport({ ratio: 1 })
  }
})

test("keyboard users can skip a long strip or reach every individual action", async ({ page }) => {
  for (const count of [5, 9, 100]) {
    const colors = Array.from({ length: count }, (_, index) => "#" + (0x234560 + index).toString(16))
    await page.goto(shareUrl({ ...STARTER_PALETTE, colors, locks: colors.map(() => false) }, url))
    await expect(swatches(page)).toHaveCount(count)
    if (count > 8) await expect(page.locator("#strip-hint")).toBeVisible()
    for (const [steps, heading] of [[1, "#tools-title"], [2, "#preview-title"]]) {
      await button(page, "Copy palette link").focus()
      for (let i = 0; i < steps; i++) await page.keyboard.press("Tab")
      await expect(page.locator(".palette-shortcuts a:focus")).toBeInViewport()
      await page.keyboard.press("Enter")
      await expect(page.locator(heading)).toBeFocused()
    }
    await page.locator(".swatch-copy").last().focus()
    for (const name of ["Edit", "Lock", "Delete"]) {
      await page.keyboard.press("Tab")
      await expect(button(page, name + " color " + count)).toBeFocused()
    }
  }
})

test("undo restores order, locks, role assignments, linked appearance and gradient stops", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async text => { window.copied = text } } })
  })
  const palette = { ...STARTER_PALETTE, locks: [true, false, true, false, true] }
  const design = { version: 1, palette, elementColors: { heading: 0, button: 4 },
    gradient: { ...defaultGradient(palette.colors), target: "hero" } }
  await page.goto(designShareUrl(design, url))
  async function snapshot() {
    await button(page, "Copy preview link").click()
    return readSharedDesign(await page.evaluate(() => window.copied)).design
  }
  const original = await snapshot()
  for (const index of [0, 2, 4]) {
    await button(page, "Delete color " + (index + 1)).dblclick()
    await expect(swatches(page)).toHaveCount(4)
    await expect(page.locator(".swatch-editor")).toHaveCount(0)
    await button(page, "Undo deletion of " + palette.colors[index]).click()
    await expect(button(page, "Edit color " + (index + 1))).toBeFocused()
    expect(await snapshot()).toEqual(original)
  }
})

test("clipboard rejection selects the exact color, palette, preview and link, then clears on success", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: {
      writeText: async text => {
        window.attempted = text
        if (!window.allowed) throw new Error("Clipboard unavailable")
      },
    } })
  })
  await page.goto(url)
  for (const [action, item] of [["Copy color 1: #17362C"], ["Copy palette", "Plain hex"], ["Copy palette link"],
    ["Copy preview link"], ["Export design", "Copy Design JSON"]]) {
    await button(page, action).click()
    if (item) await page.getByRole("menuitem", { name: item }).click()
    const manual = page.getByLabel("Value to copy")
    await expect(manual).toBeFocused()
    await expect(manual).toBeInViewport()
    await expect(manual).toHaveValue(await page.evaluate(() => window.attempted))
    expect(await manual.evaluate(field => field.readOnly && field.selectionStart === 0 &&
      field.selectionEnd === field.value.length && field.value.length > 0)).toBe(true)
  }
  await page.evaluate(() => { window.allowed = true })
  await button(page, "Copy palette link").click()
  await expect(page.getByText("Palette link copied.")).toBeVisible()
  await expect(page.getByLabel("Value to copy")).toHaveCount(0)
})

test("narrow fit mode returns to the edited field and keeps the chosen export viewport", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await page.goto(url)
  await page.getByLabel("Viewport", { exact: true }).selectOption("1080p")
  await button(page, "Customize website").click()
  const heading = page.getByLabel("Main heading", { exact: true })
  await heading.evaluate(field => field.scrollIntoView({ block: "center" }))
  await heading.fill("Clear skies ahead")
  const originalTop = await page.evaluate(() => scrollY)
  await expect(button(page, "Fit to screen")).toBeInViewport()
  await button(page, "Fit to screen").click()
  const preview = page.locator("dialog[open] iframe")
  await expect(preview.contentFrame().locator("h1")).toHaveText("Clear skies ahead")
  expect(await preview.evaluate(frame => frame.contentWindow.innerWidth)).toBe(375)
  await button(page, "Close fullscreen preview").click()
  await expect(heading).toBeFocused()
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(originalTop)
  await expect(page.locator("#design-viewport")).toHaveValue("1080p")
  await expect(page.locator("#website-viewport iframe")).toHaveAttribute("width", "1920")
  await expect(page.locator(".preview-overview")).toContainText("1920 px")
})

test("keyboard opening, safe reset cancellation and a single Escape return focus", async ({ page }) => {
  await page.goto(url)
  for (const action of ["Saved sessions", "Recent palettes", "Import image", "Design system", "Add custom color"]) {
    const trigger = button(page, action)
    await trigger.press("Enter")
    const dialog = page.getByRole("dialog")
    const start = dialog.locator(action === "Add custom color" ? "[data-dialog-focus]" : '[data-slot="dialog-title"]')
    await expect(start).toBeFocused()
    await expect(page.getByRole("tooltip")).toHaveCount(0)
    await page.keyboard.press("Escape")
    await expect(trigger).toBeFocused()
    await expect(dialog).toHaveCount(0)
  }
  await button(page, "Customize website").click()
  const reset = button(page, "Reset text")
  await expect(reset).toBeDisabled()
  const field = page.getByLabel("Main heading", { exact: true })
  await field.fill("Draft")
  await reset.press("Enter")
  await expect(button(page, "Cancel")).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(reset).toBeFocused()
  await expect(field).toHaveValue("Draft")
  await reset.press("Enter")
  await button(page, "Confirm reset").click()
  await expect(field).toHaveValue("")
  await expect(reset).toBeDisabled()
  await expect(page.getByRole("tab", { name: "Text", exact: true })).toBeFocused()
})

test("short screens keep the design system close control and picker recovery actions visible", async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 320 })
  await page.goto(url)
  await button(page, "Design system").click()
  const close = button(page, "Close design system")
  await page.locator(".system-body").evaluate(body => { body.scrollTop = body.scrollHeight })
  await expect(close).toBeInViewport({ ratio: 1 })
  await close.click()
  await page.setViewportSize({ width: 320, height: 556 })
  await button(page, "Customize website").click()
  const trigger = page.locator('[data-color-field="heading"]')
  await trigger.evaluate(el => el.scrollIntoView({ block: "center" }))
  await trigger.click()
  const hex = page.getByLabel("Custom HEX")
  await hex.fill("#xyz")
  await hex.press("Enter")
  await expect(hex).toBeFocused()
  await expect(page.getByRole("alert")).toBeInViewport({ ratio: 1 })
  await expect(button(page, "Close picker")).toBeInViewport({ ratio: 1 })
  await page.keyboard.press("Escape")
  await expect(trigger).toBeFocused()
})

test("review opens on the failing theme and offers a targeted fix for a custom heading", async ({ page }) => {
  const design = { version: 1, palette: STARTER_PALETTE, elementColors: { heading: 4 } }
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto(designShareUrl(design, url))
  await page.getByRole("link", { name: "Review fixes" }).click()
  const summary = page.locator(".check-summary")
  await expect(summary).toContainText("Heading")
  await expect(summary).toContainText(/Light mode\s+\d\.\d+:1/)
  await expect(page.locator("#website-checks tbody tr").first()).toContainText("Heading")
  const reset = button(page, "Reset heading color")
  await expect(reset).toBeInViewport()
  await reset.click()
  await expect(button(page, "Contrast checks")).toBeFocused()
  await expect(summary).toContainText("All solid color checks pass.")
})

test("enlarged upload and color controls fit the narrowest website panels", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Uses Chromium's default font-size setting")
  const cdp = await page.context().newCDPSession(page)
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: 32 } })
  await page.goto(url + "#website-customizer")
  const panel = page.locator("#website-customizer")
  await expect(panel).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  for (const name of ["Media", "Style"]) {
    await panel.getByRole("tab", { name, exact: true }).click()
    if (name === "Media") await expect(button(panel, "Upload hero image")).toBeVisible()
    const controls = panel.locator(".upload-actions button, .element-grid button")
    await expect(controls.first()).toBeVisible()
    for (const width of [320, 620, 940]) {
      await page.setViewportSize({ width, height: 800 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      expect(await controls.evaluateAll(nodes => nodes.every(node => {
        const box = node.getBoundingClientRect()
        const group = node.parentElement.getBoundingClientRect()
        return box.left >= group.left && box.right <= group.right && node.scrollWidth <= node.clientWidth
      }))).toBe(true)
    }
  }
})

test("default palettes fit, reflow and retain samples in forced colors", async ({ page, browserName }) => {
  await page.goto(url)
  await expect(swatches(page)).toHaveCount(5)
  await page.evaluate(() => document.fonts.ready)
  await page.setViewportSize({ width: 320, height: 568 })
  await expect(page.locator(".swatch-fill").first()).toBeInViewport()
  await expect(button(page, "Projects")).toHaveText("Projects", { useInnerText: true })
  await expect(button(page, "Saved sessions")).toHaveText("Sessions", { useInnerText: true })
  await expect(button(page, "Recent palettes")).toHaveText(/^palettes$/i, { useInnerText: true })
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(page.locator(".swatch-actions").last()).toBeInViewport({ ratio: 1 })
  for (const colorScheme of ["dark", "light"]) {
    await page.emulateMedia({ colorScheme, forcedColors: "active" })
    expect(await page.locator(".swatch-fill").evaluateAll(nodes =>
      new Set(nodes.map(n => getComputedStyle(n).backgroundColor)).size)).toBe(5)
    expect(await page.locator(".shade > span:first-child").evaluateAll(nodes =>
      new Set(nodes.map(n => getComputedStyle(n).backgroundColor)).size)).toBe(11)
  }
  await page.emulateMedia({ forcedColors: "none" })
  if (browserName !== "chromium") return
  const cdp = await page.context().newCDPSession(page)
  for (const standard of [16, 24, 32]) {
    await cdp.send("Page.setFontSizes", { fontSizes: { standard } })
    for (const width of [320, 375, 1024]) {
      await page.setViewportSize({ width, height: 812 })
      await expect(page.locator("html")).toHaveCSS("font-size", standard + "px")
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      expect(await page.locator(".swatch").evaluateAll(nodes => nodes.every(node => {
        const hex = node.querySelector(".hex").getBoundingClientRect()
        const actions = node.querySelector(".swatch-actions").getBoundingClientRect()
        return (hex.right <= actions.left || hex.bottom <= actions.top) && hex.right <= node.getBoundingClientRect().right
      }))).toBe(true)
    }
  }
  await page.setViewportSize({ width: 320, height: 568 })
  await page.getByRole("tab", { name: "Gradients" }).click()
  await page.getByRole("radio", { name: "Radial" }).click()
  await page.getByRole("spinbutton", { name: "Center X" }).fill("100")
  expect(await page.locator(".amount-input input").evaluateAll(fields => fields.every(field => {
    const style = getComputedStyle(field)
    const bounds = field.getBoundingClientRect()
    const unit = field.nextElementSibling.getBoundingClientRect()
    const end = bounds.right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth)
    const start = bounds.left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth)
    const context = document.createElement("canvas").getContext("2d")
    context.font = style.fontSize + " " + style.fontFamily
    return unit.left > end && end - start >= context.measureText("000").width
  }))).toBe(true)
  const layout = await page.locator(".gradient-layout").boundingBox()
  for (const name of ["Hide handles", "Remove stop"]) {
    const action = await button(page, name).boundingBox()
    expect(action.x + action.width).toBeLessThanOrEqual(layout.x + layout.width)
  }
})
