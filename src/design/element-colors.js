import { normalizeHex } from "../lib/palette.js"
import { hoverColor } from "../lib/assignment.js"
import { placedGradient } from "../lib/gradients.js"
import { buttonTextColor } from "../lib/preview.js"
import { simulateVision } from "../lib/vision.js"

// Each tab owns its overrides. Missing values inherit the current website theme.
export const COLOR_FIELDS = {
  content: {
    siteName: "Site name", heading: "Heading", description: "Description", buttonText: "Button text",
    section1: "Section 1 heading", section2: "Section 2 heading", section3: "Section 3 heading", footer: "Footer",
  },
  media: {
    logo: "Logo", illustration: "Illustration", imageBackground: "Image background", imageOverlay: "Image overlay",
  },
  appearance: {
    button: "Button", buttonHover: "Button hover", border: "Border", card: "Card",
    page: "Page", header: "Header", hero: "Hero", section1Background: "Section 1",
    section2Background: "Section 2", section3Background: "Section 3", footerBackground: "Footer",
  },
}
export const DEFAULT_OVERLAY_OPACITY = 30
export const DEFAULT_LOGO_TINT = 70
const keys = Object.values(COLOR_FIELDS).flatMap(fields => Object.keys(fields))

// A swatch index follows palette edits. A hex string stays fixed. Only known
// fields and validated colors can be used to build the exported stylesheet.
export function normalizeElementColors(value, count) {
  if (value === undefined) return {}
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid website colors.")
  const result = {}
  for (const key of keys) {
    if (!Object.hasOwn(value, key)) continue
    const source = value[key]
    const color = Number.isInteger(source) && source >= 0 && source < count ? source : normalizeHex(source)
    if (color === null) throw new Error("Invalid website color.")
    result[key] = color
  }
  return result
}

export function overlayEnabled({ media, elementColors }) {
  return media?.overlayEnabled ?? (elementColors?.imageOverlay !== undefined)
}

export function elementOverrides(design) {
  const { palette, elementColors } = design
  const overrides = Object.fromEntries(Object.entries(elementColors ?? {}).map(([key, value]) =>
    [key, typeof value === "number" ? palette.colors[value] : value]))
  if (overlayEnabled(design)) overrides.imageOverlay ??= "#000000"
  else delete overrides.imageOverlay
  return overrides
}

export function outlineButton(design) {
  return design.appearance?.buttonStyle === "outline" && placedGradient(design.gradient)?.target !== "buttons"
}

// An explicit hover always wins. An inherited hover can follow the theme in
// CSS without reloading the iframe or running a script in an exported site.
function hoverState(design, custom) {
  if (custom.buttonHover) return { fill: custom.buttonHover }
  if (!design.palette.assignment) return null
  if (outlineButton(design)) return { fill: custom.button ?? custom.border, role: "accent" }
  if (custom.button) {
    const ink = buttonTextColor(custom.button)
    return { fill: hoverColor(custom.button, ink, ink) }
  }
  return { role: "hover" }
}

export function resolveElementColors(design, tokens) {
  const custom = elementOverrides(design)
  const outlined = outlineButton(design)
  const button = custom.button ?? (outlined ? custom.border : undefined) ?? tokens.accent
  const buttonFill = outlined ? tokens.background : button
  const buttonText = custom.buttonText ?? (outlined ? tokens.text : buttonTextColor(button))
  const hover = hoverState(design, custom)
  const buttonHover = hover?.fill ?? tokens[hover?.role] ?? buttonFill
  const page = custom.page ?? tokens.background
  return {
    siteName: tokens.text, heading: tokens.text, description: tokens.text,
    section1: tokens.text, section2: tokens.text, section3: tokens.text, footer: tokens.muted,
    logo: design.media?.logoUpload ? undefined : tokens.accent, illustration: tokens.accent, imageBackground: tokens.surface,
    button, buttonFill, buttonText, buttonHover,
    hoverText: hover ? custom.buttonText ?? buttonTextColor(buttonHover) : buttonText,
    border: tokens.border, card: tokens.surface, page, header: tokens.surface, hero: page,
    section1Background: page, section2Background: page, section3Background: page, footerBackground: tokens.surface,
    ...custom,
  }
}

// Use this same layer in the live iframe and offline CSS. Only emit overrides
// so light/dark theme switches and resets continue to work without scripts.
export function elementColorCss(design, vision, previewHover = false) {
  if (!design.elementColors && !design.palette.assignment && !overlayEnabled(design)) return ""
  const custom = elementOverrides(design)
  const css = []
  const paint = hex => simulateVision(hex, vision)
  function rule(selector, declarations) {
    css.push(selector + " { " + declarations + " }\n")
  }
  function color(key, selector, property = "color") {
    if (custom[key]) rule(selector, property + ": " + paint(custom[key]) + ";")
  }
  color("siteName", ".wordmark")
  color("heading", ".hero h1")
  color("description", ".hero-copy > p:not(.eyebrow)")
  color("footer", "footer.bar p")
  color("page", "body", "background-color")
  color("header", "header.bar", "background-color")
  color("footerBackground", "footer.bar", "background-color")
  color("card", ".panel", "background-color")
  color("border", "body", "--site-border")
  if (custom.hero) {
    rule(".hero", `background-color: ${paint(custom.hero)}; padding-inline: var(--hero-padding); border-radius: var(--radius);`)
  }
  // The introduction is the first section on every template.
  for (let i = 1; i <= 3; i++) {
    const selector = ".content > section:nth-of-type(" + (i + 1) + ")"
    color("section" + i, selector + " > h2")
    const background = custom["section" + i + "Background"]
    if (background) {
      rule(selector, `background-color: ${paint(background)}; border-radius: var(--radius); padding: calc(var(--panel-padding) * var(--density));`)
    }
  }

  // Scope artwork colors to the artwork itself. They never change the global
  // accent or the original pixels of an uploaded image.
  function accent(selector, hex) {
    if (hex) rule(selector, `--site-accent: ${paint(hex)}; --site-accent-foreground: ${buttonTextColor(hex)};`)
  }
  accent(".logo", custom.logo)
  if (custom.logo && design.media?.logoUpload) {
    // Source-atop tints the image without filling its transparent pixels.
    // An embedded SVG filter also works from a local, offline styles.css.
    const opacity = (design.media.logoTintOpacity ?? DEFAULT_LOGO_TINT) / 100
    const filter = `<svg xmlns="http://www.w3.org/2000/svg"><filter id="tint" color-interpolation-filters="sRGB"><feFlood flood-color="${paint(custom.logo)}" flood-opacity="${opacity}"/><feComposite in2="SourceGraphic" operator="atop"/></filter></svg>`
    rule(".logo.upload", `filter: url("data:image/svg+xml,${encodeURIComponent(filter)}#tint");`)
  }
  accent(".hero-art, .card-art, .artwork", custom.illustration)
  if (custom.imageBackground) {
    const fill = paint(custom.imageBackground)
    rule(".hero-art, .card-art, .artwork", `--site-surface: ${fill}; background-color: ${fill};`)
  }
  if (custom.imageOverlay) {
    const opacity = (design.media?.overlayOpacity ?? DEFAULT_OVERLAY_OPACITY) / 100
    rule(".hero-art", "position: relative;")
    rule(".hero-art::after", `content: ""; position: absolute; inset: 0; pointer-events: none; background-color: ${paint(custom.imageOverlay)}; opacity: ${opacity};`)
  }
  accent(".button", custom.button)
  if (!custom.button) color("border", ".button", "border-color")
  color("buttonText", "html[data-button-style] .button[data-ink]")
  const hover = hoverState(design, custom)
  if (hover) {
    const fill = hover.fill ? paint(hover.fill) : `var(--site-${hover.role})`
    const ink = custom.buttonText ?? (hover.fill && buttonTextColor(hover.fill))
    const label = ink ? paint(ink) : `var(--site-${hover.role}-foreground)`
    const state = previewHover ? "" : ":is(:hover, :focus-visible)"
    rule("html[data-button-style] .button:not(:disabled)" + state,
      `background: ${fill}; color: ${label}; box-shadow: none; text-decoration: underline;`)
    rule("html[data-button-style] .button:not(:disabled):focus-visible", "box-shadow: 0 0 0 2px var(--site-bg-inverse);")
  }
  return css.join("")
}
