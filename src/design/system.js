import { fromOklab, toOklab } from "../lib/color.js"
import { gradientBackground, placedGradient } from "../lib/gradients.js"
import { buttonTextColor, contrastRatio, UI_CONTRAST } from "../lib/preview.js"
import { shadeScale } from "../lib/shades.js"
import { COLOR_MODES, FONTS, designMode, mix, normalizeDesign, resolveTokens, textMetrics } from "./contract.js"
import { resolvePageSettings } from "./customization.js"
import { elementOverrides, outlineButton, resolveElementColors } from "./element-colors.js"
import { gradientTint } from "./render.js"
import { LAYOUT, TEMPLATE_MODELS } from "./templates.js"

export const STATUS_COLORS = {
  success: "#198754", warning: "#DB8A04", error: "#CC3546", info: "#2870CF",
}
export const TYPE_LABELS = { hero: "Display", section: "Heading", card: "Subheading", body: "Body" }

// Choose the nearest shade that remains distinguishable on the page. The
// foreground is chosen separately so text always works on a generated fill.
function visibleShade(hex, page) {
  const scale = shadeScale(hex).filter(color => contrastRatio(color.hex, page) >= UI_CONTRAST)
  scale.sort((a, b) => Math.abs(a.step - 500) - Math.abs(b.step - 500))
  return scale[0]?.hex ?? buttonTextColor(page)
}

function secondaryColor(colors, primary, page) {
  const [light, a, b] = toOklab(primary)
  // Prefer a different palette hue. Single-color and neutral palettes can
  // still provide a second action by using the opposite hue or tonal value.
  let secondary = fromOklab([light > 0.55 ? 0.38 : 0.72, -a, -b])
  let best = 0.055
  for (const color of colors) {
    const [, x, y] = toOklab(color)
    const distance = Math.hypot(a - x, b - y)
    if (distance > best && Math.hypot(x, y) > 0.025) {
      secondary = color
      best = distance
    }
  }
  const shade = visibleShade(secondary, page)
  // Near a black or white endpoint the nearest shade may coincide with primary.
  return shade === primary ? visibleShade(mix(primary, page, 0.35), page) : shade
}

function theme(design, mode) {
  const roles = resolveTokens(design.palette, mode, design.themes?.[mode])
  const elements = resolveElementColors(design, roles)
  const primary = roles.accent
  const secondary = secondaryColor(design.palette.colors, primary, elements.page)
  const colors = {
    primary, "on-primary": roles["accent-foreground"],
    secondary, "on-secondary": buttonTextColor(secondary),
    background: elements.page, surface: elements.card, text: roles.text, muted: roles.muted,
    border: elements.border, focus: roles.focus,
    heading: elements.heading, description: elements.description, hero: elements.hero,
    button: elements.buttonFill, "button-text": elements.buttonText,
    "button-border": design.elementColors?.button === undefined && design.elementColors?.border !== undefined
      ? elements.border : elements.button,
    "button-hover": elements.buttonHover, "hover-text": elements.hoverText,
  }
  for (const [role, hue] of Object.entries(STATUS_COLORS)) {
    const fill = visibleShade(mix(hue, primary, 0.1), elements.page)
    colors[role] = fill
    colors["on-" + role] = buttonTextColor(fill)
  }
  return colors
}

function typeScale(typography) {
  return Object.fromEntries(Object.keys(TYPE_LABELS).map(role => {
    const { font, weight, fontSize, lineHeight, letterSpacing } = textMetrics(typography, role, LAYOUT.maxWidth)
    const mobileSize = textMetrics(typography, role, LAYOUT.mobile - 1).fontSize
    return [role, { family: FONTS[font].label, stack: FONTS[font].stack, weight, fontSize, mobileSize, lineHeight, letterSpacing }]
  }))
}

// This is an export projection, never additional editor state. It contains
// no image bytes, uncommitted inputs, sample form values or vision filters.
export function designSystem(input) {
  const design = normalizeDesign(input)
  const { fields, variables, shadowScope, buttonStyle } = resolvePageSettings(TEMPLATE_MODELS[design.template], design)
  const { density } = variables
  const card = Number.parseInt(variables.radius)
  const control = Number((card * 0.6).toFixed(1))
  const button = buttonStyle === "pill" ? Number.parseInt(variables["pill-radius"]) : control
  const size = n => Number((n * density).toFixed(2))
  const themes = Object.fromEntries(Object.keys(COLOR_MODES).map(mode => [mode, theme(design, mode)]))
  const gradient = placedGradient(design.gradient)
  const tints = {}
  if (gradient) {
    for (const mode of Object.keys(themes)) {
      tints[mode] = gradientTint(design, resolveTokens(design.palette, mode, design.themes?.[mode]))
    }
  }
  return {
    version: 1, name: fields.siteName, mode: design.initialMode ?? designMode(design),
    seed: design.palette.seed, palette: design.palette.colors, themes,
    overrides: elementOverrides(design),
    typography: typeScale(design.typography),
    spacing: { xs: size(4), sm: size(8), md: size(LAYOUT.stackGap), lg: size(LAYOUT.rowGap),
      panel: size(LAYOUT.panelPadding), section: size(LAYOUT.sectionGap) },
    radius: { card, control, button },
    border: { card: Number.parseInt(variables["card-border-width"]), button: outlineButton(design) ? 2 : 1 },
    shadows: {
      card: shadowScope === "all" ? "0 4px 8px rgb(0 0 0 / 16%)" : "none",
      button: shadowScope === "none" ? "none" : buttonStyle === "raised"
        ? "0 4px 0 color-mix(in srgb, var(--ds-button-border), var(--ds-text) 42%)"
        : "0 2px 3px rgb(0 0 0 / 22%)",
    },
    buttonStyle,
    ...(gradient && { gradient: { target: gradient.target, background: gradientBackground(gradient, design.palette.colors), tints } }),
  }
}
