import { test, expect } from "@playwright/test"
import { projectSnapshot, randomId, ROLES } from "../src/projects/model.js"
import { TEMPLATES } from "../src/design/contract.js"
import { makeLibrary, invitation, projectLink } from "../src/projects/links.js"

function sample() {
  return projectSnapshot({ design: {
    version: 1, palette: {
      colors: ["#123456", "#ABCDEF"], locks: [false, false], seed: "#123456",
      harmony: "analogic", roles: { background: 1, text: 0, surface: 1, accent: 0 },
    },
  } })
}

test("cloud boundaries, roles, concurrency, private uploads and revocation", async ({ request, baseURL }) => {
  const owner = makeLibrary()
  const projectId = randomId()
  const path = "/api/projects/" + owner.space
  async function send(action, payload = {}, who = owner, status = 200, origin = baseURL) {
    const r = await request.post(path, {
      headers: { Origin: origin, Authorization: "Bearer " + who.token },
      data: { projectId, action, ...payload, grant: who.grant },
    })
    const result = await r.json()
    expect(r.status(), JSON.stringify(result.message)).toBe(status)
    return result
  }
  await send("initialize", {}, owner, 403, "https://foreign.invalid")
  await send("initialize")
  await send("initialize", {}, makeLibrary(), 403)
  const snapshot = sample()
  snapshot.design.media = { logo: "peak", imageUpload: "private upload", imageAlt: "private text" }
  const create = await send("create", { snapshot, name: "Spring", author: "A" })
  expect(create.project.snapshot.design.media).toEqual({ logo: "peak" })
  const grants = {}
  for (const role of ["viewer", "commenter", "editor"]) {
    const grant = randomId()
    const { token, digest } = await invitation(owner, projectId, grant)
    grants[role] = { grant, token }
    const issued = await send("issue", { role, id: grant, digest })
    expect(JSON.stringify(issued)).not.toContain(digest)
    const doc = await send("read", {}, grants[role])
    expect(doc.project.role).toBe(role)
    expect(doc.project.links).toBeUndefined()
    expect(doc.library).toBeUndefined()
    await send("list", {}, grants[role], 403)
    await send("read", { projectId: randomId() }, grants[role], 403)
    await send("rename", { name: "Changed" }, grants[role], 403)
    await send("delete", { seq: 4 }, grants[role], 403)
    await send("issue", { role: "editor", id: randomId(), digest }, grants[role], 403)
    await send("restore", { base: 1, revision: 1, author: "A" }, grants[role], 403)
  }
  const comment = { author: "Reviewer", topic: "palette", text: "Keep this blue", swatch: 0, id: randomId(), base: 1 }
  const edit = { snapshot: sample(), base: 1, author: "Alex" }
  edit.snapshot.design.template = "travel"
  for (const role of ["viewer", "commenter"]) {
    await send("save", { ...edit, role: "owner" }, grants[role], 403)
    await send("version", { revision: 1 }, grants[role], 403)
  }
  await send("comment", comment, grants.viewer, 403)
  const posted = await send("comment", comment, grants.commenter)
  expect(posted.project.threads[0].messages[0].role).toBe("commenter")
  await send("resolve", { thread: comment.id, resolved: true }, grants.commenter, 403)
  await send("reply", { thread: comment.id, author: "A", id: randomId(), text: "Done" }, grants.editor)
  const updated = await send("save", edit, grants.editor)
  expect(updated.project.revision).toBe(2)
  expect(updated.project.versions[0].role).toBe("editor")
  await send("save", edit, owner, 409)
  await send("save", { ...edit, base: 2, snapshot: {} }, grants.editor, 400)
  await send("comment", { ...comment, text: "A".repeat(40000) }, grants.editor, 400)
  await send("revoke", { id: grants.editor.grant })
  await send("read", {}, grants.editor, 403)
  await send("save", { ...edit, base: 2 }, grants.editor, 403)
  const restored = await send("restore", { author: "A", base: 2, revision: 1 })
  expect(restored.project.revision).toBe(3)
  expect(restored.project.snapshot.design.template).toBe("saas")
  expect(restored.project.threads[0].messages).toHaveLength(2)
  expect((await send("version", { revision: 2 })).snapshot.design.template).toBe("travel")
  await send("delete", { seq: restored.project.seq })
  await send("read", {}, grants.viewer, 403)
  expect((await send("list")).library.projects).toEqual([])
})

const button = (page, name) => page.getByRole("button", { name, exact: true })
const label = (page, name) => page.getByLabel(name, { exact: true })
const dialog = page => page.getByRole("dialog")
const title = (page, name) => page.getByRole("heading", { name, exact: true })
const status = page => page.locator(".project-sync")
const template = page => page.locator("#design-template")
const viewport = page => page.locator("#design-viewport")

// Reuse one test library for distinct projects. The Worker limits the number
// of libraries created per minute, including in the local simulator.
let libraryLink
test.beforeAll(async ({ request, baseURL }) => {
  const owner = makeLibrary()
  const response = await request.post("/api/projects/" + owner.space, {
    headers: { Origin: baseURL, Authorization: "Bearer " + owner.token },
    data: { action: "initialize" },
  })
  expect(response.status()).toBe(200)
  libraryLink = projectLink(baseURL, owner)
})

async function startCloud(page, name) {
  await page.goto(libraryLink)
  await button(page, "Connect library").click()
  await button(page, "New project").click()
  await label(page, "Project name").fill(name)
  await button(page, "Create project").click()
  await expect(title(page, name)).toBeVisible()
  await expect(status(page)).toContainText("Saved to cloud")
}

async function invite(page, role) {
  await button(page, "Create link for " + role).click()
  await expect(button(page, "Show link for " + role)).toBeVisible()
  const link = await label(page, ROLES[role] + " link").inputValue()
  expect(new URL(link).hash).toMatch(/^#project=/)
  expect(new URL(link).search).toBe("")
  return link
}

async function editorPage(browser, owner) {
  await button(owner, "Share project").click()
  const link = await invite(owner, "editor")
  await button(owner, "Close projects").click()
  const editor = await browser.newPage()
  await editor.goto(link)
  await expect(status(editor)).toContainText("Saved to cloud")
  await expect(owner.locator(".project-bar")).toContainText("2 online")
  return editor
}

test("owner sync across devices restores a folder and authorizes an independent editor", async ({ page, browser }) => {
  await startCloud(page, "Aster")
  await button(page, "Projects").click()
  await button(page, "New folder").click()
  await label(page, "Folder name").fill("Summit")
  await button(page, "Create folder").click()
  await button(page, "Manage project Aster").waitFor({ state: "hidden" })
  await dialog(page).getByRole("button", { name: /All projects/ }).click()
  await button(page, "Manage project Aster").click()
  await label(page, "Folder").selectOption({ label: "Summit" })
  await button(page, "Save changes").click()
  await expect(dialog(page)).toContainText("Project updated.")
  await button(page, "Sync devices").click()
  await button(page, "Show private link").click()
  const libraryLink = await label(page, "Private library link").inputValue()
  const device = await browser.newPage()
  await device.goto(libraryLink)
  await button(device, "Connect library").click()
  expect(device.url()).not.toContain(new URL(libraryLink).hash)
  await device.getByRole("button", { name: /^Summit/ }).click()
  await button(device, /^Open project Aster/).click()
  await expect(device.locator(".project-bar")).toContainText("Owner")
  await button(page, "Close projects").click()
  await template(device).selectOption("travel")
  await expect(template(page)).toHaveValue("travel")
  await device.close()
  const editor = await editorPage(browser, page)
  await expect(button(editor, "Share project")).toHaveCount(0)
  await expect(editor.locator(".project-bar")).toContainText("Editor")
  await expect(editor).toHaveURL(/\/#project$/)
  await button(editor, "Copy palette link").focus()
  await editor.keyboard.press("Tab")
  await editor.keyboard.press("Enter")
  await expect(editor.locator("#tools-title")).toBeFocused()
  await expect(editor).toHaveURL(/\/#project$/)
  await editor.reload()
  await expect(template(editor)).toHaveValue("travel")
  await button(editor, "Guest, edit display name").click()
  await label(editor, "Display name for edits and comments").fill("Alex")
  await button(editor, "Save name").click()
  await expect(button(editor, "Alex, edit display name")).toBeFocused()
  await button(editor, "Customize website").click()
  await label(editor, "Main heading").fill("Move with the light")
  await expect(page.frameLocator("#website-viewport iframe").getByRole("heading", { name: "Move with the light" })).toBeVisible()
  await editor.getByRole("tab", { name: "Media" }).click()
  await expect(label(editor, "Choose logo")).toHaveCount(0)
  await expect(editor.getByText(/Cloud projects use preset artwork/)).toBeVisible()
  await button(page, "History").click()
  await expect(dialog(page)).toContainText("Alex (Editor)")
  await button(page, /^Preview version 1 /).click()
  await button(page, "Restore version 1").click()
  await expect(template(editor)).toHaveValue("saas")
  await expect(editor.locator(".project-bar")).toContainText("Version 4")
  await button(page, "Share").click()
  await button(page, "Revoke editor link").click()
  await button(page, "Confirm revoke").click()
  await expect(title(editor, "Project unavailable")).toBeVisible()
  await editor.reload()
  await expect(title(editor, "Couldn’t open project")).toBeVisible()
  await editor.close()
})

test("read-only and commenter links show the same design, feedback, resolution and independent revocation", async ({ page, browser }) => {
  await startCloud(page, "Garden")
  await button(page, "Share project").click()
  const viewerLink = await invite(page, "viewer")
  const commentLink = await invite(page, "commenter")
  const viewer = await browser.newPage({ viewport: { width: 320, height: 720 }, colorScheme: "dark" })
  const reviewer = await browser.newPage()
  await viewer.goto(viewerLink)
  await reviewer.goto(commentLink)
  await expect(title(viewer, "Garden")).toBeVisible()
  await expect(label(viewer, "Comment")).toHaveCount(0)
  await expect(button(reviewer, "Generate palette")).toHaveCount(0)
  await expect(label(viewer, "Review width")).toHaveValue("fit")
  await expect(viewer.locator(".project-preview iframe")).toHaveAttribute("width", "320")
  await label(viewer, "Review width").selectOption("original")
  await expect(viewer.locator(".project-preview iframe")).toHaveAttribute("width", "1440")
  expect(await viewer.locator("html").evaluate(html => html.scrollWidth)).toBe(320)
  await label(reviewer, "Display name").fill("Sam")
  await label(reviewer, "Comment on").selectOption("color-0")
  await label(reviewer, "Comment").fill("Is this green in the footer?")
  await button(page, "Close projects").click()
  await template(page).selectOption("travel")
  await expect(reviewer.getByText(/design changed while you were writing/)).toBeVisible()
  await expect(button(reviewer, "Post comment")).toBeDisabled()
  await expect(label(reviewer, "Comment")).toHaveValue("Is this green in the footer?")
  await button(reviewer, "Use version 2").click()
  await button(reviewer, "Post comment").click()
  await expect(viewer.getByText("Is this green in the footer?")).toBeVisible()
  await expect(viewer.locator(".project-topic")).toContainText("v2")
  await expect(button(reviewer, "Resolve")).toHaveCount(0)
  await button(page, "Comments").click()
  await expect(dialog(page)).toContainText("Sam")
  await expect(dialog(page)).toContainText("#17362C")
  await button(page, "Reply").click()
  await label(page, "Reply").fill("Yes, and in the header.")
  await button(page, "Post reply").click()
  await expect(reviewer.getByText("Yes, and in the header.")).toBeVisible()
  await button(page, "Resolve").click()
  await button(viewer, "Resolved (1)").click()
  await expect(viewer.getByText("Is this green in the footer?")).toBeVisible()
  await button(page, "Share").click()
  await button(page, "Revoke commenter link").click()
  await button(page, "Confirm revoke").click()
  await expect(title(reviewer, "Project unavailable")).toBeVisible()
  await expect(title(viewer, "Garden")).toBeVisible()
  await button(page, "Close projects").click()
  await template(page).selectOption("portfolio")
  await expect(viewer.frameLocator("iframe").getByRole("heading", { name: "I build tools for curious people." })).toBeVisible()
  await reviewer.close()
  await viewer.close()
})

test("offline edits rebase independent changes and require an explicit choice for overlapping edits", async ({ page, browser }) => {
  await startCloud(page, "Creek")
  const editor = await editorPage(browser, page)
  async function overlap(local, remote) {
    await editor.context().setOffline(true)
    await template(editor).evaluate(field => field.scrollIntoView({ block: "center" }))
    await template(editor).selectOption(local)
    await expect(status(editor)).toContainText("Changes pending")
    await expect(status(editor).getByRole("status")).toBeInViewport({ ratio: 1 })
    await expect(button(editor, "Sync options")).toBeInViewport({ ratio: 1 })
    await button(editor, "Sync options").click()
    await expect(button(editor, "Retry sync")).toBeInViewport()
    await expect(button(editor, "Save a copy")).toBeInViewport()
    await button(editor, "Retry sync").click()
    await template(page).selectOption(remote)
    await expect(status(page)).toContainText("Saved to cloud")
    await editor.context().setOffline(false)
    await expect(editor.getByText("Two people changed the same setting.")).toBeVisible({ timeout: 10000 })
    const difference = editor.getByRole("row").filter({ hasText: "Template" })
    await expect(difference).toContainText(["Template", TEMPLATES[local], TEMPLATES[remote]].join(""))
    await expect(editor.locator(".project-warning")).toContainText("replaces the entire latest design")
    await expect(template(editor)).toHaveValue(local)
    await expect(template(page)).toHaveValue(remote)
  }
  await editor.context().setOffline(true)
  await viewport(editor).selectOption("tablet")
  await expect(status(editor)).toContainText("Changes pending")
  await template(page).selectOption("travel")
  await expect(status(page)).toContainText("Version 2")
  await editor.context().setOffline(false)
  await expect(template(editor)).toHaveValue("travel", { timeout: 10000 })
  await expect(viewport(page)).toHaveValue("tablet")
  await overlap("saas", "portfolio")
  await editor.reload()
  await expect(editor.getByText("Two people changed the same setting.")).toBeVisible()
  await button(editor, "Use latest").click()
  await expect(template(editor)).toHaveValue("portfolio")
  await overlap("travel", "pricing")
  await button(editor, "Keep my design").click()
  await expect(template(page)).toHaveValue("travel")
  await overlap("dashboard", "saas")
  await button(editor, "Save a copy").click()
  await button(editor, "Create project").click()
  await expect(title(editor, "Creek copy")).toBeVisible()
  await expect(status(editor)).toContainText("Saved locally")
  await expect(template(editor)).toHaveValue("dashboard")
  await expect(template(page)).toHaveValue("saas")
  await editor.close()
})

test("a cloud copy keeps the original artwork and its description off the network", async ({ page }) => {
  const bodies = []
  page.on("request", request => {
    if (new URL(request.url()).pathname.startsWith("/api/projects/")) bodies.push(request.postData() ?? "")
  })
  await page.goto("/")
  await button(page, "Projects").click()
  await button(page, "New project").click()
  await label(page, "Project name").fill("Local artwork")
  await button(page, "Create project").click()
  await expect(status(page)).toContainText("Saved locally")
  await button(page, "Customize website").click()
  await page.getByRole("tab", { name: "Media", exact: true }).click()
  const image = await page.locator("body").evaluate(body => {
    const canvas = body.ownerDocument.createElement("canvas")
    canvas.width = canvas.height = 20
    canvas.getContext("2d").fillRect(0, 0, 20, 20)
    return canvas.toDataURL().split(",")[1]
  })
  await label(page, "Choose hero image").setInputFiles({
    name: "private-art.png", mimeType: "image/png", buffer: Buffer.from(image, "base64"),
  })
  await label(page, "Image description").fill("Private artwork notes")
  await button(page, "Share project").click()
  await button(page, "Save cloud copy").click()
  await label(page, "Project name").fill("Public presets")
  await button(page, "Create project").click()
  await expect(dialog(page)).toContainText("Anyone with a link")
  await button(page, "Close projects").click()
  await expect(status(page)).toContainText("Saved to cloud")
  await expect(status(page)).toContainText("Version 1")
  await button(page, "Customize website").click()
  await page.getByRole("tab", { name: "Media", exact: true }).click()
  await expect(label(page, "Choose hero image")).toHaveCount(0)
  await button(page, "Projects").click()
  await button(page, "This device").click()
  await button(page, /^Open project Local artwork/).click()
  await expect(status(page)).toContainText("Saved locally")
  await button(page, "Customize website").click()
  await page.getByRole("tab", { name: "Media", exact: true }).click()
  await expect(label(page, "Image description")).toHaveValue("Private artwork notes")
  expect(bodies.join(" ")).toContain("Public presets")
  expect(bodies.join(" ")).not.toMatch(/imageUpload|data:image|Private artwork notes|private-art/)
})

test("cloud folders can come first and disconnecting closes other owner tabs without deleting the library", async ({ page, context }) => {
  await page.goto("/")
  await button(page, "Projects").click()
  await expect(button(page, "Cloud")).toBeEnabled()
  await button(page, "Cloud").click()
  await button(page, "New folder").click()
  await label(page, "Folder name").fill("New cloud folder")
  await button(page, "Create folder").click()
  await expect(dialog(page)).toContainText("Folder created.")
  await button(page, "New project").click()
  await expect(label(page, "Folder").locator("option:checked")).toHaveText("New cloud folder")
  await label(page, "Project name").fill("One")
  await button(page, "Create project").click()
  await expect(status(page)).toContainText("Saved to cloud")
  await page.reload()
  await expect(status(page)).toContainText("Saved to cloud")
  const other = await context.newPage()
  await other.goto("/")
  await button(other, "Projects").click()
  await button(other, "Cloud").click()
  await button(other, "Sync devices").click()
  await button(other, "Show private link").click()
  const link = await label(other, "Private library link").inputValue()
  await button(other, "Disconnect library").click()
  await button(other, "Disconnect this browser").click()
  await expect(title(page, "Project unavailable")).toBeVisible()
  await page.reload()
  await expect(button(page, "Saved sessions")).toBeVisible()
  await page.goto(link)
  await button(page, "Connect library").click()
  await button(page, /^Open project One/).click()
  await expect(status(page)).toContainText("Saved to cloud")
  await other.close()
})

test("two browsers merge simultaneous swatch changes and protect an unsubmitted color draft", async ({ page, browser }) => {
  await startCloud(page, "Swatches")
  const editor = await editorPage(browser, page)
  const enter = async (p, index, color) => {
    await button(p, "Edit color " + index).click()
    await label(p, "Hex for color " + index).fill(color)
  }
  try {
    await Promise.all([enter(page, 1, "#113355"), enter(editor, 2, "#337799")])
    await Promise.all([button(page, "Save color 1").click(), button(editor, "Save color 2").click()])
    for (const p of [page, editor]) {
      await expect(status(p)).toContainText("Version 3")
      await expect(button(p, "Copy color 1: #113355")).toBeVisible()
      await expect(button(p, "Copy color 2: #337799")).toBeVisible()
      await expect(p.getByText("Two people changed the same setting.")).toHaveCount(0)
    }
    await enter(editor, 2, "#5678BA")
    await enter(page, 2, "#2699AB")
    await button(page, "Save color 2").click()
    await expect(status(editor)).toContainText("Version 4")
    await button(editor, "Save color 2").click()
    await expect(editor.getByText(/Now #2699AB/)).toBeVisible()
    await expect(label(editor, "Hex for color 2")).toHaveValue("#5678BA")
    await label(editor, "Hex for color 2").press("Escape")
    await expect(button(editor, "Copy color 2: #2699AB")).toBeVisible()
    await expect(status(page)).toContainText("Version 4")
  } finally { await editor.close() }
})

test("viewer updates and revocation still work when the browser blocks WebSockets", async ({ page, browser }) => {
  await startCloud(page, "Pines")
  await button(page, "Share project").click()
  const link = await invite(page, "viewer")
  await button(page, "Close projects").click()
  const viewer = await browser.newPage()
  try {
    await viewer.addInitScript(() => Object.defineProperty(globalThis, "WebSocket", {
      configurable: true, get() { throw new Error("Blocked") },
    }))
    await viewer.goto(link)
    await expect(title(viewer, "Pines")).toBeVisible()
    await template(page).selectOption("portfolio")
    await expect(viewer.frameLocator("iframe").getByRole("heading", { name: "I build tools for curious people." })).toBeVisible({ timeout: 10000 })
    await button(page, "Share project").click()
    await button(page, "Revoke viewer link").click()
    await button(page, "Confirm revoke").click()
    await expect(title(viewer, "Project unavailable")).toBeVisible({ timeout: 18000 })
  } finally { await viewer.close() }
})

test("feedback on the visible draft waits for its own save without a false change warning", async ({ page }) => {
  await startCloud(page, "Olive")
  let release
  const wait = new Promise(resolve => { release = resolve })
  await page.route("**/api/projects/*", async route => {
    if (route.request().postDataJSON().action === "save") await wait
    await route.continue()
  })
  try {
    await button(page, "Edit color 1").click()
    await label(page, "Hex for color 1").fill("#4634AF")
    await button(page, "Save color 1").click()
    await button(page, "Comments").click()
    await label(page, "Comment on").selectOption("color-0")
    await expect(label(page, "Comment on").locator("option:checked")).toContainText("#4634AF")
    await label(page, "Comment").fill("Updated the first swatch")
    await button(page, "Post comment").click()
  } finally { release() }
  await expect(dialog(page)).toContainText("Comment added.")
  await expect(dialog(page).locator(".project-topic")).toContainText("#4634AF")
  await expect(dialog(page).locator(".project-topic")).toContainText("v2")
})
