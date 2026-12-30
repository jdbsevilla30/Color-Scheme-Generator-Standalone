import { DESIGN_DEFAULTS, FONTS, designMode, mix, normalizeDesign, resolveTokens, textMetrics } from "./contract.js"
import { LAYOUT, TEMPLATE_MODELS } from "./templates.js"
import { normalizeMedia, resolvePageSettings } from "./customization.js"
import { elementColorCss, resolveElementColors } from "./element-colors.js"
import { ILLUSTRATIONS, MARKS } from "./artwork.js"
import { AA_NORMAL } from "../lib/contrast.js"
import { GRADIENT_TARGETS, gradientBackground, placedGradient, stopColor } from "../lib/gradients.js"
import { buttonTextColor, contrastRatio } from "../lib/preview.js"
import { simulateVision } from "../lib/vision.js"

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ESCAPES[character])

function renderAsset(asset, { model, media, settings, preview }) {
  if (asset === "logo") {
    const logo = media?.logo ?? model.logo
    if (media?.logoUpload) return `<img class="logo upload" alt="" src="${media.logoUpload}">`
    if (logo === "none") return ""
    const monogram = logo === "monogram"
    const edit = monogram && preview ? ' data-edit="initials"' : ""
    const mark = monogram ? escapeHtml(settings.fields.initials) : MARKS[logo]
    return `<span class="logo ${logo}" aria-hidden="true"${edit}>${mark}</span>`
  }
  const hero = asset === "hero"
  const image = hero ? media?.image ?? model.image : asset
  const upload = hero && media?.imageUpload
  if (!upload && image === "none") return ""
  const element = upload
    ? `<img src="${upload}" alt="${escapeHtml(settings.imageAlt)}" data-fit="${settings.imageFit}">`
    : ILLUSTRATIONS[image]
  return `<figure class="${hero ? "hero-art" : "card-art"}">${element}</figure>`
}

// Use the same asset markup for in-place preview updates and static exports.
// User text is applied separately via textContent and the image alt property.
export function previewArtwork(template, media) {
  const model = TEMPLATE_MODELS[template]
  const context = { model, media: normalizeMedia(media), settings: resolvePageSettings(model, {}), preview: true }
  return renderAsset("logo", context) + renderAsset("hero", context)
}

function renderNode({ tag, children, text, layout, type, ink, fill, stroke, attrs, edit, asset }, context) {
  if (asset) return renderAsset(asset, context)
  const attributes = {
    class: layout, "data-type": type, "data-ink": ink, "data-fill": fill, "data-stroke": stroke, ...attrs,
    "data-edit": context.preview ? edit : undefined,
    "data-template": tag === "main" ? context.template : undefined,
  }
  const open = "<" + tag + Object.entries(attributes).filter(([, value]) => value !== undefined)
    .map(([key, value]) => ` ${key}="${escapeHtml(value)}"`).join("") + ">"
  if (tag === "input") return open
  const inner = text === undefined
    ? children.map(child => renderNode(child, context)).join("")
    : escapeHtml(edit ? context.settings.fields[edit] : text)
  return open + inner + "</" + tag + ">"
}

export const FONT_PATH = "assets/dm-sans-latin-wght-normal.woff2"

export function cssDeclarations(entries, indent = "  ") {
  return Object.entries(entries).map(([key, value]) => `${indent}--${key}: ${value};`).join("\n")
}

export function fontFace(source = FONT_PATH) {
  if (source !== FONT_PATH && !/^data:(?:application\/(?:font-woff|octet-stream)|font\/woff2);base64,[A-Za-z0-9+/]+={0,2}$/.test(source)) {
    throw new Error("Invalid font asset.")
  }
  return `@font-face { font-family: "DM Sans"; src: url("${source}") format("woff2"); font-style: normal; font-weight: 100 1000; font-display: swap; }\n`
}

export function usesBundledFont(design) {
  return Object.values(design.typography ?? DESIGN_DEFAULTS.typography).some(({ font }) => font === "dm")
}

// Prefer the chosen text color. Cap the tint so the gradient stays visible.
// Checking stops alone cannot certify contrast across every pixel.
export function gradientTint(design, tokens) {
  const { gradient, palette } = design
  const elements = resolveElementColors(design, tokens)
  const ink = gradient.target === "buttons" ? elements.buttonText : gradient.target === "hero" ? elements.heading : tokens.text
  const tint = buttonTextColor(ink)
  let percent = 0
  for (const stop of gradient.stops) {
    const hex = stopColor(stop, palette.colors)
    while (percent < 60 && contrastRatio(ink, mix(hex, tint, percent / 100)) < AA_NORMAL) percent += 5
  }
  return percent ? tint + Math.round(percent * 255 / 100).toString(16).padStart(2, "0") : "transparent"
}

function siteColors(tokens, vision, design) {
  return {
    ...Object.fromEntries(Object.entries(tokens).map(([key, value]) => ["site-" + key, simulateVision(value, vision)])),
    ...(placedGradient(design.gradient) && { "site-gradient-tint": gradientTint(design, tokens) }),
    "site-bg-inverse": buttonTextColor(tokens.focus),
  }
}

export function gradientRule(target, background) {
  const inset = target === "hero" ? " padding-inline: var(--hero-padding); border-radius: var(--radius);" : ""
  const buttons = target === "buttons" ? '[data-button-style="outline"] .button { color: var(--site-accent-foreground); }\n' : ""
  return `${GRADIENT_TARGETS[target].selector} { background: ${background}; box-shadow: inset 0 0 0 100vmax var(--site-gradient-tint);${inset} }\n${buttons}`
}

/** @typedef {{preview?: boolean, mode?: "light" | "dark", vision?: string}} RenderOptions */
/** @param {RenderOptions} [options] */
export function renderWebsite(input, stylesheet, options = {}) {
  return renderVisualDesign(normalizeDesign(input), stylesheet, options)
}

// A live viewer receives only the visual fields. Seed, harmony and locks stay private.
/** @param {RenderOptions} [options] */
export function renderVisualDesign(design, stylesheet, options = {}) {
  const { preview = false, mode, vision } = options
  const model = TEMPLATE_MODELS[design.template]
  const settings = resolvePageSettings(model, design)
  const initialMode = mode ?? design.initialMode ?? designMode(design)
  const tokens = resolveTokens(design.palette, initialMode, design.themes?.[initialMode])
  const { heading, body } = design.typography
  const px = (value) => value + "px"
  let css = `:root {
${cssDeclarations({
    ...siteColors(tokens, preview ? vision : undefined, design),
    "heading-font": FONTS[heading.font].stack,
    "heading-weight": heading.weight,
    "heading-leading": heading.lineHeight,
    "heading-tracking": heading.letterSpacing + "em",
    "hero-size": px(textMetrics(design.typography, "hero", 1440).fontSize),
    "section-size": px(textMetrics(design.typography, "section", 1440).fontSize),
    "card-size": px(textMetrics(design.typography, "card", 1440).fontSize),
    "body-font": FONTS[body.font].stack,
    "body-weight": body.weight,
    "body-leading": body.lineHeight,
    "body-tracking": body.letterSpacing + "em",
    "body-size": px(textMetrics(design.typography, "body", 1440).fontSize),
    "max-width": px(LAYOUT.maxWidth), gutter: px(LAYOUT.gutter),
    "section-gap": px(LAYOUT.sectionGap), "stack-gap": px(LAYOUT.stackGap),
    "row-gap": px(LAYOUT.rowGap), "panel-padding": px(LAYOUT.panelPadding),
    "hero-padding": "28px", columns: 3, ...settings.variables,
  })}
}
@media (width < ${LAYOUT.tablet}px) { :root { --columns: 2; } }
@media (width < ${LAYOUT.mobile}px) {
  :root {
${cssDeclarations({
    columns: 1, gutter: px(LAYOUT.mobileGutter), "section-gap": px(LAYOUT.mobileSectionGap),
    "hero-padding": "12px", "hero-size": px(textMetrics(design.typography, "hero", 375).fontSize),
  }, "    ")}
  }
}
${stylesheet.replaceAll("\r\n", "\n").trim()}\n`
  css += elementColorCss(design, preview ? vision : undefined)
  const gradient = placedGradient(design.gradient)
  if (gradient) {
    const fill = gradientBackground(gradient, design.palette.colors, preview ? vision : undefined)
    css += gradientRule(gradient.target, fill)
  }
  let tree = model.tree
  const dark = initialMode === "dark"
  css += `html { color-scheme: ${dark ? "dark" : "light"}; }\n`
  if (settings.showThemeSwitch) {
    const alternate = dark ? "light" : "dark"
    const alternateState = dark ? ":not(:checked)" : ":checked"
    css += `html:has(#preview-dark-mode${alternateState}) {
  color-scheme: ${alternate};
${cssDeclarations(siteColors(resolveTokens(design.palette, alternate, design.themes?.[alternate]), preview ? vision : undefined, design))}
}
.preview-theme { display: inline-flex; align-items: center; gap: .45em; min-height: 36px; cursor: pointer; }
.preview-theme input { accent-color: var(--site-accent); width: 1em; height: 1em; }
`
    const themeToggle = {
      tag: "label", layout: "preview-theme", children: [
        { tag: "input", attrs: { type: "checkbox", id: "preview-dark-mode", checked: dark ? "" : undefined } },
        { tag: "span", text: "Dark mode" },
      ],
    }
    tree = tree.map((node) => node.tag === "header" ? { ...node, children: [...node.children, themeToggle] } : node)
  }
  if (preview) css += `.preview-theme[hidden] { display: none; }
html[data-embedded-preview="auto"] { overflow: hidden; }
html[data-embedded-preview="auto"] body { min-block-size: 0; }
html[data-fullscreen-preview] { scrollbar-width: none; }
html[data-fullscreen-preview] header.bar {
  padding-inline-end: max(calc(3.5rem + env(safe-area-inset-right)), calc((100% - var(--max-width)) / 2));
}
`
  const context = { model, settings, preview, template: design.template, media: design.media }
  return {
    design, tokens, css,
    title: settings.fields.siteName,
    buttonStyle: settings.buttonStyle,
    shadowScope: settings.shadowScope,
    markup: '<a class="skip" href="#main">Skip to content</a>\n' + tree.map(item => renderNode(item, context)).join("\n"),
  }
}

export function siteDocument({ title, markup, buttonStyle, shadowScope }, { inlineCss = "" } = {}) {
  return `<!doctype html>
<html lang="en" data-button-style="${buttonStyle}" data-shadows="${shadowScope}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
${inlineCss ? '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; font-src data:; img-src data:; form-action \'none\'">\n<base href="about:srcdoc">\n<style>' + inlineCss + '</style>' : '<link rel="stylesheet" href="styles.css">'}
</head>
<body>
${markup}
</body>
</html>
`
}
