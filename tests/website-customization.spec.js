import { rasterFile } from "./fixtures.js"
import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { deflateSync, strFromU8, strToU8, unzipSync } from "fflate"
import { DESIGN_JSON_LIMIT, normalizeDesign, parseDesignJson, TEMPLATES } from "../src/design/contract.js"
import { CONTENT_FIELDS, UPLOAD_LIMITS } from "../src/design/customization.js"
import { exportFiles } from "../src/design/exports.js"
import { renderWebsite } from "../src/design/render.js"
import { designShareUrl, ENCODED_DESIGN_LIMIT, readSharedDesign } from "../src/design/sharing.js"
import { TEMPLATE_MODELS } from "../src/design/templates.js"
import { defaultGradient } from "../src/lib/gradients.js"
import { shareUrl } from "../src/lib/snapshots.js"

const url = process.env.PREVIEW_TEST_URL ?? "http://127.0.0.1:4174/"
const palette = {
  seed: "#184624", harmony: "analogic", colors: ["#222222", "#FFFFFF", "#145264", "#E7F0ED"],
  locks: [false, true, true, false], roles: { text: 0, background: 1, accent: 2, surface: 3 },
}
const base = { version: 1, palette }
const button = (page, name) => page.getByRole("button", { name, exact: true })
const panel = page => page.locator("#website-customizer")
const tab = (page, name) => panel(page).getByRole("tab", { name, exact: true })
const radio = (page, name) => panel(page).getByRole("radio", { name, exact: true })
const frame = page => page.locator("#website-viewport iframe").contentFrame()

async function customize(page, template = "cafe") {
  await page.goto(url)
  await page.locator("#design-template").selectOption(template)
  await button(page, "Customize website").click()
  await expect(panel(page)).toBeVisible()
}

async function copyLink(page) {
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true, value: { writeText: async text => { window.copied = text } },
    })
  })
  await button(page, "Copy preview link").click()
  return page.evaluate(() => window.copied)
}

async function websiteZip(page) {
  await button(page, "Export design").click()
  const pending = page.waitForEvent("download")
  await page.getByRole("menuitem", { name: "Download website ZIP" }).click()
  const files = unzipSync(await readFile(await (await pending).path()))
  return { design: parseDesignJson(strFromU8(files["design.json"])), html: strFromU8(files["index.html"]), css: strFromU8(files["styles.css"]) }
}

test("all templates render the same edited text, artwork and appearance in previews and exports", () => {
  expect(Object.keys(TEMPLATES)).toHaveLength(17)
  expect(Object.keys(TEMPLATE_MODELS)).toEqual(Object.keys(TEMPLATES))
  for (const template of Object.keys(TEMPLATES)) {
    const design = {
      ...base, template, content: {
        siteName: "Stone & Fir", heading: "This is <sample> text", buttonLabel: "View more",
        section1: "New first section", section2: "New second section", section3: "New third section",
        description: 'A </style> tag, <img src="bad"> and a "quote".',
      },
      media: { logo: "monogram", image: "lake" },
      appearance: { radius: 0, spacing: "compact", buttonStyle: "outline" },
    }
    const preview = renderWebsite(design, "", { preview: true })
    const files = exportFiles(design, "")
    for (const html of [preview.markup, files["index.html"]]) {
      expect(html).toContain("Stone &amp; Fir")
      expect(html).toContain("SF</span>")
      expect(html).toContain("This is &lt;sample&gt; text")
      expect(html).toContain("A &lt;/style&gt; tag, &lt;img src=&quot;bad&quot;&gt;")
      expect(html).not.toContain('<img src="bad">')
      expect(html).toContain("New first section")
      expect(html).toContain("New second section")
      expect(html.includes("New third section")).toBe(template === "portfolio")
      expect(html.includes("View more")).toBe(template !== "dashboard")
      expect(html).toContain('<figure class="hero-art"><svg')
      expect(html).not.toContain("undefined")
    }
    expect(files["index.html"]).toContain("<title>Stone &amp; Fir</title>")
    expect(files["index.html"]).toContain('data-button-style="outline"')
    expect(files["index.html"]).not.toContain("data-edit")
    expect(files["styles.css"]).toContain("--radius: 0px")
    expect(files["styles.css"]).toContain("--density: 0.75")
    expect(parseDesignJson(files["design.json"])).toEqual(preview.design)
    expect(renderWebsite({ ...base, template }, "").title).toBe(TEMPLATE_MODELS[template].title)
  }
})

test("invalid settings and external media are rejected, and empty fields restore the defaults", () => {
  const empty = normalizeDesign({ ...base, appearance: {}, content: { heading: "\n ", unknown: "ignored" }, media: {} })
  expect(empty).toEqual(normalizeDesign(base))
  for (const invalid of [
    { content: [] }, { content: { siteName: 123 } }, { content: { description: "a".repeat(281) } },
    { appearance: { radius: "10" } }, { appearance: { radius: -1 } }, { appearance: { radius: 33 } },
    { appearance: { radius: 2.5 } }, { appearance: { spacing: "inherit" } }, { appearance: { buttonStyle: "constructor" } },
    { media: { image: "__proto__" } }, { media: { logo: ["orbit"] } },
    { media: { imageUpload: "https://example.invalid/photo.png" } },
    { media: { logoUpload: "data:image/svg+xml;base64,PHN2Zy8+" } },
    { media: { imageUpload: 'data:image/png;base64,iVBORw0KGgo" onerror="bad' } },
    { media: { logoUpload: "data:image/webp;base64,UklGR" + "a".repeat(UPLOAD_LIMITS.logo) } },
  ]) {
    expect(() => renderWebsite({ ...base, ...invalid }, "")).toThrow()
  }
  expect(() => parseDesignJson(" ".repeat(DESIGN_JSON_LIMIT) + JSON.stringify(base))).toThrow(/size limit/)
  const legacy = renderWebsite(base, "")
  expect(legacy.markup).not.toContain("hero-art")
  expect(legacy.css).toContain("--radius: 10px")
  expect(legacy.css).not.toContain("undefinedpx")
})

test("large customized designs have bounded links with legacy fallback, even with Unicode and 100 colors", () => {
  const colors = Array.from({ length: 100 }, (_, i) => "#" + (0xDDEEFF + i).toString(16).toUpperCase())
  const design = normalizeDesign({
    ...base, template: "gaming", palette: { ...palette, colors, locks: colors.map(() => false) },
    content: Object.fromEntries(Object.entries(CONTENT_FIELDS).map(([key, { limit }]) => [key, "🌿 漢'&".repeat(60).slice(0, limit)])),
    gradient: { ...defaultGradient(colors), target: "hero" },
    appearance: { spacing: "relaxed", radius: 32, buttonStyle: "raised" },
    media: { logo: "tiles", image: "study" },
  })
  const link = designShareUrl(design, url + "editor/?palette=old&ref=one#preview")
  expect(link).toContain("editor/?ref=one&design=~")
  expect(link.endsWith("#preview")).toBe(true)
  expect(new URL(link).search.split("design=")[1].length).toBeLessThanOrEqual(ENCODED_DESIGN_LIMIT)
  expect(readSharedDesign(link).design).toEqual(design)
  expect(parseDesignJson(JSON.stringify(design, null, 2))).toEqual(design)
  for (const input of [design, normalizeDesign({ ...base, content: { siteName: "Sun + Sea" } })]) {
    const rewritten = new URL(designShareUrl(input, url))
    rewritten.searchParams.set("ref", "example")
    expect(readSharedDesign(rewritten).design).toEqual(input)
  }
  const padded = JSON.stringify(base) + " ".repeat(DESIGN_JSON_LIMIT)
  const oversized = "~" + Buffer.from(deflateSync(strToU8(padded))).toString("base64url")
  for (const broken of ["~!", "~abc", oversized, "~" + "a".repeat(4096)]) {
    const fallback = readSharedDesign(shareUrl(palette, url) + "&design=" + broken)
    expect(fallback.invalid).toContain("shared palette")
    expect(fallback.palette).toEqual(palette)
    expect(fallback.design).toBeNull()
  }
})

test("typing and styling preserve form state, track the actual button colors and reset independently", async ({ page }) => {
  await customize(page, "saas")
  const site = frame(page)
  await site.locator("#signup-email").fill("draft@example.org")
  await page.getByLabel("Website name", { exact: true }).fill("Hill & Field")
  const heading = page.getByLabel("Main heading", { exact: true })
  await heading.pressSequentially("Fresh <ideas> for all")
  await expect(heading).toBeFocused()
  await expect(site.locator("h1")).toHaveText("Fresh <ideas> for all")
  await expect(site.locator("footer p")).toHaveText("Hill & Field · Project planning")
  await page.getByLabel("Button label", { exact: true }).fill("Start here")
  await panel(page).locator("summary").click()
  await page.getByLabel("First section heading").fill("Our services")
  await page.getByLabel("Footer text").fill("© Hill & Field")
  await expect(site.locator("h2").first()).toHaveText("Our services")
  await expect(site.locator("footer p")).toHaveText("© Hill & Field")
  await tab(page, "Style").click()
  await panel(page).getByRole("slider", { name: "Border radius" }).press("End")
  await page.getByLabel("Spacing", { exact: true }).selectOption("relaxed")
  await radio(page, "Outline").check()
  await expect(site.locator(".panel").first()).toHaveCSS("border-radius", "32px")
  await expect(site.locator(".panel").first()).toHaveCSS("padding", "27px")
  const call = site.getByRole("link", { name: "Start here" })
  await expect(call).toHaveCSS("color", "rgb(23, 54, 44)")
  await expect(call).toHaveCSS("background-color", "rgb(250, 248, 240)")
  await expect(page.locator(".button-contrast")).toContainText("#17362C on #FAF8F0")
  await page.getByRole("tab", { name: "Gradients" }).click()
  await page.getByLabel("Apply gradient to").selectOption("buttons")
  await expect(call).toHaveCSS("background-image", /linear-gradient/)
  await expect(call).toHaveCSS("color", "rgb(255, 255, 255)")
  await expect(page.locator(".button-contrast")).toContainText("#FFFFFF on #24674E")
  await radio(page, "Pill").click()
  await expect(call).toHaveCSS("border-radius", "999px")
  await button(page, "Reset style").click()
  await button(page, "Confirm reset").click()
  await expect(site.locator(".panel").first()).toHaveCSS("border-radius", "10px")
  await expect(site.locator("#signup-email")).toHaveValue("draft@example.org")
  await expect(site.locator("h1")).toHaveText("Fresh <ideas> for all")
  await tab(page, "Text").click()
  await heading.clear()
  await expect(site.locator("h1")).toHaveText("Make room for better work.")
  await button(page, "Reset text").click()
  await button(page, "Confirm reset").click()
  await expect(site.locator("footer p")).toHaveText("Canopy · Project planning")
  await button(page, "Done").click()
  await expect(button(page, "Customize website")).toBeFocused()
  await expect(panel(page)).toBeHidden()
})

test("media, text and style choices follow template changes, fullscreen, reload and a fresh preview link", async ({ page, browser }) => {
  await customize(page, "portfolio")
  await page.getByLabel("Website name").fill("Stone & Fir")
  await page.getByLabel("Main heading").fill("Start outside.")
  await page.getByLabel("Button label").fill("Come along")
  await panel(page).locator("summary").click()
  await page.getByLabel("Third section heading").fill("Our studio")
  await tab(page, "Media").click()
  await radio(page, "Initials").click()
  await radio(page, "Mountain lake").click()
  await tab(page, "Style").click()
  await radio(page, "Raised").click()
  await page.getByLabel("Spacing", { exact: true }).selectOption("compact")
  await page.locator("#design-template").selectOption("dashboard")
  await expect(panel(page).getByText(/has no buttons/)).toBeVisible()
  await tab(page, "Text").click()
  await expect(page.getByLabel("Button label")).toHaveCount(0)
  await expect(page.getByLabel("Third section heading")).toHaveCount(0)
  await page.locator("#design-template").selectOption("travel")
  await expect(page.getByLabel("Button label")).toHaveValue("Come along")
  const verify = async site => {
    await expect(site.locator("h1")).toHaveText("Start outside.")
    await expect(site.locator(".monogram")).toHaveText("SF")
    await expect(site.locator(".hero-art svg")).toBeVisible()
    await expect(site.locator(".hero .button")).toHaveCSS("filter", /drop-shadow/)
    await expect(site.locator(".panel")).toHaveCSS("padding", "15px")
  }
  await verify(frame(page))
  await button(page, "Fullscreen").click()
  await verify(page.getByRole("dialog").locator("iframe").contentFrame())
  await button(page, "Close fullscreen preview").click()
  await page.reload()
  await verify(frame(page))
  const link = await copyLink(page)
  const site = await browser.newPage()
  await site.goto(link)
  await verify(frame(site))
  await site.locator("#design-template").selectOption("portfolio")
  await expect(frame(site).locator("h2").last()).toHaveText("Our studio")
  await button(site, "Customize website").click()
  await tab(site, "Media").click()
  await button(site, "Reset media").click()
  await button(site, "Confirm reset").click()
  await expect(frame(site).locator(".logo, .hero-art")).toHaveCount(0)
  await expect(frame(site).locator("h1")).toHaveText("Start outside.")
  await site.close()
})

test("local uploads stay out of links and work in a downloaded site without a network", async ({ page, context }) => {
  await customize(page, "real-estate")
  await tab(page, "Media").click()
  await radio(page, "Orbit").click()
  await radio(page, "Reading room").click()
  const inputs = panel(page).locator('input[type="file"]')
  const file = await rasterFile(page)
  const outgoing = []
  page.on("request", request => { if (request.url().startsWith("http")) outgoing.push(request.url()) })
  await Promise.all([inputs.first().setInputFiles(file), inputs.last().setInputFiles(file)])
  const images = frame(page).locator("img")
  await expect(images).toHaveCount(2)
  await expect.poll(() => images.evaluateAll(nodes => nodes.map(el => el.naturalWidth))).toEqual([256, 1280])
  const alt = 'Our "private" <lake> & hiking trail'
  await page.getByLabel("Image description").fill(alt)
  await expect(frame(page).getByRole("img", { name: alt })).toBeVisible()
  await page.getByLabel("Image fit").selectOption({ label: "Show full image" })
  await expect(frame(page).getByRole("img", { name: alt })).toHaveCSS("object-fit", "contain")
  await button(page, "Reset media").click()
  await expect(page.getByRole("dialog")).toContainText("uploaded artwork")
  await button(page, "Cancel").click()
  await expect(images).toHaveCount(2)
  await expect(page.getByLabel("Image description")).toHaveValue(alt)
  const link = await copyLink(page)
  await expect(page.getByText("Preview link without uploaded images copied.")).toBeVisible()
  expect(readSharedDesign(link).design.media).toEqual({ logo: "orbit", image: "study" })
  expect(link).not.toContain("private")
  const { design, html, css } = await websiteZip(page)
  expect(outgoing).toEqual([])
  expect(design.media.imageAlt).toBe(alt)
  expect(design.media.imageFit).toBe("contain")
  expect(design.media.imageUpload.length).toBeLessThanOrEqual(UPLOAD_LIMITS.image)
  expect(design.media.logoUpload.length).toBeLessThanOrEqual(UPLOAD_LIMITS.logo)
  expect(html).toContain(design.media.logoUpload)
  expect(html).toContain(design.media.imageUpload)
  expect(html).not.toContain("picture.png")
  const forged = { ...base, media: { logoUpload: design.media.logoUpload } }
  expect(readSharedDesign(url + "?design=" + encodeURIComponent(JSON.stringify(forged))).invalid).toBeTruthy()
  await page.reload()
  await expect(images).toHaveCount(2)
  await expect(frame(page).getByRole("img", { name: alt })).toBeVisible()
  await button(page, "Customize website").click()
  await tab(page, "Media").click()
  await inputs.last().setInputFiles({ name: "bad.png", mimeType: "image/png", buffer: Buffer.from("bad") })
  await expect(panel(page).getByRole("alert")).toContainText("could not be read")
  await expect(frame(page).getByRole("img", { name: alt })).toBeVisible()
  await button(page, "Remove uploaded hero image").click()
  await expect(frame(page).locator(".hero-art svg")).toBeVisible()
  await expect(page.getByLabel("Image description")).toHaveCount(0)
  await expect(frame(page).locator("img.logo")).toBeVisible()
  await context.setOffline(true)
  const exported = await context.newPage()
  await exported.setContent(html.replace('<link rel="stylesheet" href="styles.css">', "<style>" + css + "</style>"))
  await expect(exported.getByRole("img", { name: alt })).toBeVisible()
  await expect(exported.getByRole("img", { name: alt })).toHaveCSS("object-fit", "contain")
  await expect.poll(() => exported.locator("img").evaluateAll(nodes => nodes.map(el => el.naturalWidth))).toEqual([256, 1280])
  await exported.close()
})

test("late decodes cannot override a different image, reset or a new session", async ({ page }) => {
  await customize(page)
  await tab(page, "Media").click()
  const photo = panel(page).locator('input[type="file"]').last()
  const file = await rasterFile(page)
  await page.evaluate(() => {
    const decode = window.createImageBitmap
    window.createImageBitmap = file => new Promise(resolve => {
      window.finish = () => decode(file).then(resolve)
    })
  })
  for (const action of ["switch tab", "preset", "reset", "session"]) {
    await photo.setInputFiles(file)
    await expect(panel(page).getByText("Preparing hero image…")).toBeVisible()
    if (action === "switch tab") {
      await tab(page, "Text").click()
      await page.getByLabel("Website name").fill("Fresh coffee")
      await page.evaluate(() => window.finish())
      await expect(frame(page).locator(".hero-art img")).toBeVisible()
      await expect(frame(page).locator(".wordmark")).toHaveText("Fresh coffee")
      await tab(page, "Media").click()
      await button(page, "Remove uploaded hero image").click()
      continue
    }
    if (action === "preset") await radio(page, "Reading room").click()
    if (action === "reset") {
      await button(page, "Reset media").click()
      await button(page, "Confirm reset").click()
    }
    if (action === "session") {
      await button(page, "Saved sessions").click()
      await button(page, "New session").click()
    }
    await page.evaluate(() => window.finish())
    await expect(frame(page).locator(".hero-art img")).toHaveCount(0)
  }
  await expect(page.locator("#design-template")).toHaveValue("saas")
  await expect(frame(page).locator(".hero-art")).toHaveCount(0)
})

test("mobile touch, tab navigation and Escape keep edits and move focus predictably", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 680 }, hasTouch: true, colorScheme: "dark" })
  await page.goto(url + "#website-customizer")
  await expect(tab(page, "Text")).toBeFocused()
  await expect(page.locator("#preview-title")).toBeInViewport()
  await page.getByLabel("Website name").fill("Pine Garden")
  await expect(frame(page).locator(".hero-copy p")).toContainText("Pine Garden gives")
  await tab(page, "Text").press("ArrowRight")
  await expect(tab(page, "Media")).toHaveAttribute("aria-selected", "true")
  await radio(page, "Peaks").tap()
  await radio(page, "Space flight").tap()
  await expect(frame(page).locator(".logo.peak svg")).toBeVisible()
  await expect(frame(page).locator(".hero-art svg")).toBeVisible()
  await expect.poll(() => panel(page).locator(".media-options img").evaluateAll(nodes => nodes.every(node => node.naturalWidth > 0))).toBe(true)
  await tab(page, "Style").tap()
  await radio(page, "Solid").press("ArrowRight")
  await expect(radio(page, "Outline")).toBeChecked()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.keyboard.press("Escape")
  await expect(panel(page)).toBeHidden()
  await expect(button(page, "Customize website")).toBeFocused()
  await button(page, "Customize website").press("Enter")
  await expect(tab(page, "Style")).toBeFocused()
  await expect(radio(page, "Outline")).toBeChecked()
  await page.close()
})

test("new templates support sample interactions without scripts or sign-in submissions", async ({ page }) => {
  await customize(page, "pricing")
  const site = frame(page)
  const monthly = site.locator(".monthly-price").first()
  const annual = site.locator(".annual-price").first()
  await expect(monthly).toBeVisible()
  await expect(annual).toBeHidden()
  await site.getByRole("checkbox", { name: /Bill annually/ }).check()
  await expect(monthly).toBeHidden()
  await expect(annual).toHaveText("$4")
  await expect(annual).toBeVisible()
  await page.getByLabel("Main heading").fill("Pick a plan")
  await expect(annual).toBeVisible()
  await tab(page, "Media").click()
  await radio(page, "Initials").click()
  await radio(page, "Space flight").click()
  await expect(site.locator(".hero-art svg")).toBeVisible()
  await expect(annual).toBeVisible()
  await tab(page, "Text").click()
  await page.locator("#design-template").selectOption("auth")
  await expect(site.getByRole("button", { name: "Sign in" })).toBeDisabled()
  await expect(site.locator(".register-only")).toBeHidden()
  await site.getByRole("checkbox", { name: "Create a new account" }).check()
  await expect(site.getByRole("button", { name: "Create account" })).toBeVisible()
  await expect(site.getByLabel("Full name")).toBeDisabled()
  await expect(site.locator("form, script, input:not([type=checkbox]):enabled, button:enabled")).toHaveCount(0)
  await page.locator("#design-template").selectOption("social")
  await site.getByText("2 replies").click()
  await expect(site.getByText(/Count me in/)).toBeVisible()
  await page.getByLabel("Website name").fill("Gather")
  await expect(site.getByText(/Count me in/)).toBeVisible()
  await page.locator("#design-template").selectOption("travel")
  await site.getByLabel("Guests (sample)").selectOption("4 guests")
  await expect(site.getByLabel("Guests (sample)")).toHaveValue("4 guests")
})

test("each template fits mobile, tablet, desktop and 1080p with long edits and working section targets", async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 375, height: 760 })
  await customize(page)
  await page.getByLabel("Main heading").fill("W".repeat(120))
  await page.getByLabel("Website name").fill("Q".repeat(60))
  await page.getByLabel("Button label").fill("Z".repeat(48))
  await page.getByLabel("Description", { exact: true }).fill("X".repeat(280))
  await tab(page, "Style").click()
  await page.getByLabel("Spacing", { exact: true }).selectOption("relaxed")
  const viewport = page.locator("#design-viewport")
  for (const template of Object.keys(TEMPLATES)) {
    await page.locator("#design-template").selectOption(template)
    const main = frame(page).locator('main[data-template="' + template + '"]')
    await expect(main.locator("h1")).toHaveText("W".repeat(120))
    for (const [id, width] of Object.entries({ mobile: 375, tablet: 768, desktop: 1440, "1080p": 1920 })) {
      await viewport.selectOption(id)
      await expect.poll(() => main.evaluate(el => {
        const doc = el.ownerDocument
        return [
          doc.defaultView.innerWidth, doc.documentElement.scrollWidth,
          Array.from(doc.querySelectorAll('a[href^="#"]')).every(link => doc.getElementById(link.hash.slice(1))),
          doc.querySelectorAll("script").length,
        ]
      }), { message: template + " at " + id }).toEqual([width, width, true, 0])
    }
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
})

test("auto-height previews stop measuring detached documents on template changes and teardown", async ({ page }) => {
  await page.addInitScript(() => {
    window.resizeErrors = []
    window.addEventListener("error", event => {
      if (event.message?.includes("ResizeObserver")) window.resizeErrors.push(event.message)
    })
  })
  await customize(page)
  const viewport = page.locator("#website-viewport iframe")
  for (const template of ["pricing", "real-estate", "auth", "travel", "social", "saas"]) {
    await page.locator("#design-template").selectOption(template)
    await frame(page).locator('main[data-template="' + template + '"]').waitFor()
    await expect.poll(() => viewport.evaluate(element => {
      const site = element.contentDocument
      return site?.fonts.status === "loaded" && Math.abs(site.body.getBoundingClientRect().height - element.clientHeight) < 1
    })).toBe(true)
  }
  // Simulate browser teardown, which can detach the frame before React unmounts.
  // Keep the parent alive for two frames so the test can capture any late error.
  await viewport.evaluate(element => {
    element.remove()
    return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
  expect(await page.evaluate(() => window.resizeErrors)).toEqual([])
})
