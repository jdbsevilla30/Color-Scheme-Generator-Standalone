import { DESIGN_DEFAULTS, FONTS, designMode, normalizeDesign, resolveTokens, textMetrics } from "./contract.js"
import { LAYOUT, TEMPLATE_MODELS } from "./templates.js"

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ESCAPES[character])

function renderNode({ tag, children, text, layout, type, ink, fill, stroke, attrs }) {
  const attributes = {
    class: layout, "data-type": type, "data-ink": ink, "data-fill": fill, "data-stroke": stroke, ...attrs,
  }
  const open = "<" + tag + Object.entries(attributes).filter(([, value]) => value !== undefined)
    .map(([key, value]) => ` ${key}="${escapeHtml(value)}"`).join("") + ">"
  if (tag === "input") return open
  return open + (text === undefined ? children.map(renderNode).join("") : escapeHtml(text)) + "</" + tag + ">"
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

function siteColors(tokens) {
  return {
    ...Object.fromEntries(Object.entries(tokens).map(([key, value]) => ["site-" + key, value])),
    "site-bg-inverse": tokens.focus === "#FFFFFF" ? "#000000" : "#FFFFFF",
  }
}

/** @param {{preview?: boolean, mode?: "light" | "dark"}} [options] */
export function renderWebsite(input, stylesheet, options = {}) {
  const { preview = false, mode } = options
  return renderVisualDesign(normalizeDesign(input), stylesheet, { preview, mode })
}

// The live viewer gets the visual projection without private palette metadata.
/** @param {{preview?: boolean, mode?: "light" | "dark"}} [options] */
export function renderVisualDesign(design, stylesheet, options = {}) {
  const { preview = false, mode } = options
  const model = TEMPLATE_MODELS[design.template]
  const initialMode = mode ?? designMode(design)
  const tokens = resolveTokens(design.palette, initialMode, design.themes?.[initialMode])
  const { heading, body } = design.typography
  const px = (value) => value + "px"
  let css = `:root {
${cssDeclarations({
    ...siteColors(tokens),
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
    "hero-padding": "28px", columns: 3, radius: px(LAYOUT.radius),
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
  let tree = model.tree
  if (preview || design.themes) {
    const dark = initialMode === "dark"
    const alternate = dark ? "light" : "dark"
    const alternateState = dark ? ":not(:checked)" : ":checked"
    css += `html { color-scheme: ${dark ? "dark" : "light"}; }
html:has(#preview-dark-mode${alternateState}) {
  color-scheme: ${alternate};
${cssDeclarations(siteColors(resolveTokens(design.palette, alternate, design.themes?.[alternate])))}
}
.preview-theme { display: inline-flex; align-items: center; gap: .45em; min-height: 36px; cursor: pointer; }
.preview-theme input { accent-color: var(--site-accent); width: 1em; height: 1em; }
${preview ? `html[data-embedded-preview] { overflow: hidden; }
html[data-embedded-preview] body { min-block-size: 0; }
html[data-fullscreen-preview] { scrollbar-width: none; }
html[data-fullscreen-preview] header.bar {
  padding-inline-end: max(calc(3.5rem + env(safe-area-inset-right)), calc((100% - var(--max-width)) / 2));
}` : ""}
`
    const themeToggle = {
      tag: "label", layout: "preview-theme", children: [
        { tag: "input", attrs: { type: "checkbox", id: "preview-dark-mode", checked: dark ? "" : undefined } },
        { tag: "span", text: "Dark mode" },
      ],
    }
    tree = tree.map((node) => node.tag === "header" ? { ...node, children: [...node.children, themeToggle] } : node)
  }
  return {
    design, tokens, css,
    title: model.title,
    markup: '<a class="skip" href="#main">Skip to content</a>\n' + tree.map(renderNode).join("\n"),
  }
}

export function siteDocument({ title, markup }, { inlineCss = "" } = {}) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
${inlineCss ? '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; font-src data:; form-action \'none\'">\n<base href="about:srcdoc">\n<style>' + inlineCss + '</style>' : '<link rel="stylesheet" href="styles.css">'}
</head>
<body>
${markup}
</body>
</html>
`
}
