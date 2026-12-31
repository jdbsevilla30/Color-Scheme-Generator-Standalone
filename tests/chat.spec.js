import { expect, test } from "@playwright/test"
import { designShareUrl } from "../src/design/sharing.js"
import { readLiveFragment, secret } from "../src/live/protocol.js"
import { fixture } from "./fixtures.js"

const button = (page, name) => page.getByRole("button", { name, exact: true })
const click = (page, name) => button(page, name).click()
const text = (page, value) => page.getByText(value, { exact: true })
const dock = page => page.getByRole("complementary", { name: "Live chat" })
const input = page => page.getByLabel("Chat message", { exact: true })
const access = (page, name) => dock(page).getByLabel("Chat access for " + name, { exact: true })
const chat = page => click(page, "Live chat")
const close = page => click(page, "Close live chat")
const people = page => dock(page).getByRole("button", { name: /^People/ }).click()
const messages = page => dock(page).getByRole("button", { name: /^Messages/ }).click()
const heading = page => page.frameLocator("iframe").locator("h1")

async function share(page, mode = "open") {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("Denied")) } })
  })
  await page.goto(designShareUrl(fixture(), "http://127.0.0.1:8788"))
  await click(page, "Share preview")
  const dialog = page.getByRole("dialog")
  await dialog.getByLabel("Enable Live Preview").check()
  await dialog.getByLabel("Session chat").selectOption(mode)
  await click(dialog, "Start session")
  await expect(text(dialog, "Connected")).toBeVisible()
  await click(dialog, "Copy live preview link")
  const href = await dialog.getByLabel("Link to copy").inputValue()
  await click(dialog, "Done")
  return href
}

async function end(page, revoke = false) {
  if (await dock(page).isVisible()) await close(page)
  await click(page, "Share preview")
  const dialog = page.getByRole("dialog")
  await click(dialog, revoke ? "Revoke link" : "End session")
  await click(dialog, revoke ? "Confirm revoke link" : "Confirm end session")
}

async function post(page, message) {
  await input(page).fill(message)
  await click(page, "Send message")
  await expect(text(dock(page), message)).toBeVisible()
  await expect(input(page)).toHaveValue("")
}

async function monitor(page) {
  const frames = []
  let server, client
  await page.routeWebSocket(/\/socket$/, socket => {
    client = socket
    const upstream = server = socket.connectToServer()
    upstream.onMessage(data => {
      frames.push(JSON.parse(data))
      socket.send(data)
    })
  })
  return {
    frames,
    disconnect: () => client.close({ code: 1011 }),
    send: event => server.send(JSON.stringify({ v: 1, ...event })),
  }
}

test("chat access is enforced on the server, survives reconnects and leaves the live design connected", async ({ page, browser }) => {
  const link = await share(page)
  const guest = await browser.newPage()
  const other = await browser.newPage()
  try {
    const wire = await monitor(guest)
    await guest.goto(link)
    await chat(guest)
    await people(guest)
    await guest.getByLabel("Your display name").fill("Casey")
    await click(guest, "Save name")
    await expect(dock(guest)).toContainText("Casey")
    await messages(guest)
    await post(guest, "Keep this card")
    await other.goto(link)
    await chat(other)
    await expect(text(dock(other), "Keep this card")).toBeVisible()
    await chat(page)
    await people(page)
    await access(page, "Casey").selectOption("read")
    await expect(input(guest)).toHaveCount(0)
    await expect(text(guest, "Read only · You can follow this conversation.")).toBeVisible()
    await post(other, "This stays visible")
    await expect(text(guest, "This stays visible")).toBeVisible()
    const id = wire.frames.find(event => event.type === "chat_info").self.id
    const prohibited = [
      { type: "chat_post", text: "Blocked message", requestId: secret(), author: "owner" },
      { type: "chat_react", messageId: 1, emoji: "👍" },
      { type: "chat_typing" },
      { type: "chat_name", name: "Someone else" },
      { type: "chat_access", id, access: "write" },
      { type: "chat_mode", mode: "open" },
    ]
    for (const event of prohibited) wire.send(event)
    const denials = () => wire.frames.filter(frame => frame.type === "chat_error" && frame.code === "forbidden").length
    await expect.poll(denials).toBe(prohibited.length)
    await expect(text(other, "Blocked message")).toHaveCount(0)
    await expect(access(page, "Casey")).toHaveValue("read")

    await access(page, "Casey").selectOption("none")
    await expect(text(guest, "Guest 1 · Preview only")).toBeVisible()
    await expect(dock(guest)).toHaveCount(0)
    await expect(button(guest, "Live chat")).toHaveCount(0)
    const start = wire.frames.length
    for (const event of prohibited) wire.send(event)
    await expect.poll(denials).toBe(2 * prohibited.length)
    await post(other, "Only the room should see this")
    await click(other, "React to message 1")
    await click(other, "Like")
    await expect(button(other, "Like (1)")).toBeVisible()
    await page.locator("#design-template").selectOption("portfolio")
    await expect(heading(guest)).toHaveText("I build tools for curious people.")
    await wire.disconnect()
    await expect(text(guest, "Showing the last received preview.")).toBeVisible()
    await expect(text(guest, "Guest 1 · Preview only")).toBeVisible()
    await guest.reload()
    await expect(text(guest, "Guest 1 · Preview only")).toBeVisible()
    await page.reload()
    await chat(page)
    await people(page)
    await expect(access(page, "Casey")).toHaveValue("none")
    const hidden = wire.frames.slice(start)
    expect(hidden.filter(event => ["chat_history", "chat_message", "chat_reactions", "chat_typing"].includes(event.type))).toEqual([])
    expect(hidden.filter(event => event.type === "chat_info").every(event => !event.people && !event.messages)).toBe(true)
    expect(JSON.stringify(hidden)).not.toContain("Only the room should see this")

    await access(page, "Casey").selectOption("write")
    await chat(guest)
    await expect(text(guest, "No messages yet")).toBeVisible()
    await post(guest, "I can participate again")
    await expect(text(other, "I can participate again")).toBeVisible()
    await end(page)
    await expect(text(guest, "Session ended")).toBeVisible()
    await expect(dock(guest)).toHaveCount(0)
    await expect(dock(other)).toHaveCount(0)
  } finally {
    await guest.close()
    await other.close()
  }
})

test("live messages, typing, reactions and element comments work between the editor and a small screen", async ({ page, browser }) => {
  const href = await share(page)
  const guest = await browser.newPage({ viewport: { width: 320, height: 720 }, colorScheme: "dark" })
  try {
    await guest.goto(href)
    await chat(guest)
    await expect(dock(guest)).toContainText("2 online")
    await click(guest, "Pin to preview")
    await heading(guest).click({ position: { x: 12, y: 10 } })
    await expect(button(guest, "Remove comment pin")).toContainText("Main heading")
    await input(guest).fill("Check the heading <b>here</b>")
    await input(guest).press("Enter")
    await expect(button(page, "Live chat")).toContainText("1")
    await chat(page)
    await expect(text(page, "Check the heading <b>here</b>")).toBeVisible()
    await expect(dock(page).locator("b")).toHaveCount(0)
    await click(page, "Main heading")
    await expect(heading(page)).toHaveAttribute("data-live-pin", "")
    await click(page, "Back to chat")
    await expect(heading(page)).not.toHaveAttribute("data-live-pin")
    await click(page, "React to message 1")
    await click(page, "Love")
    await expect(button(guest, "Love (1)")).toBeVisible()
    await input(page).fill("Looks good")
    await expect(text(guest, "Owner is typing…")).toBeVisible()
    await click(page, "Pin to preview")
    await page.frameLocator("iframe").getByText("Explore features").click()
    await click(page, "Send message")
    await expect(text(guest, "Looks good")).toBeVisible()
    await expect(text(guest, "Owner is typing…")).toHaveCount(0)
    await click(guest, "Button 1")
    await expect(guest.frameLocator("iframe").locator("[data-live-pin]")).toHaveText("Explore features")
    await guest.keyboard.press("Escape")
    await expect(dock(guest)).toBeVisible()
    await expect(guest.locator("iframe")).toHaveAttribute("sandbox", "allow-same-origin")
    await click(guest, "Pin to preview")
    await guest.getByLabel("Click an element or choose below").selectOption({ label: "Header" })
    await expect(button(guest, "Remove comment pin")).toContainText("Header")
    await click(guest, "Remove comment pin")
    expect(await guest.evaluate(() => document.documentElement.scrollWidth)).toEqual(320)
    expect(await dock(guest).evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
    expect(await guest.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain("Check the heading")
    await guest.reload()
    await chat(guest)
    await expect(text(guest, "Looks good")).toBeVisible()
    await expect(button(guest, "Love (1)")).toBeVisible()
    await page.locator("#design-template").selectOption("dashboard")
    await expect(heading(guest)).toHaveText("Dispatch overview")
    await click(guest, "Main heading")
    await expect(text(guest, "This element is unavailable in the current design.")).toBeVisible()
    await click(guest, "Back to chat")
    await end(page, true)
    await expect(text(guest, "Revoked")).toBeVisible()
    await expect(dock(guest)).toHaveCount(0)
    await expect(guest.locator("iframe")).toHaveCount(0)
  } finally { await guest.close() }
})

test("approval, room-wide pause, removal and restoration apply to every tab of one browser", async ({ page, browser, request }) => {
  const href = await share(page, "approval")
  const { id, viewer } = readLiveFragment(new URL(href).hash)
  const api = "/api/live/sessions/" + id
  const headers = { Origin: new URL(href).origin }
  const context = await browser.newContext()
  const guest = await context.newPage()
  const secondTab = await context.newPage()
  const other = await browser.newPage()
  try {
    await chat(page)
    await post(page, "Waiting for approvals")
    await close(page)
    const joined = guest.waitForResponse(response => response.url().endsWith("/join"))
    await guest.goto(href)
    const { grant } = await (await joined).json()
    await expect(text(guest, "Guest 1 · Chat needs owner approval")).toBeVisible()
    await expect(button(guest, "Live chat")).toHaveCount(0)
    await secondTab.goto(href)
    await expect(text(secondTab, "Guest 1 · Chat needs owner approval")).toBeVisible()
    await click(page, "Share preview")
    const dialog = page.getByRole("dialog")
    await expect(dialog).toContainText("1 viewer")
    await click(dialog, "Manage participants")
    await expect(access(page, "Guest 1")).toHaveValue("default")
    await access(page, "Guest 1").selectOption("write")
    await chat(guest)
    await chat(secondTab)
    await expect(text(guest, "Waiting for approvals")).toHaveCount(0)
    await post(secondTab, "Approved participant")
    await expect(text(guest, "Approved participant")).toBeVisible()
    await dock(page).getByLabel("Session chat").selectOption("off")
    await expect(dock(guest)).toHaveCount(0)
    await expect(button(secondTab, "Live chat")).toHaveCount(0)
    await expect(heading(guest)).toBeVisible()
    await close(page)
    await click(page, "Manage participants")
    await dock(page).getByLabel("Session chat").selectOption("approval")
    await chat(guest)
    await expect(text(guest, "Approved participant")).toBeVisible()

    await click(page, "Remove Guest 1 from preview")
    await click(page, "Confirm removal")
    for (const tab of [guest, secondTab]) {
      await expect(text(tab, "Removed from session")).toBeVisible()
      await expect(tab.locator("iframe")).toHaveCount(0)
      await expect(dock(tab)).toHaveCount(0)
    }
    await guest.reload()
    await expect(text(guest, "Removed from session")).toBeVisible()
    const artifact = await request.post(api + "/artifact", {
      headers: { ...headers, Authorization: "Bearer " + grant }, data: { format: "design.json", copy: false },
    })
    expect(artifact.status()).toEqual(410)
    expect(await artifact.json()).toEqual({ code: "removed" })
    await other.goto(href)
    await expect(text(other, "Guest 2 · Chat needs owner approval")).toBeVisible()
    await expect(button(other, "Live chat")).toHaveCount(0)
    await click(page, "Restore preview only")
    await expect(access(page, "Guest 1")).toHaveValue("none")
    await guest.reload()
    await expect(text(guest, "Guest 1 · Preview only")).toBeVisible()
    await access(page, "Guest 1").selectOption("read")
    await chat(guest)
    await expect(input(guest)).toHaveCount(0)
    await expect(text(guest, "Approved participant")).toHaveCount(0)
    await messages(page)
    await post(page, "All set")
    await expect(text(guest, "All set")).toBeVisible()
    await expect(button(other, "Live chat")).toHaveCount(0)
    await end(page)
    await expect(text(guest, "Session ended")).toBeVisible()
    const after = await request.post(api + "/join", { headers, data: { viewer, participantKey: secret() } })
    expect(await after.json()).toEqual({ code: "ended" })
  } finally {
    await context.close()
    await other.close()
  }
})

test("chat can start off and restrictions survive password changes with tab-only storage", async ({ page, browser }) => {
  const href = await share(page, "off")
  const guest = await browser.newPage()
  try {
    await guest.addInitScript(() => {
      Object.defineProperty(window, "localStorage", { get() { throw new Error("Storage denied") } })
      Object.defineProperty(navigator, "locks", { get() { throw new Error("Locks denied") } })
    })
    const wire = await monitor(guest)
    await guest.goto(href)
    await expect(text(guest, "Guest 1 · Preview only")).toBeVisible()
    await expect(guest.locator("iframe")).toHaveAttribute("sandbox", "")
    await expect(button(guest, "Live chat")).toHaveCount(0)
    await click(page, "Manage participants")
    await expect(dock(page).getByLabel("Session chat")).toHaveValue("off")
    await dock(page).getByLabel("Session chat").selectOption("open")
    await chat(guest)
    await post(guest, "Getting started")
    await access(page, "Guest 1").selectOption("read")
    await expect(input(guest)).toHaveCount(0)
    expect(wire.frames.filter(frame => frame.type === "chat_history")).toHaveLength(1)
    await close(page)
    await click(page, "Share preview")
    const dialog = page.getByRole("dialog")
    await dialog.getByText("Advanced settings").click()
    await dialog.getByLabel("Password", { exact: true }).selectOption("set")
    await dialog.getByLabel("Session password").fill("chat test password")
    await click(dialog, "Apply live settings")
    await expect(text(guest, "Password required")).toBeVisible()
    await expect(dock(guest)).toHaveCount(0)
    await expect(guest.locator("iframe")).toHaveCount(0)
    await guest.reload()
    await guest.getByLabel("Session password").fill("chat test password")
    await click(guest, "Join session")
    await chat(guest)
    await expect(text(guest, "Getting started")).toBeVisible()
    await expect(input(guest)).toHaveCount(0)
    await expect(text(guest, "Read only · You can follow this conversation.")).toBeVisible()
    await click(dialog, "Done")
    await end(page)
    await expect(text(guest, "Session ended")).toBeVisible()
  } finally { await guest.close() }
})
