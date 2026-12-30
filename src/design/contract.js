import { validateSnapshot } from "../lib/snapshots.js"
import { normalizeHex } from "../lib/palette.js"
import { buttonTextColor, ROLE_LABELS } from "../lib/preview.js"

export const TEMPLATES = Object.freeze({
  saas: "SaaS landing page",
  portfolio: "Developer portfolio",
  dashboard: "Application dashboard",
  storefront: "E-commerce storefront",
  restaurant: "Restaurant page",
  event: "Event page",
})
export const VIEWPORTS = Object.freeze({ desktop: 1440, tablet: 768, mobile: 375 })
export const COLOR_MODES = Object.freeze({ light: "Light mode", dark: "Dark mode" })
export const FONTS = Object.freeze({
  dm: { label: "DM Sans", stack: '"DM Sans", Arial, sans-serif', families: ["DM Sans", "Arial"], weights: [400, 500, 600, 700] },
  sans: { label: "Arial", stack: "Arial, sans-serif", families: ["Arial"], weights: [400, 700] },
  serif: { label: "Georgia", stack: "Georgia, serif", families: ["Georgia", "Times New Roman"], weights: [400, 700] },
  mono: { label: "Courier New", stack: '"Courier New", monospace', families: ["Courier New", "Roboto Mono"], weights: [400, 700] },
})
export const SCALES = Object.freeze({
  compact: { hero: 40, section: 24, card: 18, body: 14 },
  standard: { hero: 52, section: 30, card: 21, body: 16 },
  generous: { hero: 64, section: 36, card: 24, body: 18 },
})
export const TYPE_LIMITS = {
  lineHeight: { min: 1, max: 2, step: 0.05 },
  letterSpacing: { min: -0.08, max: 0.16, step: 0.01 },
}
export const DESIGN_DEFAULTS = {
  template: "saas",
  viewport: "desktop",
  typography: {
    heading: { font: "dm", weight: 700, scale: "standard", lineHeight: 1.15, letterSpacing: -0.03 },
    body: { font: "dm", weight: 400, scale: "standard", lineHeight: 1.5, letterSpacing: 0 },
  },
}
export const DESIGN_JSON_LIMIT = 8192

function record(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

function choice(value, options, label) {
  if (typeof value !== "string" || !Object.hasOwn(options, value)) throw new Error(`Invalid ${label}.`)
  return value
}

function bounded(value, key) {
  const { min, max, step } = TYPE_LIMITS[key]
  if (!Number.isFinite(value) || value < min || value > max || Math.abs(value / step - Math.round(value / step)) > 1e-8) {
    throw new Error(`Invalid ${key === "lineHeight" ? "line height" : "letter spacing"}.`)
  }
  return Number(value.toFixed(2))
}

function normalizeTypography(value, defaults) {
  if (!record(value)) throw new Error("Invalid typography settings.")
  const { font, weight, scale, lineHeight, letterSpacing } = { ...defaults, ...value }
  choice(font, FONTS, "font")
  if (!FONTS[font].weights.includes(weight)) throw new Error("Invalid font weight.")
  return { font, weight, scale: choice(scale, SCALES, "size scale"), lineHeight: bounded(lineHeight, "lineHeight"), letterSpacing: bounded(letterSpacing, "letterSpacing") }
}

function normalizeThemes(themes) {
  if (!record(themes)) throw new Error("Invalid theme colors.")
  const result = {}
  for (const mode of Object.keys(COLOR_MODES)) {
    if (!Object.hasOwn(themes, mode)) continue
    if (!record(themes[mode])) throw new Error("Invalid theme colors.")
    const colors = {}
    for (const role of Object.keys(ROLE_LABELS)) {
      if (!Object.hasOwn(themes[mode], role)) continue
      const color = normalizeHex(themes[mode][role])
      if (!color) throw new Error("Invalid theme color.")
      colors[role] = color
    }
    if (Object.keys(colors).length) result[mode] = colors
  }
  return result
}

export function normalizeDesign(input) {
  if (!record(input) || input.version !== 1) throw new Error("Unsupported design version.")
  const palette = validateSnapshot(input.palette)
  if (!palette) throw new Error("The design needs a valid palette.")
  const { template = DESIGN_DEFAULTS.template, viewport = DESIGN_DEFAULTS.viewport, typography = {} } = input
  if (!record(typography)) throw new Error("Invalid typography settings.")
  const { heading = {}, body = {} } = typography
  const themes = normalizeThemes(input.themes ?? {})
  return {
    version: 1,
    palette,
    template: choice(template, TEMPLATES, "template"),
    viewport: choice(viewport, VIEWPORTS, "viewport"),
    ...(Object.keys(themes).length > 0 && { themes }),
    typography: {
      heading: normalizeTypography(heading, DESIGN_DEFAULTS.typography.heading),
      body: normalizeTypography(body, DESIGN_DEFAULTS.typography.body),
    },
  }
}

export function parseDesignJson(raw) {
  if (typeof raw !== "string" || raw.length > DESIGN_JSON_LIMIT) throw new Error("The design JSON exceeds the 8,192-character limit.")
  let input
  try {
    input = JSON.parse(raw)
  } catch {
    throw new Error("Choose or paste a valid design JSON file.")
  }
  return normalizeDesign(input)
}

function mix(base, ink, amount) {
  return "#" + [1, 3, 5].map((index) => {
    const first = Number.parseInt(base.slice(index, index + 2), 16)
    const second = Number.parseInt(ink.slice(index, index + 2), 16)
    return Math.round(first + (second - first) * amount).toString(16).padStart(2, "0")
  }).join("").toUpperCase()
}

function paletteMode(background) {
  return buttonTextColor(background) === "#FFFFFF" ? "dark" : "light"
}

export function designMode({ palette }) {
  return paletteMode(palette.colors[palette.roles.background])
}

export function resolveTokens({ colors, roles }, mode, overrides) {
  const baseColors = Object.fromEntries(
    Object.entries(roles).map(([role, index]) => [role, colors[index]]),
  )
  if (mode && mode !== paletteMode(baseColors.background)) {
    const dark = mode === "dark"
    const base = dark ? "#000000" : "#FFFFFF"
    const ink = dark ? "#FFFFFF" : "#000000"
    baseColors.background = mix(baseColors.background, base, 0.92)
    baseColors.surface = mix(baseColors.surface, base, dark ? 0.85 : 0.92)
    baseColors.text = mix(baseColors.text, ink, 0.9)
    baseColors.accent = mix(baseColors.accent, ink, dark ? 0.6 : 0.25)
  }
  const { background, text, surface, accent } = { ...baseColors, ...overrides }
  return {
    background, text, surface, accent,
    "accent-foreground": buttonTextColor(accent),
    border: mix(surface, text, 0.24),
    muted: mix(surface, text, 0.85),
    focus: buttonTextColor(background),
  }
}

export function textMetrics(typography, role, width) {
  const settings = typography[role === "body" ? "body" : "heading"]
  const size = SCALES[settings.scale][role]
  const fontSize = role === "hero" && width < 640 ? Math.round(size * 0.72) : size
  return { ...settings, fontSize }
}
