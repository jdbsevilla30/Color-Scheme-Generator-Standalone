import { luminance, toOklab } from "./color.js"
import { AA_NORMAL, UI_CONTRAST, buttonTextColor, contrastRatio } from "./preview.js"
import { shadeAt, shadeScale } from "./shades.js"

// A role always points at a real swatch. Store only the step when a different
// shade is needed so that the palette, locks and linked elements stay intact.
function swatch(colors, index, step = 500) {
  const hex = shadeAt(colors[index], step)
  return { index, step, hex, light: luminance(hex) }
}

function roleSources({ colors, roles, shades }) {
  return Object.fromEntries(Object.entries(roles).map(([role, index]) =>
    [role, swatch(colors, index, shades?.[role])]))
}

export function baseRoleColors(palette) {
  return Object.fromEntries(Object.entries(palette.roles).map(([role, index]) =>
    [role, shadeAt(palette.colors[index], palette.shades?.[role])]))
}

export function paletteMode(background) {
  return buttonTextColor(background) === "#FFFFFF" ? "dark" : "light"
}

function strongestAccent(candidates, seed) {
  let best
  let chroma = -1
  for (const color of candidates) {
    if (color.hex === seed) return color
    const [, a, b] = toOklab(color.hex)
    const strength = Math.hypot(a, b)
    if (strength > chroma) {
      best = color
      chroma = strength
    }
  }
  return best
}

export const HOVER_CHANGE = 1.2

// Even a shade of pure black at 50 or pure white at 950 must be readable.
const inkLimit = { dark: shadeAt("#000000", 50), light: shadeAt("#FFFFFF", 950) }

// With fixed sources (a one-time repair or the alternate theme) keep the
// user's role choices. Generate can also choose better sources by contrast.
function chooseRoles(palette, fixed, requestedMode) {
  const { colors, seed } = palette
  const candidates = fixed ? [] : colors.map((_, index) => swatch(colors, index))
    .sort((a, b) => a.light - b.light)
  // The median keeps the natural theme independent of the API's ordering.
  const middle = fixed?.background ?? candidates[Math.floor(candidates.length / 2)]
  const mode = requestedMode ?? paletteMode(middle.hex)
  const dark = mode === "dark"
  const repair = fixed && !requestedMode
  if (!dark) candidates.reverse()
  const shade = (source, step) => swatch(colors, source.index, step)
  const scale = ({ index }) => shadeScale(colors[index]).map(({ hex, step }) =>
    ({ hex, step, index, light: luminance(hex) }))

  // Leave room for a readable foreground and a visible button on both fills.
  const page = fixed?.background ?? candidates[0]
  const readable = color => contrastRatio(inkLimit[mode], color.hex) >= AA_NORMAL
  // A one-time repair can keep a more pronounced card or mid-tone page
  // when its actual text works. The normal surface preference is for Auto.
  const keepFill = color => readable(color) || (repair && paletteMode(color.hex) === mode &&
    contrastRatio(fixed.text.hex, color.hex) >= AA_NORMAL)
  const background = keepFill(page) ? page : shade(page, dark ? 950 : 50)
  // Subtle but distinct surfaces leave more room for the text and controls.
  function surfaceScore(color) {
    const ratio = contrastRatio(background.hex, color.hex)
    return readable(color) && ratio >= 1.06 ? Math.abs(ratio - 1.18) : Infinity
  }
  function bestSurface(options) {
    return options.reduce((best, color) => surfaceScore(color) < surfaceScore(best) ? color : best)
  }
  let surface = fixed?.surface ?? bestSurface(candidates)
  if (repair ? !keepFill(surface) : surfaceScore(surface) > 0.28) {
    surface = bestSurface(scale(fixed?.surface ?? page))
  }

  const contrast = ({ hex }) => Math.min(contrastRatio(hex, background.hex), contrastRatio(hex, surface.hex))
  const ink = fixed?.text ?? candidates.at(-1)
  const source = fixed?.accent ?? candidates.find(color => color.hex === seed) ?? ink
  const textSource = fixed?.text ?? candidates.findLast(color => color.hex !== source.hex) ?? ink
  const text = contrast(ink) >= AA_NORMAL ? ink : shade(textSource, dark ? 50 : 950)

  // Use a distinct, saturated swatch for actions when possible. Fall back to
  // a tint of the accent itself, testing the final 8-bit color at every step.
  const visible = color => (repair || color.hex !== text.hex) && contrast(color) >= UI_CONTRAST
  let accent = fixed?.accent ?? strongestAccent(candidates.filter(visible), seed)
  if (!accent || !visible(accent)) {
    const target = dark ? 0.55 : 0.10
    const options = scale(source).filter(visible)
    accent = options.find(color => color.step === 500) ??
      options.sort((a, b) => Math.abs(a.light - target) - Math.abs(b.light - target))[0] ??
      shade(source, dark ? 50 : 950)
  }
  // If keeping a mid-tone fill leaves no passing shade, retry once with
  // the same sources and the stricter fill limits used by generated themes.
  if (repair && (contrast(text) < AA_NORMAL || contrast(accent) < UI_CONTRAST ||
      contrast({ hex: hoverColor(accent.hex, background.hex, surface.hex) }) < UI_CONTRAST)) {
    return chooseRoles(palette, fixed, mode)
  }
  return { background, text, surface, accent }
}

export function assignColors(palette, { repair = false } = {}) {
  const sources = chooseRoles(palette, repair ? roleSources(palette) : undefined)
  const roles = {}
  const shades = {}
  for (const [role, { index, step }] of Object.entries(sources)) {
    roles[role] = index
    if (step !== 500) shades[role] = step
  }
  return { ...palette, assignment: repair ? palette.assignment ?? "manual" : "auto", roles, shades }
}

export function refreshAssignment(palette) {
  return palette.assignment === "auto" ? assignColors(palette) : palette
}

export function alternateColors(palette, mode) {
  const sources = chooseRoles(palette, roleSources(palette), mode)
  return Object.fromEntries(Object.entries(sources).map(([role, { hex }]) => [role, hex]))
}

export function setManualRole(palette, role, index) {
  const roles = { ...palette.roles, [role]: index }
  if (!palette.assignment) return { ...palette, roles }
  const shades = { ...palette.shades }
  delete shades[role]
  return { ...palette, assignment: "manual", roles, shades }
}

// Keep the same label color where possible. Near black or white, try the
// other direction so the hover fill still changes visibly.
export function hoverColor(accent, background, surface) {
  const options = shadeScale(accent).map(({ hex }) => hex)
    .filter(hex => contrastRatio(hex, accent) >= HOVER_CHANGE &&
      Math.min(contrastRatio(hex, background), contrastRatio(hex, surface)) >= UI_CONTRAST)
  const label = buttonTextColor(accent)
  options.sort((a, b) => Number(buttonTextColor(b) === label) - Number(buttonTextColor(a) === label)
    || contrastRatio(a, accent) - contrastRatio(b, accent))
  return options[0] ?? buttonTextColor(accent)
}
