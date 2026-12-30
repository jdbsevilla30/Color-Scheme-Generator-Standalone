import { DESIGN_JSON_LIMIT, parseDesignJson } from "../src/design/contract.js"
import { UPLOAD_LIMITS } from "../src/design/customization.js"
import { DEFAULT_LOGO_TINT, elementOverrides } from "../src/design/element-colors.js"

const form = document.querySelector("form")
const file = document.querySelector("input")
const json = document.querySelector("textarea")
const button = document.querySelector("button")
const status = document.querySelector("#status")
let reading = 0

file.addEventListener("change", async () => {
  const current = ++reading
  const selected = file.files[0]
  if (!selected) {
    button.disabled = json.disabled = false
    return
  }
  button.disabled = json.disabled = true
  json.value = ""
  try {
    // UTF-8 text may need more bytes than the decoded JS string.
    if (selected.size > DESIGN_JSON_LIMIT * 3 + UPLOAD_LIMITS.logo + UPLOAD_LIMITS.image) {
      throw new Error("Choose a smaller design JSON file.")
    }
    const raw = await selected.text()
    if (current !== reading) return
    parseDesignJson(raw)
    json.value = raw
    status.textContent = ""
  } catch (error) {
    if (current === reading) status.textContent = error.message
  } finally {
    if (current === reading) button.disabled = json.disabled = false
  }
})

// The editor optimizes uploads as WebP. Decode them in the plugin's browser
// UI and pass PNG bytes to the Figma sandbox, which cannot decode WebP.
async function png(url, tint, strength = DEFAULT_LOGO_TINT) {
  const source = new Image()
  source.src = url
  await source.decode()
  if (Math.max(source.width, source.height) > 1280) throw new Error("Use a resized image from the website editor.")
  const canvas = document.createElement("canvas")
  canvas.width = source.width
  canvas.height = source.height
  const ctx = canvas.getContext("2d")
  ctx.drawImage(source, 0, 0)
  if (tint) {
    ctx.globalCompositeOperation = "source-atop"
    ctx.fillStyle = tint
    ctx.globalAlpha = strength / 100
    ctx.fillRect(0, 0, source.width, source.height)
  }
  const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"))
  if (!blob) throw new Error("Unable to prepare the uploaded image.")
  return new Uint8Array(await blob.arrayBuffer())
}

form.addEventListener("submit", async event => {
  event.preventDefault()
  if (button.disabled) return
  button.disabled = file.disabled = json.disabled = true
  status.textContent = "Creating your design…"
  try {
    const design = parseDesignJson(json.value)
    const media = design.media
    const images = {}
    if (media?.logoUpload) images.logo = await png(media.logoUpload, elementOverrides(design).logo, media.logoTintOpacity)
    if (media?.imageUpload) images.hero = await png(media.imageUpload)
    parent.postMessage({ pluginMessage: { type: "import", json: json.value, images } }, "*")
  } catch (error) {
    status.textContent = error.message
    button.disabled = file.disabled = json.disabled = false
  }
})

window.addEventListener("message", ({ source, data }) => {
  if (source !== parent || !data?.pluginMessage) return
  const result = data.pluginMessage
  if (result.type !== "imported" && result.type !== "error") return
  button.disabled = file.disabled = json.disabled = false
  status.textContent = result.type === "error"
    ? result.message
    : [result.name + " created.", "Text wrapping, effects and controls are approximated.", ...result.substitutions].join("\n")
})
