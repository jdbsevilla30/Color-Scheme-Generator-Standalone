import { designMode, resolveTokens } from "../design/contract.js"
import { outlineButton, resolveElementColors } from "../design/element-colors.js"
import { tint, toOklab } from "./color.js"
import { AA_NORMAL, ROLE_LABELS, contrastRatio } from "./preview.js"
import { HOVER_CHANGE, refreshAssignment } from "./assignment.js"

export const CONTRAST_ROLES = { ...ROLE_LABELS, buttonText: "Button text", buttonFill: "Button fill" }
export { AA_NORMAL }
export const AA_LARGE = 3
export const AAA_NORMAL = 7
export const AAA_LARGE = 4.5

export function formatRatio(ratio) {
  const rounded = ratio.toFixed(2)
  // A ratio of 4.499 must never appear to pass the 4.5 threshold.
  const crosses = [HOVER_CHANGE, AA_LARGE, AA_NORMAL, AAA_NORMAL].some(limit => ratio < limit && Number(rounded) >= limit)
  return (crosses ? "<" : "") + rounded + ":1"
}

export function previewMode(design, preview) {
  return preview.colorMode === "palette" ? design.initialMode ?? designMode(design) : preview.colorMode
}

export function checkContrast(design, preview) {
  const { palette, themes } = design
  const mode = preview.siteMode ?? previewMode(design, preview)
  const tokens = resolveTokens(palette, mode, themes?.[mode])
  const elements = resolveElementColors(design, tokens)
  const outlined = outlineButton(design)
  const roles = {
    ...tokens, background: elements.page, surface: elements.card, buttonText: elements.buttonText,
    buttonFill: elements.buttonFill,
  }
  const buttonBackground = outlined
    ? (design.elementColors?.page === undefined ? "background" : "buttonFill")
    : (design.elementColors?.button === undefined ? "accent" : "buttonFill")

  // A numeric selection refers directly to a swatch. Role selections follow
  // the rendered site, including generated alternate colors and overrides.
  function selection(value) {
    const swatch = typeof value === "number"
    const index = swatch ? value : palette.roles[value]
    const color = swatch ? palette.colors[index] : roles[value]
    const label = swatch ? `Color ${index + 1}` : CONTRAST_ROLES[value]
    const field = { background: "page", surface: "card", buttonText: "buttonText", buttonFill: !outlined && "button" }[value]
    const source = field && design.elementColors?.[field]
    if (field && source !== undefined) {
      const linked = typeof source === "number"
      return {
        value, label, color, field, index: linked ? source : undefined,
        locked: linked && palette.locks[source], target: linked ? "palette" : "element",
      }
    }
    // A role can be a shade of a swatch. A targeted AA edit should then
    // change that theme only, never repaint the source swatch.
    const theme = !swatch && (palette.assignment === "auto" || palette.shades?.[value] ||
      mode !== designMode(design) || themes?.[mode]?.[value] !== undefined)
    return {
      value, index, label, color, locked: palette.locks[index],
      target: value === "buttonText" || value === "buttonFill" ? "automatic" : theme ? "theme" : "palette",
    }
  }

  const foreground = selection(preview.foreground)
  const background = selection(preview.background)
  return {
    mode, roles, foreground, background,
    ratio: contrastRatio(foreground.color, background.color),
    buttonBackground, buttonRatio: contrastRatio(roles.buttonText, roles[buttonBackground]),
  }
}

function replaceColor(design, mode, selection, hex) {
  const { palette, themes } = design
  if (selection.target === "element") {
    return { ...design, elementColors: { ...design.elementColors, [selection.field]: hex } }
  }
  if (selection.target === "theme") {
    return { ...design, themes: { ...themes, [mode]: { ...themes?.[mode], [selection.value]: hex } } }
  }
  const colors = [...palette.colors]
  colors[selection.index] = hex
  return { ...design, palette: refreshAssignment({ ...palette, colors }) }
}

export function contrastFixes(design, preview) {
  const { mode, foreground, background, ratio } = checkContrast(design, preview)
  if (ratio >= AA_NORMAL || foreground.value === background.value) return []
  if (foreground.target === "palette" && background.target === "palette" && foreground.index === background.index) return []

  const fixes = []
  for (const [side, selection] of Object.entries({ foreground, background })) {
    if (selection.locked || selection.target === "automatic") continue
    const other = side === "foreground" ? background : foreground
    const lab = toOklab(selection.color)
    let best
    // Search in both directions. Test the actual 8-bit candidate in the
    // resulting design, since changing a background can switch site modes.
    for (const neutral of [0, 1]) {
      let previous = selection.color
      for (let step = 1; step <= 256; step++) {
        const hex = tint(lab, neutral, step / 256)
        if (hex === previous) continue
        previous = hex
        // A directly selected swatch cannot change when the other side is
        // edited. Skip failing pairs before resolving the entire website.
        if (typeof other.value === "number" && contrastRatio(hex, other.color) < AA_NORMAL) continue
        if (selection.target === "palette" && design.palette.colors.includes(hex)) continue
        let target = selection
        let next = replaceColor(design, mode, target, hex)
        let result = checkContrast(next, preview)
        // A saved alternate theme can hide this palette edit, or change the
        // other side of the pair. In that case offer an explicit mode edit.
        if (!selection.field && result.mode !== mode && design.themes?.[result.mode] && typeof selection.value === "string") {
          target = { ...selection, target: "theme" }
          next = replaceColor(design, mode, target, hex)
          result = checkContrast(next, preview)
        }
        if (result[side].color !== hex || result.ratio < AA_NORMAL) continue
        const distance = Math.hypot(...toOklab(hex).map((value, i) => value - lab[i]))
        if (!best || distance < best.distance) best = { selection: target, hex, distance, ratio: result.ratio, design: next }
        break
      }
    }
    if (best) fixes.push(best)
  }
  return fixes
}
