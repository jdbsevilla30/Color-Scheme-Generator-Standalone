import { expect, test } from "@playwright/test"
import { unzipSync, strFromU8 } from "fflate"
import { designShareUrl } from "../src/design/sharing.js"
import { liveUrl, readLiveFragment, secret } from "../src/live/protocol.js"
import { assignColors } from "../src/lib/assignment.js"
import { defaultGradient } from "../src/lib/gradients.js"
import { enableLivePreview, fixture, joinPreview, palette, rasterFile } from "./fixtures.js"
import { useLiveServer } from "./live-server.js"

useLiveServer()

const origin = "http://127.0.0.1:8788"
const api = "/api/live/sessions"
const heading = (page, name) => page.frameLocator("iframe").getByRole("heading", { name })
const button = (page, name) => page.getByRole("button", { name, exact: true })
async function expectManualCopy(field) {
  await expect(field).toBeFocused()
  await expect(field).toBeInViewport()
  expect(await field.evaluate(input => input.readOnly && input.value.length > 0 &&
    input.selectionStart === 0 && input.selectionEnd === input.value.length)).toBe(true)
}
const roomLink = async (page) => {
  await button(page, "Copy live preview link").click()
  const field = page.getByLabel("Link to copy")
  await expectManualCopy(field)
  return field.inputValue()
}

async function send(request, path, data, { bearer, method = "POST", from = origin } = {}) {
  return request.fetch(api + path, {
    method, data,
    headers: { Origin: from, ...(bearer && { Authorization: "Bearer " + bearer }) },
  })
}

async function expectWindowFit(page, expanded = false) {
  await expect.poll(() => page.locator("iframe").evaluate((frame, expanded) => {
    const { left, top, right, bottom } = frame.getBoundingClientRect()
    const start = expanded ? 0 : document.querySelector(".live-viewer-header").getBoundingClientRect().bottom
    const root = document.documentElement
    return [left, top - start, innerWidth - right, innerHeight - bottom,
      root.scrollWidth - innerWidth, root.scrollHeight - innerHeight].map(value => Math.round(Math.abs(value)))
  }, expanded)).toEqual([0, 0, 0, 0, 0, 0])
}

// The connection label must never push the editor's actions onto another line.
async function previewControls(page) {
  const original = page.viewportSize()
  const layouts = {}
  await page.evaluate(() => document.fonts.ready)
  async function measure(width, largeText = false) {
    await page.setViewportSize({ width, height: 800 })
    const section = page.locator(".preview-section")
    const layout = await section.evaluate(root => {
      const top = root.getBoundingClientRect().top
      const position = el => {
        const box = el.getBoundingClientRect()
        return [box.left, box.top - top, box.width, box.height].map(Math.round)
      }
      return {
        fields: [...root.querySelectorAll(".design-toolbar select")].map(position),
        actions: [...root.querySelectorAll(".design-toolbar .palette-actions > button")].map(position),
        toggle: position(root.querySelector(".check-toggle")),
        summary: position(root.querySelector(".check-summary .check-mode, .check-summary strong")),
        overflow: document.documentElement.scrollWidth > innerWidth,
      }
    })
    const { fields, actions, toggle, summary, overflow } = layout
    expect(overflow).toBe(false)
    expect(actions).toHaveLength(4)
    expect(new Set(actions.map(rect => rect[1])).size).toBe(largeText ? 4 : width < 768 ? 2 : 1)
    if (width >= 1280) expect(actions[0][1]).toBe(fields[0][1])
    expect(toggle[0] + toggle[2] <= summary[0] || toggle[1] + toggle[3] <= summary[1]).toBe(true)
    return layout
  }
  for (const width of [320, 375, 768, 1024, 1280, 1440]) layouts[width] = await measure(width)
  if (page.context().browser()?.browserType().name() === "chromium") {
    const session = await page.context().newCDPSession(page)
    await session.send("Page.setFontSizes", { fontSizes: { standard: 32 } })
    layouts.enlarged = await measure(320, true)
    await session.send("Page.setFontSizes", { fontSizes: { standard: 16 } })
    await session.detach()
  }
  await page.setViewportSize(original)
  return layouts
}

test("shared previews fill the window and can switch to the editor's device size", async ({ page, browser }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("Clipboard denied")) } })
  })
  await page.goto(designShareUrl(fixture({ template: "event" }), origin))
  await expect(button(page, "Share preview")).toBeVisible()
  const beforeSharing = await previewControls(page)
  await button(page, "Share preview").click()
  const dialog = page.getByRole("dialog")
  await expect(dialog.getByRole("heading", { name: "Share preview" })).toBeFocused()
  await enableLivePreview(dialog)
  await button(dialog, "Start session").click()
  await expect(dialog.getByText("Connected", { exact: true })).toBeVisible()
  await expect(button(dialog, "Copy live preview link")).toBeFocused()
  const href = await roomLink(dialog)
  await button(dialog, "Done").click()
  await expect(button(page, "Close live chat")).toBeFocused()
  const guest = await browser.newPage()
  try {
    await joinPreview(guest, href, "Riley")
    const site = guest.frameLocator("iframe")
    await expect(site.locator("h1")).toHaveText("A one-day forum on open neighborhood data.")
    await button(guest, "Close live chat").click()
    await button(page, "Close live chat").click()
    await expect(page.locator(".preview-heading .live-status")).toHaveText("Connected")
    expect(await previewControls(page)).toEqual(beforeSharing)
    await page.setViewportSize({ width: 320, height: 568 })
    await button(page, "Customize website").click()
    const panel = page.locator("#website-customizer")
    const field = panel.getByLabel("Main heading", { exact: true })
    await field.fill("Spring festival")
    await expect(site.locator("h1")).toHaveText("Spring festival")
    await panel.evaluate(el => el.scrollIntoView({ block: "start" }))
    const launcher = await button(page, "Live chat").boundingBox()
    for (const name of ["Reset text", "Fit to screen", "Done"]) {
      const control = button(panel, name)
      await expect(control).toBeInViewport({ ratio: 1 })
      const box = await control.boundingBox()
      expect(box.x + box.width).toBeLessThanOrEqual(launcher.x)
    }
    await button(panel, "Fit to screen").click()
    await expect(page.frameLocator("dialog[open] iframe").locator("h1")).toHaveText("Spring festival")
    await button(page, "Close fullscreen preview").click()
    await expect(field).toBeFocused()
    await button(panel, "Done").click()
    await page.setViewportSize({ width: 1280, height: 800 })
    await expect(button(guest, "Live chat")).toBeVisible()
    for (const [width, height] of [[1920, 950], [1280, 720], [768, 1024], [320, 720], [844, 390]]) {
      await guest.setViewportSize({ width, height })
      await expectWindowFit(guest)
      expect(await site.locator("html").evaluate(root => root.scrollWidth <= root.clientWidth)).toBe(true)
      await site.getByText("Back to top").click({ trial: true })
    }
    const email = site.getByLabel("Your email")
    await email.fill("check@example.test")
    await button(guest, "Hide preview toolbar").click()
    await expectWindowFit(guest, true)
    await guest.setViewportSize({ width: 375, height: 812 })
    await expectWindowFit(guest, true)
    await button(guest, "Show preview toolbar").click()
    await expectWindowFit(guest)
    await expect(email).toHaveValue("check@example.test")

    await guest.setViewportSize({ width: 1280, height: 800 })
    await page.getByLabel("Viewport").selectOption("mobile")
    await expect(guest.locator("iframe")).toHaveAttribute("width", "375")
    await expectWindowFit(guest)
    await button(guest, "Match editor").click()
    await expect.poll(() => guest.locator("iframe").evaluate(frame => frame.clientWidth)).toBe(375)
    await page.getByLabel("Viewport").selectOption("1080p")
    await expect.poll(() => guest.locator("iframe").evaluate(frame => [frame.clientWidth, frame.clientHeight])).toEqual([1920, 1080])
    const box = await guest.locator("iframe").boundingBox()
    expect(box.width / box.height).toBeCloseTo(16 / 9)
    expect(box.y + box.height).toBeLessThanOrEqual(800)
    await button(guest, "Fit window").click()
    await expectWindowFit(guest)
    await button(page, "Share preview").click()
    await expect(dialog.getByRole("heading", { name: "Share preview" })).toBeFocused()
    await button(dialog, "Revoke link").click()
    await expect(button(dialog, "Cancel")).toBeFocused()
    await page.keyboard.press("Escape")
    await expect(button(dialog, "Revoke link")).toBeFocused()
    await button(dialog, "End session").click()
    await expect(button(dialog, "Cancel")).toBeFocused()
    await button(dialog, "Cancel").click()
    await expect(button(dialog, "End session")).toBeFocused()
    await button(dialog, "End session").click()
    await button(dialog, "Confirm end session").click()
    await expect(button(dialog, "Done")).toBeFocused()
    await expect(guest.locator("iframe")).toHaveCount(0)
  } finally { await guest.close() }
})

test("editor shares to separate mobile and desktop viewers and restores after reload", async ({ page, browser, request }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("Clipboard denied")) } })
  })
  await page.goto(designShareUrl(fixture(), origin))
  await button(page, "Share preview").click()
  const dialog = page.getByRole("dialog")
  await enableLivePreview(dialog)
  await button(dialog, "Start session").click()
  await expect(dialog.getByText("Connected", { exact: true })).toBeVisible()
  const href = await roomLink(dialog)
  const { id, viewer } = readLiveFragment(new URL(href).hash)
  const path = "/" + id
  await button(dialog, "Done").click()

  const firstContext = await browser.newContext({ viewport: { width: 320, height: 720 }, colorScheme: "dark" })
  const secondContext = await browser.newContext()
  try {
    const first = await firstContext.newPage()
    let viewerSocket
    let gapInjected = false
    let resync = false
    await first.routeWebSocket(/\/socket$/, (socket) => {
      viewerSocket = socket
      const server = socket.connectToServer()
      socket.onMessage((message) => {
        if (JSON.parse(message).type === "resync") resync = true
        server.send(message)
      })
      server.onMessage((message) => {
        const event = JSON.parse(message)
        if (event.type === "delta" && !gapInjected) {
          gapInjected = true
          socket.send(JSON.stringify({ ...event, baseVersion: event.baseVersion + 1 }))
        } else socket.send(message)
      })
    })
    await joinPreview(first, href, "Riley")
    await expect(first.getByText("Connected", { exact: true })).toBeVisible()
    expect(new URL(first.url()).hash).toBe("")
    await expect(first.getByRole("button", { name: "Generate palette" })).toHaveCount(0)
    await expect(first.locator("html")).toHaveAttribute("data-theme", "dark")
    expect(await first.evaluate(() => document.documentElement.scrollWidth)).toBe(320)

    await page.getByLabel("Template").selectOption("portfolio")
    await page.getByLabel("Viewport").selectOption("mobile")
    await page.locator("#heading-font").selectOption("serif")
    await page.locator("#role-background").selectOption("2")
    await expect(heading(first, "I build tools for curious people.")).toBeVisible()
    await expect(first.locator("iframe")).toHaveAttribute("width", "375")
    await expect(first.frameLocator("iframe").locator("body")).toHaveCSS("background-color", "rgb(166, 146, 220)")
    await expect(heading(first, "I build tools for curious people.")).toHaveCSS("font-family", "Georgia, serif")
    expect(resync).toBe(true)
    await viewerSocket.close({ code: 1011 })
    await expect(first.getByText("Showing the last received preview.")).toBeVisible()
    await expect(first.getByText("Connected", { exact: true })).toBeVisible()

    const second = await secondContext.newPage()
    await joinPreview(second, href, "Sam")
    await expect(heading(second, "I build tools for curious people.")).toBeVisible()
    await second.reload()
    await expect(second.getByText("Connected", { exact: true })).toBeVisible()
    await page.reload()
    await expect(page.getByLabel("Template")).toHaveValue("portfolio")
    await expect(page.getByLabel("Viewport")).toHaveValue("mobile")
    await expect(heading(first, "I build tools for curious people.")).toBeVisible()

    const join = await send(request, path + "/join", { viewer, name: "Alex", participantKey: secret() })
    const { grant } = await join.json()
    const denied = await send(request, path + "/artifact", { format: "design.json", copy: false }, { bearer: grant })
    expect(denied.status()).toBe(403)

    await button(page, "Share preview").click()
    await expect(dialog.getByText("2 viewers")).toBeVisible()
    await dialog.getByText("Advanced settings").click()
    await dialog.getByLabel("Allow HTML and CSS exports").check()
    await dialog.getByLabel("Allow Figma-compatible Design JSON").check()
    await dialog.getByLabel("Allow app-provided copy").check()
    await button(dialog, "Apply live settings").click()
    await expect(dialog.getByText("Live settings updated.")).toBeVisible()
    await expectWindowFit(first)
    await button(first, "Exports").click()
    await first.evaluate(() => Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async () => { throw new Error("Denied") } },
    }))
    await button(first, "Copy Design JSON").click()
    const exported = first.getByLabel("Export text")
    await expectManualCopy(exported)
    expect(JSON.parse(await exported.inputValue()).template).toBe("portfolio")
    await expect(button(first, "Download Website ZIP")).toBeVisible()
    const download = first.waitForEvent("download")
    await button(first, "Download Website ZIP").click()
    expect((await download).suggestedFilename()).toBe("website.zip")
    await expect(exported).toHaveCount(0)

    const response = await send(request, path + "/artifact", { format: "website.zip", copy: false }, { bearer: grant })
    expect(response.ok()).toBe(true)
    const zip = unzipSync(new Uint8Array(await response.body()))
    expect(JSON.parse(strFromU8(zip["design.json"])).template).toBe("portfolio")
    expect(zip["assets/DM-Sans-OFL.txt"]).toBeTruthy()
    await dialog.getByLabel("Allow Figma-compatible Design JSON").uncheck()
    await button(dialog, "Apply live settings").click()
    await expect(button(first, "Download Website ZIP")).toHaveCount(0)
    expect((await send(request, path + "/artifact", { format: "website.zip", copy: false }, { bearer: grant })).status()).toBe(403)

    await second.close()
    await expect(dialog.getByText("1 viewer")).toBeVisible()
    await dialog.getByLabel("Password").selectOption("set")
    await dialog.getByLabel("Session password").fill("test preview password")
    await button(dialog, "Apply live settings").click()
    await expect(first.getByText("Password required", { exact: true })).toBeVisible()
    expect((await send(request, path + "/artifact", { format: "index.html", copy: false }, { bearer: grant })).status()).toBe(401)
    await first.getByLabel("Session password").fill("test preview password")
    await button(first, "Join session").click()
    await expect(heading(first, "I build tools for curious people.")).toBeVisible()
    await first.reload()
    await expect(first.getByText("Password required", { exact: true })).toBeVisible()
    await first.getByLabel("Session password").fill("test preview password")
    await button(first, "Join session").click()
    await expect(first.getByText("Connected", { exact: true })).toBeVisible()

    await button(dialog, "Revoke link").click()
    await button(dialog, "Confirm revoke link").click()
    await expect(first.getByText("Revoked", { exact: true })).toBeVisible()
    await expect(first.locator("iframe")).toHaveCount(0)
    await first.goto(href)
    await expect(first.getByText("Revoked", { exact: true })).toBeVisible()
    expect((await send(request, path + "/join", { viewer: secret() })).status()).toBe(404)
  } finally {
    await firstContext.close()
    await secondContext.close()
  }
})

test("live viewers follow customized designs and resets while uploaded artwork stays local", async ({ page, browser, request }) => {
  const edits = []
  page.on("websocket", socket => socket.on("framesent", ({ payload }) => {
    const event = JSON.parse(payload)
    if (event.type === "publish") edits.push(event.changes)
  }))
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("Clipboard denied")) } })
  })
  const design = fixture({
    palette: assignColors(palette), template: "cafe", initialMode: "dark",
    gradient: { ...defaultGradient(palette.colors), target: "hero" },
    appearance: { buttonStyle: "pill" }, elementColors: { heading: "#123456" },
    media: { image: "study", logo: "orbit" },
  })
  await page.goto(designShareUrl(design, origin))
  await button(page, "Customize website").click()
  const panel = page.locator("#website-customizer")
  const tab = name => panel.getByRole("tab", { name, exact: true })
  await tab("Media").click()
  const inputs = panel.locator('input[type="file"]')
  const file = await rasterFile(page)
  await Promise.all([inputs.first().setInputFiles(file), inputs.last().setInputFiles(file)])
  const privateText = "Private upload description"
  await page.getByLabel("Image description").fill(privateText)
  const local = page.frameLocator("#website-viewport iframe")
  await expect(local.locator("img")).toHaveCount(2)
  await button(page, "Share preview").click()
  const dialog = page.getByRole("dialog")
  await expect(dialog.getByText(/uploaded images stay on this device/)).toBeVisible()
  await enableLivePreview(dialog)
  await dialog.getByText("Advanced settings").click()
  await dialog.getByLabel("Allow Figma-compatible Design JSON").check()
  const creation = page.waitForRequest(req => req.url() === origin + api && req.method() === "POST")
  await button(dialog, "Start session").click()
  const sent = (await creation).postDataJSON().state
  expect(sent.media).toEqual(design.media)
  expect(JSON.stringify(sent)).not.toMatch(/data:image|Private upload/)
  await expect(dialog.getByText("Connected", { exact: true })).toBeVisible()
  const href = await roomLink(dialog)
  const { id, viewer } = readLiveFragment(new URL(href).hash)
  await button(dialog, "Done").click()
  const guest = await browser.newPage()
  try {
    await joinPreview(guest, href, "Riley")
    const site = guest.frameLocator("iframe")
    await expect(heading(guest, "Coffee first. Stay for lunch.")).toHaveCSS("color", "rgb(18, 52, 86)")
    await expect(site.locator(".hero")).toHaveCSS("background-image", /linear-gradient/)
    await expect(site.locator("html")).toHaveAttribute("data-button-style", "pill")
    await expect(site.locator("#preview-dark-mode")).toBeChecked()
    await expect(site.locator("img")).toHaveCount(0)
    await expect(site.locator(".hero-art svg")).toBeVisible()
    await page.getByLabel("Image description").fill(privateText + " edited")
    await tab("Text").click()
    await panel.getByLabel("Main heading", { exact: true }).fill("Lunch & a latte")
    await page.getByLabel("Viewport").selectOption("1080p")
    await expect(guest.locator("iframe")).toHaveAttribute("width", "1920")
    await expect(guest.locator("iframe")).toHaveAttribute("height", "1080")
    await expect(heading(guest, "Lunch & a latte")).toBeVisible()
    expect(edits.length).toBeGreaterThan(0)
    expect(JSON.stringify(edits)).not.toMatch(/data:image|Private upload|imageUpload|logoUpload/)
    const { grant } = await (await send(request, "/" + id + "/join", { viewer, name: "Alex", participantKey: secret() })).json()
    const response = await send(request, "/" + id + "/artifact", { format: "design.json", copy: false }, { bearer: grant })
    expect(response.ok()).toBe(true)
    expect(await response.json()).toEqual({ ...design, viewport: "1080p", content: { heading: "Lunch & a latte" } })
    await page.reload()
    await expect(page.getByText("Connected", { exact: true })).toBeVisible()
    await expect(local.locator("img")).toHaveCount(2)
    await expect(local.getByRole("img", { name: privateText + " edited" })).toBeVisible()
    await button(page, "Customize website").click()
    await button(panel, "Reset text").click()
    await expect(button(dialog, "Cancel")).toBeFocused()
    await button(dialog, "Cancel").click()
    await expect(heading(guest, "Lunch & a latte")).toBeVisible()
    await button(panel, "Reset text").click()
    await button(dialog, "Confirm reset").click()
    await expect(heading(guest, "Coffee first. Stay for lunch.")).toBeVisible()
    await tab("Style").click()
    await button(panel, "Reset style").click()
    await button(dialog, "Confirm reset").click()
    await expect(site.locator("html")).toHaveAttribute("data-button-style", "solid")
    await expect(site.locator(".hero")).toHaveCSS("background-image", "none")
    await tab("Media").click()
    await button(panel, "Reset media").click()
    await button(dialog, "Confirm reset").click()
    await expect.poll(() => edits.some(delta => delta.media === null)).toBe(true)
    await expect(site.locator("img")).toHaveCount(0)
    await button(page, "Share preview").click()
    await button(dialog, "End session").click()
    await button(dialog, "Confirm end session").click()
    await expect(guest.getByText("Session ended", { exact: true })).toBeVisible()
  } finally {
    await guest.close()
  }
})

test("creation retry preserves the snapshot and policy, and access is scoped to each room", async ({ page, request }) => {
  const credentials = { id: secret(16), owner: secret(), viewer: secret() }
  const { id, owner, viewer } = credentials
  const path = "/" + id
  const body = { ...credentials, state: fixture({ template: "dashboard" }), settings: { hostName: "Morgan", html: true } }
  expect((await send(request, "", body, { from: "https://other.test" })).status()).toBe(403)
  const preflight = await request.fetch(api, {
    method: "OPTIONS", headers: { Origin: "http://127.0.0.1:4174", "Access-Control-Request-Method": "POST" },
  })
  expect(preflight.status()).toBe(204)
  expect(preflight.headers()["access-control-allow-origin"]).toBe("http://127.0.0.1:4174")
  const unnamed = await send(request, "", { ...body, settings: { hostName: "   " } })
  expect(unnamed.status()).toBe(400)
  expect(await unnamed.json()).toEqual({ code: "name_required" })
  const create = await send(request, "", body)
  expect(create.status()).toBe(201)
  const initial = await create.json()
  const retry = await send(request, "", { ...body, state: fixture(), settings: { figma: true } })
  expect(await retry.json()).toEqual(initial)
  expect((await send(request, "", { ...body, owner: secret() })).status()).toBe(404)
  expect((await send(request, "/" + secret(16) + "/join", { viewer })).status()).toBe(404)
  expect((await send(request, path + "/settings", { settings: {}, expectedPolicyVersion: 0 }, { bearer: owner, method: "PATCH" })).status()).toBe(409)
  expect((await send(request, path + "/settings", { settings: {}, expectedPolicyVersion: 1 }, { bearer: viewer, method: "PATCH" })).status()).toBe(404)
  expect((await send(request, path + "/join", { viewer, extra: "x".repeat(16384) })).status()).toBe(400)
  expect((await send(request, path + "/join", { viewer })).status()).toBe(400)
  const participantKey = secret()
  for (const name of [undefined, "   ", "Guest 1", "Alex (Host)", "Morgan", "x".repeat(25)]) {
    const rejected = await send(request, path + "/join", { viewer, participantKey, name })
    expect(rejected.status()).toBe(400)
    expect(await rejected.json()).toMatchObject({ code: "name_required" })
  }

  await joinPreview(page, liveUrl(origin + "?design=malformed", credentials), "Riley")
  await expect(heading(page, "Dispatch overview")).toBeVisible()
  expect((await send(request, path + "/end", {}, { bearer: owner })).ok()).toBe(true)
  await expect(page.getByText("Session ended", { exact: true })).toBeVisible()
  expect(await (await send(request, path + "/end", {}, { bearer: owner })).json()).toEqual({ code: "ended" })
})

test("socket authentication fences old owners and rejects stale revisions", async ({ page, request }) => {
  const credentials = { id: secret(16), owner: secret(), viewer: secret() }
  const path = "/" + credentials.id
  expect((await send(request, "", { ...credentials, state: fixture(), settings: { hostName: "Morgan" } })).status()).toBe(201)
  const { grant } = await (await send(request, path + "/join", { viewer: credentials.viewer, name: "Riley", participantKey: secret() })).json()
  await page.goto(origin + "/test-socket-harness")
  const open = (name, payload) => page.evaluate(({ name, path, payload }) => {
    window.sockets ??= {}
    const socket = new WebSocket("ws://" + location.host + "/api/live/sessions" + path + "/socket")
    const record = window.sockets[name] = { socket, messages: [], closed: 0 }
    socket.onopen = () => socket.send(JSON.stringify({ v: 1, ...payload }))
    socket.onmessage = ({ data }) => record.messages.push(JSON.parse(data))
    socket.onclose = ({ code }) => { record.closed = code }
  }, { name, path, payload })
  const messages = (name) => page.evaluate((key) => window.sockets[key].messages, name)
  const closed = (name) => page.evaluate((key) => window.sockets[key].closed, name)
  const frame = (name, payload) => page.evaluate(({ name, payload }) => {
    window.sockets[name].socket.send(JSON.stringify({ v: 1, ...payload }))
  }, { name, payload })

  const publish = { type: "publish", baseVersion: 1, requestId: secret(), changes: { viewport: "tablet" } }
  await open("unauthorized", publish)
  await expect.poll(() => closed("unauthorized")).toBe(1008)
  expect(await messages("unauthorized")).toEqual([])
  await open("viewer", { type: "auth", capability: grant })
  await expect.poll(() => messages("viewer")).toEqual(expect.arrayContaining([
    expect.objectContaining({ type: "snapshot", designVersion: 1 }),
  ]))
  const [snapshot] = await messages("viewer")
  expect(Object.keys(snapshot.state.palette)).toEqual(["colors", "roles"])
  await frame("viewer", { type: "chat_post", text: "Preview-only grant", requestId: secret() })
  await expect.poll(() => messages("viewer")).toEqual(expect.arrayContaining([
    expect.objectContaining({ type: "chat_error", code: "forbidden" }),
  ]))
  expect((await messages("viewer")).some(({ type }) => type === "chat_history")).toBe(false)
  expect((await messages("viewer")).find(({ type }) => type === "chat_info")).toMatchObject({ access: "none", self: { name: "Riley" } })
  await frame("viewer", publish)
  await expect.poll(() => messages("viewer")).toEqual(expect.arrayContaining([
    expect.objectContaining({ type: "error", code: "invalid" }),
  ]))
  await open("oldOwner", { type: "auth", capability: credentials.owner })
  await expect.poll(() => messages("oldOwner")).toEqual(expect.arrayContaining([
    expect.objectContaining({ type: "snapshot", designVersion: 1 }),
  ]))
  await open("owner", { type: "auth", capability: credentials.owner })
  await expect.poll(() => closed("oldOwner")).toBe(4406)
  await expect.poll(() => messages("owner")).toEqual(expect.arrayContaining([
    expect.objectContaining({ type: "snapshot", designVersion: 1 }),
  ]))
  await frame("owner", publish)
  await frame("owner", publish)
  await expect.poll(async () => (await messages("owner")).filter(({ type }) => type === "ack").length).toBe(2)
  await frame("owner", { ...publish, requestId: secret(), changes: { template: "portfolio" } })
  await expect.poll(() => messages("owner")).toEqual(expect.arrayContaining([
    expect.objectContaining({ type: "error", code: "conflict" }),
    expect.objectContaining({ type: "snapshot", designVersion: 2 }),
  ]))
  expect((await messages("viewer")).filter(({ type }) => type === "delta")).toEqual([
    expect.objectContaining({ baseVersion: 1, designVersion: 2, changes: { viewport: "tablet" } }),
  ])
})

test("a service outage keeps standard sharing and the editor usable", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("Clipboard denied")) } })
  })
  await page.route("**/api/live/sessions", (route) => route.fulfill({ status: 503, json: { code: "service_unavailable" } }))
  await page.goto(designShareUrl(fixture(), origin))
  await button(page, "Share preview").click()
  const dialog = page.getByRole("dialog")
  await dialog.getByLabel("Enable Live Preview").check()
  await expect(button(dialog, "Start session")).toBeDisabled()
  await dialog.getByLabel("Your display name").fill("   ")
  await expect(button(dialog, "Start session")).toBeDisabled()
  await dialog.getByLabel("Your display name").fill("Morgan")
  await button(dialog, "Start session").click()
  await expect(dialog.getByRole("alert")).toHaveText(/Live sharing is unavailable/)
  await button(dialog, "Copy preview link").click()
  await expect(dialog.getByLabel("Link to copy")).toHaveValue(/\?design=/)
  await expectManualCopy(dialog.getByLabel("Link to copy"))
  await button(dialog, "Done").click()
  await page.getByLabel("Template").selectOption("dashboard")
  await expect(heading(page, "Dispatch overview")).toBeVisible()
})

test("idle sessions expire through the alarm and authenticated joins receive the reason", async ({ page, request }) => {
  test.setTimeout(75000)
  const credentials = { id: secret(16), owner: secret(), viewer: secret() }
  const path = "/" + credentials.id
  expect((await send(request, "", { ...credentials, state: fixture(), settings: { hostName: "Morgan", durationMs: 60000, chatMode: "open" } })).status()).toBe(201)
  await joinPreview(page, liveUrl(origin, credentials), "Riley")
  await expect(page.getByText("Connected", { exact: true })).toBeVisible()
  await page.getByLabel("Chat message").fill("Temporary feedback")
  await button(page, "Send message").click()
  await expect(page.getByRole("log").getByText("Temporary feedback")).toBeVisible()
  await expect(page.getByText("Expired", { exact: true })).toBeVisible({ timeout: 65000 })
  await expect(page.locator("iframe")).toHaveCount(0)
  await expect(page.getByText("Temporary feedback")).toHaveCount(0)
  expect(await page.evaluate(() => Object.keys(localStorage).some(key => key.startsWith("color-scheme-live-guest-")))).toBe(false)
  const expired = await send(request, path + "/join", { viewer: credentials.viewer })
  expect(expired.status()).toBe(410)
  expect(await expired.json()).toEqual({ code: "expired" })
})

test("a live preview pauses across projects and reconnects to the latest design for its own project", async ({ page, browser }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("Denied")) } })
  })
  await page.goto(origin)
  const dialog = page.getByRole("dialog")
  await button(page, "Projects").click()
  await button(dialog, "New project").click()
  await dialog.getByLabel("Project name").fill("Public demo")
  await button(dialog, "Create project").click()
  await expect(page.locator(".project-sync")).toContainText("Saved locally")
  await page.locator("#design-template").selectOption("portfolio")
  await expect(page.locator(".project-sync")).toContainText("Version 2")
  await button(page, "Share preview").click()
  await enableLivePreview(dialog)
  await button(dialog, "Start session").click()
  await expect(dialog.getByText("Connected", { exact: true })).toBeVisible()
  const link = await roomLink(dialog)
  await button(dialog, "Done").click()
  const viewer = await browser.newPage()
  try {
    await joinPreview(viewer, link, "Riley")
    await expect(heading(viewer, "I build tools for curious people.")).toBeVisible()
    await button(page, "Close project").click()
    await expect(viewer.getByText(/Host offline/)).toBeVisible()
    await button(viewer, "Hide preview toolbar").click()
    await expect(viewer.getByText("Host offline", { exact: true })).toBeVisible()
    await expectWindowFit(viewer, true)
    await page.locator("#design-template").selectOption("travel")
    await button(page, "Customize website").click()
    await page.getByLabel("Main heading", { exact: true }).fill("Personal draft")
    await button(page, "Projects").click()
    await dialog.getByRole("button", { name: /^Open project Public demo\b/ }).click()
    await expect(viewer.getByText(/Host offline/)).toHaveCount(0)
    await expect(heading(viewer, "I build tools for curious people.")).toBeVisible()
    await expect(heading(viewer, "Personal draft")).toHaveCount(0)
    await button(page, "Customize website").click()
    await page.getByLabel("Main heading", { exact: true }).fill("New public copy")
    await expect(heading(viewer, "New public copy")).toBeVisible()
    await button(page, "Share preview").click()
    await button(dialog, "End session").click()
    await button(dialog, "Confirm end session").click()
    await expect(viewer.getByText("Session ended", { exact: true })).toBeVisible()
  } finally { await viewer.close() }
})
