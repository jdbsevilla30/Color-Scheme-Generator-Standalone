import { fromOklab, tint, toOklab } from "./color.js"
import { normalizeHex } from "./palette.js"
import { simulateVision } from "./vision.js"

export const GRADIENT_TYPES = { linear: "Linear", radial: "Radial", mesh: "Mesh" }
export const GRADIENT_TARGETS = {
  hero: { label: "Hero section", selector: ".hero" },
  page: { label: "Page background", selector: "body" },
  buttons: { label: "Buttons", selector: ".button" },
  cards: { label: "Cards", selector: "article.panel" },
}
export const MAX_STOPS = 8
const POINTS = [[16, 22], [83, 76], [75, 15], [24, 84], [48, 48], [88, 45], [10, 60], [50, 90]]

function makeStop(source, position, index) {
  const [x, y] = POINTS[index]
  return { source, position, x, y, spread: 78 }
}

export function defaultGradient(colors) {
  const count = Math.min(colors.length, 5)
  let sources
  if (count === 1) {
    const lab = toOklab(colors[0])
    sources = [0, tint(lab, lab[0] > 0.6 ? 0 : 1, 0.72)]
  } else {
    sources = Array.from({ length: count }, (_, index) => Math.round(index * (colors.length - 1) / (count - 1)))
  }
  return {
    type: "linear", angle: 120, center: { x: 50, y: 50 }, active: 0,
    stops: sources.map((source, index) => makeStop(source, Math.round(index * 100 / (sources.length - 1)), index)),
  }
}

// A disabled placement keeps its target and stops. Gradients made before
// the checkbox was introduced are active whenever they have a target.
export function placedGradient(gradient) {
  return gradient?.target && gradient.enabled !== false ? gradient : undefined
}

export function setPlacement(gradient, enabled, target = gradient.target ?? "hero") {
  return { ...gradient, target, enabled }
}

function bounded(value, max, min = 0) {
  return Number.isInteger(value) && value >= min && value <= max
}

// Whitelist fields before persisting or rendering CSS from a local session.
export function normalizeGradient(value, colorCount) {
  if (!value || typeof value.type !== "string" || !Object.hasOwn(GRADIENT_TYPES, value.type) ||
      !Array.isArray(value.stops) || !bounded(value.stops.length, MAX_STOPS, 2) ||
      !bounded(value.active, value.stops.length - 1) || !bounded(value.angle, 360) ||
      !bounded(value.center?.x, 100) || !bounded(value.center?.y, 100)) return null
  const stops = []
  for (const stop of value.stops) {
    if (!stop) return null
    const { source, position, x, y, spread } = stop
    const color = bounded(source, colorCount - 1) ? source : normalizeHex(source)
    if (color === null || !bounded(position, 100) || !bounded(x, 100) || !bounded(y, 100) || !bounded(spread, 150, 10)) return null
    stops.push({ source: color, position, x, y, spread })
  }
  const { type, angle, active, center: { x, y }, target, enabled } = value
  if (enabled !== undefined && typeof enabled !== "boolean") return null
  const gradient = { type, angle, active, center: { x, y }, stops }
  if (typeof target === "string" && Object.hasOwn(GRADIENT_TARGETS, target)) gradient.target = target
  if (gradient.target && enabled !== undefined) gradient.enabled = enabled
  return gradient
}

export function stopColor({ source }, colors) {
  return typeof source === "number" ? colors[source] : source
}

export function averageColor(hexes) {
  const labs = hexes.map(toOklab)
  return fromOklab([0, 1, 2].map(channel => labs.reduce((sum, lab) => sum + lab[channel], 0) / labs.length))
}

export function gradientBackground({ type, angle, center, stops }, colors, vision) {
  const colorOf = stop => simulateVision(stopColor(stop, colors), vision)
  if (type === "mesh") {
    // Fade each control point over a solid base so the CSS works on any surface.
    const layers = stops.map((stop) => {
      const { x, y, spread } = stop
      const color = colorOf(stop)
      return `radial-gradient(ellipse ${spread}% ${spread}% at ${x}% ${y}%, ${color} 0%, ${color}00 100%)`
    })
    const base = averageColor(stops.map(stop => stopColor(stop, colors)))
    return [...layers, simulateVision(base, vision)].join(",\n  ")
  }
  const list = [...stops].sort((a, b) => a.position - b.position)
    .map(stop => `${colorOf(stop)} ${stop.position}%`).join(", ")
  return type === "radial"
    ? `radial-gradient(circle at ${center.x}% ${center.y}%, ${list})`
    : `linear-gradient(${angle}deg, ${list})`
}

export function addStop(gradient, colors) {
  const { stops } = gradient
  if (stops.length >= MAX_STOPS) return gradient
  const ordered = [...stops].sort((a, b) => a.position - b.position)
  let left = { ...ordered[0], position: 0 }
  let right = ordered[0]
  for (let i = 0; i < ordered.length; i++) {
    const next = ordered[i + 1] ?? { ...ordered[i], position: 100 }
    if (next.position - ordered[i].position > right.position - left.position) {
      left = ordered[i]
      right = next
    }
  }
  const source = colors.findIndex((_, i) => !stops.some(stop => stop.source === i))
  const color = source >= 0 ? source : averageColor([stopColor(left, colors), stopColor(right, colors)])
  // Moved or removed mesh points leave gaps unrelated to the stop count.
  const distances = POINTS.map(([x, y]) => Math.min(...stops.map(stop => Math.hypot(stop.x - x, stop.y - y))))
  const point = distances.indexOf(Math.max(...distances))
  const stop = makeStop(color, Math.round((left.position + right.position) / 2), point)
  return { ...gradient, active: stops.length, stops: [...stops, stop] }
}

export function removeStop(gradient) {
  const { stops, active } = gradient
  if (stops.length <= 2) return gradient
  return {
    ...gradient,
    stops: stops.filter((_, index) => index !== active),
    active: Math.min(active, stops.length - 2),
  }
}
