import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { strFromU8, unzipSync } from "fflate"

const url = process.env.PREVIEW_TEST_URL ?? "http://127.0.0.1:4174/"
const viewports = [
  [320, 640], [375, 667], [390, 844], [430, 932],
  [768, 1024], [820, 1180], [1024, 900],
  [1280, 800], [1440, 900], [1920, 1080], [2560, 1440],
]
const presets = [["mobile", 375], ["tablet", 768], ["desktop", 1440], ["1080p", 1920, 1080]]
const templates = [
  ["saas", "Canopy"], ["portfolio", "Avery Lin"],
  ["dashboard", "Switchyard"], ["storefront", "Paper Route"],
  ["restaurant", "Juniper Kitchen"], ["event", "Field Day Forum"],
]

test.describe.configure({ mode: "parallel" })

async function verifyEmbedded(page, browserWidth, simulatedWidth, title, simulatedHeight) {
  await expect.poll(() => page.evaluate(({ browserWidth, simulatedWidth, title }) => {
    const panel = document.querySelector("#website-viewport")
    const frame = panel.querySelector("iframe")
    const site = frame.contentDocument
    if (site?.title !== title) return "waiting for template"
    const bounds = panel.getBoundingClientRect()
    const frameBounds = frame.getBoundingClientRect()
    const toolbar = document.querySelector(".design-toolbar").getBoundingClientRect()
    const controls = document.querySelector(".preview-grid").getBoundingClientRect()
    const header = site.querySelector("header").getBoundingClientRect()
    const footer = site.querySelector("footer").getBoundingClientRect()
    const frameHeight = frame.contentWindow.innerHeight
    return {
      viewport: [innerWidth, frame.contentWindow.innerWidth, site.documentElement.scrollWidth],
      height: frameHeight,
      pageFits: document.documentElement.scrollWidth <= browserWidth,
      aligned: [toolbar, controls].every(({ left, right }) =>
        Math.abs(left - bounds.left) < 1 && Math.abs(right - bounds.right) < 1),
      frameFits: Math.abs(frameBounds.width - Math.min(simulatedWidth, panel.clientWidth)) < 1 &&
        Math.abs(frameBounds.height - panel.clientHeight) < 1 &&
        Math.abs(frameBounds.left + frameBounds.right - bounds.left - bounds.right) < 1,
      contentFits: footer.bottom <= frameHeight && frameHeight - footer.bottom < 1 &&
        site.documentElement.scrollHeight === frameHeight && frame.contentWindow.scrollY === 0,
      headerVisible: header.top === 0 && header.bottom < frameHeight,
      overflow: frame.contentWindow.getComputedStyle(site.documentElement).overflowY,
    }
  }, { browserWidth, simulatedWidth, title })).toEqual({
    viewport: [browserWidth, simulatedWidth, simulatedWidth],
    height: simulatedHeight ?? expect.any(Number),
    pageFits: true,
    aligned: true,
    frameFits: true,
    contentFits: true,
    headerVisible: true,
    overflow: simulatedHeight ? "visible" : "hidden",
  })
}

async function verifyFullscreen(page, width, height, theme, title) {
  await expect.poll(() => page.evaluate(({ width, height, title }) => {
    const dialog = document.querySelector("dialog[open]")
    const frame = dialog?.querySelector("iframe")
    const site = frame?.contentDocument
    if (site?.title !== title || !site.documentElement.hasAttribute("data-fullscreen-preview")) return "waiting"
    const footer = site.querySelector("footer").getBoundingClientRect()
    const close = dialog.querySelector("button")
    const bounds = close.getBoundingClientRect()
    const closeStyle = getComputedStyle(close)
    const frameBounds = frame.getBoundingClientRect()
    return {
      bounds: [frameBounds.x, frameBounds.y, frameBounds.width, frameBounds.height],
      viewport: [frame.contentWindow.innerWidth, frame.contentWindow.innerHeight, site.documentElement.scrollWidth],
      footer: Math.abs(footer.bottom - Math.max(height, site.documentElement.scrollHeight)) < 1,
      close: bounds.right <= width && bounds.right >= width - 16 && bounds.top <= 16 &&
        closeStyle.borderTopWidth === "0px" && getComputedStyle(close.querySelector("svg")).filter === "none",
      backgroundLocked: getComputedStyle(document.documentElement).overflowY === "hidden",
      theme: frame.contentWindow.getComputedStyle(site.documentElement).colorScheme,
    }
  }, { width, height, title })).toEqual({
    bounds: [0, 0, width, height],
    viewport: [width, height, width],
    footer: true,
    close: true,
    backgroundLocked: true,
    theme,
  })
}

for (const [width, height] of viewports) {
  for (const theme of ["light", "dark"]) {
    test(`${width} × ${height} in ${theme} mode`, async ({ page }) => {
      test.setTimeout(60_000)
      await page.setViewportSize({ width, height })
      await page.emulateMedia({ colorScheme: theme })
      await page.goto(url)
      await page.locator("#role-mode").selectOption(theme)
      const open = page.getByRole("button", { name: "Fullscreen", exact: true })
      const dialog = page.getByRole("dialog")
      const close = dialog.getByRole("button", { name: "Close fullscreen preview" })

      for (const [template, title] of templates) {
        await page.locator("#design-template").selectOption(template)
        for (const [preset, simulatedWidth, simulatedHeight] of presets) {
          await test.step(`${template}, ${preset}`, async () => {
            await page.locator("#design-viewport").selectOption(preset)
            await verifyEmbedded(page, width, simulatedWidth, title, simulatedHeight)
            await open.scrollIntoViewIfNeeded()
            const layout = () => page.locator(".preview-section").evaluate(el => {
              const { left, width } = el.getBoundingClientRect()
              return { left, width, scrollY }
            })
            const before = await layout()
            await open.click()
            await verifyFullscreen(page, width, height, theme, title)
            await close.click()
            await expect(dialog).toBeHidden()
            await expect(open).toBeFocused()
            expect(await layout()).toEqual(before)
            await verifyEmbedded(page, width, simulatedWidth, title, simulatedHeight)
          })
        }
      }
      await expect(page.locator("#heading-font")).toBeEnabled()
      await expect(page.locator("#role-background")).toBeEnabled()
    })
  }
}

test("short content keeps its natural size and the footer sits at the bottom", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1200 })
  await page.goto(url)
  await page.getByRole("button", { name: "Fullscreen", exact: true }).click()
  const site = page.getByRole("dialog").locator("iframe").contentFrame()
  await site.locator("h1").waitFor()
  await site.locator("body").evaluate(el => el.ownerDocument.fonts.ready.then(() => true))
  await verifyFullscreen(page, 1920, 1200, "light", "Canopy")
  const contentSize = () => site.locator("main").evaluate(el => ({
    main: el.getBoundingClientRect().height,
    heading: el.querySelector("h1").getBoundingClientRect().height,
    card: el.querySelector("article").getBoundingClientRect().height,
  }))
  const before = await contentSize()
  await page.setViewportSize({ width: 1920, height: 1440 })
  await verifyFullscreen(page, 1920, 1440, "light", "Canopy")
  expect(await contentSize()).toEqual(before)
})

test("long content scrolls with the editor and Escape closes the fullscreen viewer", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 680 })
  await page.goto(url)
  await page.locator("#design-template").selectOption("storefront")
  await page.locator("#design-viewport").selectOption("mobile")
  const embedded = page.locator("#website-viewport iframe")
  await verifyEmbedded(page, 390, 375, "Paper Route")
  await page.locator("#preview-title").evaluate(el => el.scrollIntoView())
  await embedded.hover({ position: { x: 120, y: 200 } })
  const originalScroll = await page.evaluate(() => scrollY)
  await page.mouse.wheel(0, 400)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(originalScroll)
  expect(await embedded.contentFrame().locator("html").evaluate(el => el.scrollTop)).toBe(0)
  const footer = embedded.contentFrame().locator("footer")
  await footer.scrollIntoViewIfNeeded()
  await expect(footer).toBeInViewport()
  await expect(page.locator("#heading-font")).toBeEnabled()
  await page.getByRole("button", { name: "Fullscreen", exact: true }).click()
  const dialog = page.getByRole("dialog")
  const frame = dialog.locator("iframe")
  const site = frame.contentFrame()
  const close = dialog.getByRole("button", { name: "Close fullscreen preview" })
  const before = await close.boundingBox()
  const editorScroll = await page.evaluate(() => scrollY)
  await frame.hover({ position: { x: 120, y: 500 } })
  await page.mouse.wheel(0, 1200)
  await expect.poll(() => site.locator("html").evaluate(el => el.scrollTop)).toBeGreaterThan(0)
  expect(await close.boundingBox()).toEqual(before)
  expect(await page.evaluate(() => scrollY)).toEqual(editorScroll)
  await site.locator("footer a").focus()
  await page.keyboard.press("Escape")
  await expect(dialog).toBeHidden()
  await expect(page.getByRole("button", { name: "Fullscreen", exact: true })).toBeFocused()
})

test("1080p keeps a fixed frame for long pages and switching back restores automatic height", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await page.goto(url)
  const viewport = page.getByRole("combobox", { name: "Viewport" })
  await expect(viewport).toHaveValue("desktop")
  await page.locator("#design-template").selectOption("storefront")
  await viewport.selectOption({ label: "1080p · 1920×1080" })
  await page.locator("#heading-scale").selectOption("generous")
  await page.locator("#body-scale").selectOption("generous")
  const frame = page.locator("#website-viewport iframe")
  const site = frame.contentFrame()
  const root = site.locator("html")
  await expect.poll(() => root.evaluate(el => el.scrollHeight)).toBeGreaterThan(1080)
  expect(await frame.evaluate(el => [el.contentWindow.innerWidth, el.contentWindow.innerHeight])).toEqual([1920, 1080])
  await frame.hover()
  await page.mouse.wheel(0, 400)
  await expect.poll(() => root.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
  await expect(site.locator("footer")).toBeInViewport()

  await viewport.selectOption("desktop")
  await verifyEmbedded(page, 375, 1440, "Paper Route")
})

test("1080p, custom theme and typography survive sharing and website export", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await page.goto(url)
  await page.locator("#design-template").selectOption("portfolio")
  await page.locator("#design-viewport").selectOption("1080p")
  await page.locator("#heading-font").selectOption("serif")
  await page.locator("#role-mode").selectOption("dark")
  await page.locator("#role-background").fill("#15243a")
  const site = page.locator("#website-viewport iframe").contentFrame()
  await expect(site.locator("body")).toHaveCSS("background-color", "rgb(21, 36, 58)")
  await expect(site.locator("h1")).toHaveCSS("font-family", "Georgia, serif")

  await page.getByRole("button", { name: "Copy preview link" }).click()
  await expect(page.getByText("Preview link copied.")).toBeVisible()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  await page.goto(link)
  await expect(page.locator("#design-template")).toHaveValue("portfolio")
  await expect(page.locator("#design-viewport")).toHaveValue("1080p")
  await expect(page.locator("#heading-font")).toHaveValue("serif")
  await page.locator("#role-mode").selectOption("dark")
  await expect(site.locator("body")).toHaveCSS("background-color", "rgb(21, 36, 58)")

  await page.getByRole("button", { name: "Export design" }).click()
  const downloaded = page.waitForEvent("download")
  await page.getByRole("menuitem", { name: "Download website ZIP" }).click()
  const download = await downloaded
  const files = unzipSync(await readFile(await download.path()))
  const design = JSON.parse(strFromU8(files["design.json"]))
  expect(design.viewport).toBe("1080p")
  expect(design.themes.dark.background).toBe("#15243A")
  expect(design.typography.heading.font).toBe("serif")
  expect(strFromU8(files["styles.css"])).toContain("min-block-size: 100dvh")
  expect(strFromU8(files["index.html"])).toContain("<footer")
  expect(strFromU8(files["index.html"])).not.toContain('<base href="about:srcdoc">')
})

test("section links stay inside the embedded and fullscreen previews", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 680 })
  await page.goto(url)
  await page.locator("#design-viewport").selectOption("mobile")
  const editorUrl = page.url()
  const embedded = page.locator("#website-viewport iframe").contentFrame()
  const features = embedded.getByRole("link", { name: "Features", exact: true })
  await features.scrollIntoViewIfNeeded()
  const before = await page.evaluate(() => scrollY)
  await features.click()
  await expect.poll(() => embedded.locator("html").evaluate(el => el.ownerDocument.URL)).toBe("about:srcdoc#features")
  await expect(embedded.getByRole("heading", { name: "Built for small teams" })).toBeInViewport()
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(before)
  expect(page.url()).toBe(editorUrl)

  await page.getByRole("button", { name: "Fullscreen", exact: true }).click()
  const fullscreen = page.getByRole("dialog").locator("iframe").contentFrame()
  await fullscreen.getByRole("link", { name: "Early access", exact: true }).click()
  await expect.poll(() => fullscreen.locator("html").evaluate(el => el.ownerDocument.URL)).toBe("about:srcdoc#signup")
  await expect(fullscreen.getByRole("heading", { name: "Try the signup form" })).toBeInViewport()
  await fullscreen.getByRole("link", { name: "Back to top" }).click()
  await expect.poll(() => fullscreen.locator("html").evaluate(el => el.ownerDocument.URL)).toBe("about:srcdoc#top")
  await expect(fullscreen.getByRole("heading", { name: "Make room for better work." })).toBeInViewport()
  expect(page.url()).toBe(editorUrl)
})
