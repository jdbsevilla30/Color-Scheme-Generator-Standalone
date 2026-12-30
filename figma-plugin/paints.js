import { ILLUSTRATIONS, MARKS } from "../src/design/artwork.js"
import { mix } from "../src/design/contract.js"
import { rgbChannels } from "../src/lib/color.js"
import { averageColor, stopColor } from "../src/lib/gradients.js"

export function rgb(hex) {
  const [r, g, b] = rgbChannels(hex)
  return { r, g, b }
}

function gradientPaints({ gradient, palette, tint }) {
  const { stops, type, center, angle } = gradient
  const point = (hex, position, a = 1) => ({ position, color: { ...rgb(hex), a } })
  const stop = ({ source, position }) => point(stopColor({ source }, palette), position / 100)
  const radial = ({ x, y, spread = 70 }, gradientStops) => {
    const scale = 50 / spread
    return {
      type: "GRADIENT_RADIAL", gradientStops,
      gradientTransform: [[scale, 0, 0.5 - x * scale / 100], [0, scale, 0.5 - y * scale / 100]],
    }
  }
  let paints
  if (type === "mesh") {
    const base = averageColor(stops.map(item => stopColor(item, palette)))
    paints = [{ type: "SOLID", color: rgb(base) }, ...[...stops].reverse().map(item => {
      const hex = stopColor(item, palette)
      return radial(item, [point(hex, 0), point(hex, 1, 0)])
    })]
  } else {
    const sorted = [...stops].sort((a, b) => a.position - b.position).map(stop)
    const x = Math.sin(angle * Math.PI / 180)
    const y = -Math.cos(angle * Math.PI / 180)
    paints = type === "radial" ? [radial(center, sorted)] : [{
      type: "GRADIENT_LINEAR", gradientStops: sorted,
      gradientTransform: [[x, y, (1 - x - y) / 2], [-y, x, (1 - x + y) / 2]],
    }]
  }
  if (tint !== "transparent") paints.push({ type: "SOLID", color: rgb(tint), opacity: parseInt(tint.slice(7), 16) / 255 })
  return paints
}

/** @param {FrameNode | ComponentNode} node */
export function applyFramePaints(node, item, spec, paint) {
  node.fills = item.gradient ? gradientPaints(spec) : item.fill ? [paint(item.fill)] : []
  if (item.stroke) {
    node.strokes = [paint(item.stroke)]
    node.strokeAlign = "INSIDE"
    node.strokeWeight = item.strokeWeight ?? 1
  }
  if (item.shadow) {
    const card = item.shadow === "card"
    const raised = !card && spec.buttonStyle === "raised"
    const theme = spec.themes[spec.mode]
    const hex = raised ? mix(theme["button-border"], theme.text, 0.42) : "#000000"
    node.effects = [{
      type: "DROP_SHADOW", visible: true, blendMode: "NORMAL",
      offset: { x: 0, y: card || raised ? 4 : 2 }, radius: card ? 8 : raised ? 0 : 3,
      color: { ...rgb(hex), a: card ? 0.16 : raised ? 1 : 0.22 },
    }]
  }
}

// Distinct temporary inks keep artwork roles identifiable even if the user
// assigned identical colors. SVG markup comes only from the fixed catalog.
const INKS = { background: "#120001", surface: "#120002", accent: "#120003", "accent-foreground": "#120004", text: "#120005", overlay: "#120006" }

function bindVector(node, paint, names) {
  for (const key of ["fills", "strokes"]) {
    if (!Array.isArray(node[key]) || !node[key].length) continue
    node[key] = node[key].map(layer => {
      if (layer.type !== "SOLID") return layer
      const marker = Object.keys(INKS).find(role => {
        const value = rgb(INKS[role])
        return ["r", "g", "b"].every(c => Math.abs(value[c] - layer.color[c]) < 0.001)
      })
      return marker ? paint(names[marker], layer) : layer
    })
  }
  if ("children" in node) node.children.forEach(child => bindVector(child, paint, names))
}

/** @param {PluginAPI} api */
export function createArtwork(api, item, paint, images, track) {
  let node
  if (item.kind === "vector") {
    const svg = (MARKS[item.asset] ?? ILLUSTRATIONS[item.asset])
      .replace("<svg ", `<svg width="${item.fixedWidth}" height="${item.height}" `)
      .replace(/var\(--site-([a-z-]+)\)/g, (_, role) => INKS[role])
    const overlay = `<rect width="560" height="360" fill="${INKS.overlay}" opacity="${item.overlay}"/>`
    node = track(api.createNodeFromSvg(item.overlay ? svg.replace("</svg>", overlay + "</svg>") : svg))
    bindVector(node, paint, { ...item.inks, overlay: "element/imageOverlay" })
    node.clipsContent = true
  } else {
    const bytes = images[item.asset]
    if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > 7 * 1024 * 1024) {
      throw new Error("Load the JSON in the plugin to prepare its images.")
    }
    const { hash } = api.createImage(bytes)
    node = track(api.createRectangle())
    node.fills = [
      ...(item.asset === "hero" ? [paint(item.inks.surface)] : []),
      { type: "IMAGE", imageHash: hash, scaleMode: item.fit },
      ...(item.overlay ? [paint("element/imageOverlay", { opacity: item.overlay })] : []),
    ]
  }
  node.name = item.name
  node.resize(item.fixedWidth, item.height)
  node.cornerRadius = item.radius
  return node
}
