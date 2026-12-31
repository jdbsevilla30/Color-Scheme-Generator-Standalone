import { normalizeDesign } from "../src/design/contract.js"

export const palette = {
  seed: "#7652CD", harmony: "monochrome",
  colors: ["#25213A", "#7652CD", "#A692DC", "#EEE8FC", "#FBF9FF"],
  locks: [false, false, false, false, false],
  roles: { background: 4, text: 0, surface: 3, accent: 1 },
}
export const fixture = (overrides = {}) => normalizeDesign({ version: 1, palette, ...overrides })

export async function enableLivePreview(dialog, hostName = "Morgan") {
  await dialog.getByLabel("Enable Live Preview").check()
  await dialog.getByLabel("Your display name").fill(hostName)
}

export async function joinPreview(page, link, name) {
  await page.goto(link)
  await page.getByLabel("Your display name").fill(name)
  await page.getByRole("button", { name: "Join session", exact: true }).click()
}

export async function rasterFile(page, name = "picture.png") {
  const data = await page.evaluate(() => {
    const canvas = document.createElement("canvas")
    canvas.width = 1360
    canvas.height = 880
    const context = canvas.getContext("2d")
    context.fillStyle = "#E05424"
    context.fillRect(30, 50, 1100, 800)
    return canvas.toDataURL().split(",")[1]
  })
  return { name, mimeType: "image/png", buffer: Buffer.from(data, "base64") }
}
