import { COLOR_MODES, resolveTokens } from "../design/contract.js"
import { outlineButton, resolveElementColors } from "../design/element-colors.js"
import { TEMPLATE_MODELS } from "../design/templates.js"
import { AA_NORMAL, UI_CONTRAST, contrastRatio } from "./preview.js"
import { HOVER_CHANGE } from "./assignment.js"

// A custom heading only paints that heading. Other copy in the same section
// can still use the site text color, unless a nested card supplies its own fill.
function usesText(node, ink = "text", target, parent) {
  const fill = node.layout === "panel" ? "card" : node.fill ?? parent
  if (!node.edit && node.ink === ink && fill === target) return true
  return node.children.some(child => usesText(child, ink, target, fill))
}

// These checks use the solid colors actually painted by the website. Keep
// them independent of the user's selection in the two-color inspector.
export function websiteChecks(design, mode) {
  const tokens = resolveTokens(design.palette, mode, design.themes?.[mode])
  const colors = resolveElementColors(design, tokens)
  const { page, card, hero, buttonFill, buttonHover } = colors
  const { defaults: fields, tree } = TEMPLATE_MODELS[design.template ?? "saas"]
  const main = tree.find(node => node.tag === "main")
  const checks = []
  function check(label, ink, fills, limit = AA_NORMAL) {
    const ratio = Math.min(...fills.map(fill => contrastRatio(ink, fill)))
    checks.push({ label, ratio, limit, passed: ratio >= limit })
  }
  check("Page text", tokens.text, [page])
  check("Card text", tokens.text, [card])
  if (fields.buttonLabel) {
    const edge = outlineButton(design) ? colors.button : buttonFill
    check("Button label", colors.buttonText, [buttonFill])
    check("Button visibility", edge, [page, hero, card], UI_CONTRAST)
    check("Hover label", colors.hoverText, [buttonHover])
    check("Hover visibility", buttonHover, [page, hero, card], UI_CONTRAST)
    // A design target for the change in fill, in addition to the underline.
    check("Hover change", buttonHover, [buttonFill], HOVER_CHANGE)
  }
  check("Borders", colors.border, [page, card, tokens.background, tokens.surface, colors.header, colors.footerBackground], UI_CONTRAST)
  check("Focus ring", tokens.focus, [page, card, hero, colors.header, colors.footerBackground], UI_CONTRAST)
  check("Secondary text", tokens.muted, [tokens.background, tokens.surface])
  check("Footer text", colors.footer, [colors.footerBackground])

  // Custom colors can introduce conflicts even if the base roles pass.
  const custom = design.elementColors ?? {}
  if (custom.header !== undefined || custom.siteName !== undefined) {
    check("Site name", colors.siteName, [colors.header])
    check("Navigation", tokens.text, [colors.header])
  }
  if (custom.footerBackground !== undefined) check("Footer link", tokens.text, [colors.footerBackground])
  if (custom.card !== undefined && usesText(main, "muted", "card")) check("Card secondary text", tokens.muted, [card])
  if (custom.hero !== undefined && usesText(main.children[0])) check("Hero label", tokens.text, [hero])
  if (custom.hero !== undefined || custom.heading !== undefined) check("Heading", colors.heading, [hero])
  if (custom.hero !== undefined || custom.description !== undefined) check("Description", colors.description, [hero])
  for (const key of ["section1", "section2", "section3"]) {
    if (!fields[key] || (custom[key] === undefined && custom[key + "Background"] === undefined)) continue
    const i = Number(key.at(-1))
    const fill = colors[key + "Background"]
    check("Section " + i + " heading", colors[key], [fill])
    if (custom[key + "Background"] !== undefined && usesText(main.children[i])) check("Section " + i + " text", tokens.text, [fill])
  }
  return checks
}

export function websiteReport(design) {
  const light = websiteChecks(design, "light")
  const dark = websiteChecks(design, "dark")
  const rows = light.map(({ label, limit }, i) => ({ label, limit, light: light[i], dark: dark[i] }))
  const failures = [...light, ...dark].filter(check => !check.passed).length
  const modes = Object.keys(COLOR_MODES).filter(mode => rows.some(row => !row[mode].passed))
  return { rows, failures, modes }
}
