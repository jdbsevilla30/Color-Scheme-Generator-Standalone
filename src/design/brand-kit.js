import { strToU8, zlibSync } from "fflate"
import { buttonTextColor } from "../lib/preview.js"
import { MARKS } from "./artwork.js"
import { normalizeDesign, resolveTokens } from "./contract.js"
import { resolvePageSettings } from "./customization.js"
import { DEFAULT_LOGO_TINT, resolveElementColors } from "./element-colors.js"
import { TEMPLATE_MODELS } from "./templates.js"

const WIDTH = 1120
const MARGIN = 52
const INNER = WIDTH - MARGIN * 2
const SANS = '"DM Sans Variable", Arial, sans-serif'
const INK = "#17231F"
const FAINT = "#54605A"
const LINE = "#D6DCD8"
const MONO = '"Courier New", monospace'
const font = ({ weight, family, stack }, size) => `${weight} ${size}px ${family === "DM Sans" ? SANS : stack}`

async function loadMark(logo, upload, accent) {
  if (!upload && !MARKS[logo]) return null
  const image = new Image()
  const drawing = MARKS[logo]?.replaceAll("var(--site-accent)", accent)
  image.src = upload ?? "data:image/svg+xml," + encodeURIComponent(drawing)
  await image.decode()
  return image
}

// Measure actual glyphs, including user text in non-Latin fallback fonts.
function wrap(context, value, width, lines) {
  const text = []
  let line = ""
  for (const word of value.split(" ")) {
    const next = line ? line + " " + word : word
    if (context.measureText(next).width <= width) {
      line = next
      continue
    }
    if (line) text.push(line)
    line = ""
    for (const character of word) {
      if (context.measureText(line + character).width > width) {
        text.push(line)
        line = ""
      }
      line += character
    }
  }
  if (line) text.push(line)
  if (text.length > lines) {
    text.length = lines
    const last = [...text[lines - 1]]
    while (last.length && context.measureText(last.join("") + "…").width > width) last.pop()
    text[lines - 1] = last.join("").trimEnd() + "…"
  }
  return text
}

// One high-resolution sheet feeds the visible preview, PNG and PDF.
export async function brandSheet(input, system) {
  const design = normalizeDesign(input)
  const { palette, typography, themes, mode } = system
  const model = TEMPLATE_MODELS[design.template]
  const { fields } = resolvePageSettings(model, design)
  const { hero, body } = typography
  const logo = design.media?.logo ?? model.logo
  const upload = design.media?.logoUpload
  const tokens = resolveTokens(design.palette, mode, design.themes?.[mode])
  const { logo: accent } = resolveElementColors(design, tokens)
  const [mark] = await Promise.all([
    loadMark(logo, upload, accent),
    ...[font(hero, 42), font(body, 18), "600 20px " + SANS].map(face => document.fonts.load(face)),
  ])
  const rows = Math.ceil(palette.length / 10)
  const columns = Math.ceil(palette.length / rows)
  const band = rows === 1 ? 126 : 78
  const typeY = 252 + rows * band
  const sampleY = typeY + 250
  const height = sampleY + 450
  const canvas = document.createElement("canvas")
  canvas.width = WIDTH * 2
  canvas.height = height * 2
  const ctx = canvas.getContext("2d", { alpha: false })
  if (!ctx) throw new Error("The browser couldn’t create a brand sheet.")
  ctx.scale(2, 2)
  function box(x, y, w, h, fill, radius = 0) {
    ctx.fillStyle = fill
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, radius)
    ctx.fill()
  }
  /** @param {CanvasTextAlign} [align] */
  function write(value, x, y, face, ink = INK, align = "left") {
    ctx.fillStyle = ink
    ctx.font = face
    ctx.textAlign = align
    ctx.fillText(value, x, y)
  }
  function title(label, note, y) {
    write(label, MARGIN, y, "700 25px " + SANS)
    write(note, WIDTH - MARGIN, y - 1, "500 17px " + SANS, FAINT, "right")
  }
  box(0, 0, WIDTH, height, "#FCFCFA")
  box(0, 0, WIDTH, 138, themes[mode].background)
  let nameX = MARGIN
  if (mark) {
    const scale = Math.min(70 / mark.height, 116 / mark.width)
    const w = mark.width * scale
    const h = mark.height * scale
    if (upload && accent) {
      const temp = document.createElement("canvas")
      temp.width = mark.width
      temp.height = mark.height
      const tint = temp.getContext("2d")
      tint.drawImage(mark, 0, 0)
      tint.globalCompositeOperation = "source-atop"
      tint.fillStyle = accent
      tint.globalAlpha = (design.media.logoTintOpacity ?? DEFAULT_LOGO_TINT) / 100
      tint.fillRect(0, 0, mark.width, mark.height)
      ctx.drawImage(temp, MARGIN, (138 - h) / 2, w, h)
    } else ctx.drawImage(mark, MARGIN, (138 - h) / 2, w, h)
    nameX += w + 18
  } else if (logo === "monogram") {
    box(MARGIN, 35, 68, 68, accent, 34)
    write(fields.initials, MARGIN + 34, 78, font(hero, 26), buttonTextColor(accent), "center")
    nameX += 86
  }
  const headerInk = buttonTextColor(themes[mode].background)
  const room = WIDTH - MARGIN - nameX - 190
  let size = 53
  let lines
  do {
    ctx.font = font(hero, size)
    lines = wrap(ctx, system.name, room, Infinity)
    if (lines.length === 1 || (lines.length === 2 && size <= 34)) break
    size--
  } while (size > 16)
  lines.forEach((line, i) => write(line, nameX, 69 + size * (0.34 + (i - (lines.length - 1) / 2) * 1.12), font(hero, size), headerInk))
  write("BRAND KIT", WIDTH - MARGIN, 76, "700 20px " + SANS, headerInk, "right")

  title("01   Color palette", palette.length + (palette.length === 1 ? " swatch" : " swatches"), 190)
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(MARGIN, 212, INNER, band * rows, 12)
  ctx.clip()
  palette.forEach((color, i) => {
    const row = Math.floor(i / columns)
    const w = INNER / Math.min(columns, palette.length - row * columns)
    const x = MARGIN + i % columns * w
    const y = 212 + row * band
    box(x, y, w + 0.5, band, color)
    write(color, x + w / 2, y + band - 18, `700 ${w < 122 ? 17 : 21}px ${MONO}`, buttonTextColor(color), "center")
  })
  ctx.restore()

  title("02   Typography", "Size · Weight · Line height", typeY + 18)
  const half = (INNER - 20) / 2
  const right = MARGIN + half + 20
  box(WIDTH / 2, typeY + 53, 1, 136, LINE)
  for (const [key, t, x] of [["HEADINGS", hero, MARGIN], ["BODY", body, right + 16]]) {
    write("Aa", x, typeY + 148, font(t, 85))
    write(key, x + 150, typeY + 87, "700 15px " + SANS, FAINT)
    write(t.family, x + 150, typeY + 127, font(t, 32))
    write(`${t.fontSize} px   ·   ${t.weight}   ·   ${t.lineHeight}`, x + 150, typeY + 164, "500 19px " + SANS, FAINT)
  }
  box(MARGIN, typeY + 211, INNER, 1, LINE)
  title("03   In use", "Solid colors in both themes", sampleY + 8)
  for (const [key, x] of Object.entries({ light: MARGIN, dark: right })) {
    const c = themes[key]
    const y = sampleY + 34
    const left = x + 28
    const max = half - 56
    box(x, y, half, 365, c.background, 14)
    write(key === "light" ? "LIGHT" : "DARK", left, y + 42, "700 16px " + SANS, buttonTextColor(c.background))
    box(left, y + 63, max, 202, c.hero, system.radius.card)
    ctx.font = font(hero, 30)
    const heading = wrap(ctx, fields.heading, max - 44, 2)
    heading.forEach((line, i) => write(line, left + 22, y + 111 + i * 35, font(hero, 30), c.heading))
    ctx.font = font(body, 17)
    const label = wrap(ctx, fields.buttonLabel ?? "Get started", max - 86, 1)[0]
    const w = ctx.measureText(label).width + 42
    box(left + 22, y + 184, w, 48, c["button-border"], system.radius.button)
    const b = system.border.button
    box(left + 22 + b, y + 184 + b, w - 2 * b, 48 - 2 * b, c.button, Math.max(0, system.radius.button - b))
    write(label, left + 22 + w / 2, y + 214, font(body, 17), c["button-text"], "center")
    for (const [role, offset] of Object.entries({ Primary: 0, Secondary: max / 2 })) {
      const color = c[role.toLowerCase()]
      const ink = buttonTextColor(c.background)
      box(left + offset, y + 292, 42, 42, color, 7)
      write(role, left + offset + 54, y + 307, "500 16px " + SANS, ink)
      write(color, left + offset + 54, y + 331, "700 18px " + MONO, ink)
    }
  }
  // Show the very same PNG we download. An image also downsamples more
  // clearly than a full-size canvas in the narrow preview.
  const png = canvas.toDataURL("image/png")
  if (png === "data:,") throw new Error("The browser couldn’t encode this image.")
  return { canvas, png }
}

// A single lossless RGB image on one PDF page. Byte offsets are measured on
// encoded output, and user-provided text appears only as pixels.
export function brandPdf(canvas) {
  const { width, height } = canvas
  const rgba = canvas.getContext("2d").getImageData(0, 0, width, height).data
  const pixels = new Uint8Array(width * height * 3)
  for (let i = 0, j = 0; i < rgba.length; i += 4) {
    pixels[j++] = rgba[i]
    pixels[j++] = rgba[i + 1]
    pixels[j++] = rgba[i + 2]
  }
  const image = zlibSync(pixels, { level: 3 })
  const w = 595
  const h = Math.round(w * height / width)
  const draw = `q ${w} 0 0 ${h} 0 0 cm /Sheet Do Q\n`
  const chunks = []
  const offsets = []
  let length = 0
  function append(data) {
    const bytes = typeof data === "string" ? strToU8(data) : data
    chunks.push(bytes)
    length += bytes.byteLength
  }
  function object(data, stream) {
    offsets.push(length)
    append(`${offsets.length} 0 obj\n<< ${data} >>\n`)
    if (stream) {
      append("stream\n")
      append(stream)
      append("\nendstream\n")
    }
    append("endobj\n")
  }
  append("%PDF-1.4\n%âãÏÓ\n")
  object("/Type /Catalog /Pages 2 0 R")
  object("/Type /Pages /Kids [3 0 R] /Count 1")
  object(`/Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Sheet 4 0 R >> >> /Contents 5 0 R`)
  object(`/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${image.length}`, image)
  object("/Length " + draw.length, draw)
  const start = length
  append("xref\n0 6\n0000000000 65535 f \n")
  for (const offset of offsets) append(offset.toString().padStart(10, "0") + " 00000 n \n")
  append(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`)
  return new Blob(chunks, { type: "application/pdf" })
}
