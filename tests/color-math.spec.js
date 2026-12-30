import { expect, test } from "@playwright/test"
import { normalizeDesign } from "../src/design/contract.js"
import { luminance } from "../src/lib/color.js"
import { AA_NORMAL, checkContrast, contrastFixes, formatRatio } from "../src/lib/contrast.js"
import { addStop, defaultGradient, gradientBackground, MAX_STOPS, removeStop } from "../src/lib/gradients.js"
import { contrastRatio } from "../src/lib/preview.js"
import { DEFAULT_PREVIEW, DEFAULT_TOOLS, sessionData } from "../src/lib/sessions.js"
import { formatShades, shadeScale } from "../src/lib/shades.js"
import { simulateVision } from "../src/lib/vision.js"

const colors = ["#797951", "#FFFFFF", "#7A7A37", "#AABBCC", "#000000"]
const design = normalizeDesign({
  version: 1, palette: {
    seed: colors[0], harmony: "analogic", colors, locks: [false, false, false, false, true],
    roles: { text: 0, background: 1, surface: 3, accent: 2 },
  },
})

test("every scale keeps its source at 500 and darkens from 50 through 950", () => {
  for (const base of [...colors, "#FF0000", "#00FF00", "#0000FF", "#FF00FF", "#030404", "#FFFFFE"]) {
    const scale = shadeScale(base)
    expect(scale.map(({ step }) => step)).toEqual([50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950])
    expect(scale[5].hex).toBe(base)
    const levels = scale.map(({ hex }) => luminance(hex))
    expect(levels).toEqual([...levels].sort((a, b) => b - a))
    expect(scale.every(({ hex }) => /^#[0-9A-F]{6}$/.test(hex))).toBe(true)
  }
  const all = JSON.parse(formatShades(colors, null, "json"))
  colors.forEach((hex, i) => expect(all["color-" + (i + 1)][500]).toBe(hex))
  expect(formatShades(colors, 2)).toContain("--color-3-500: #7A7A37;")
  expect(formatShades(colors, 2)).not.toContain("--color-1-")
  expect(formatShades(colors, null, "tailwind")).toMatch(/^@theme \{/)
})

test("gradient stops follow swatches, order by position, and leave the input unchanged", () => {
  const gradient = defaultGradient(colors)
  gradient.stops[0].position = 85
  gradient.stops[1].source = "#DDCCBB"
  expect(gradientBackground(gradient, ["#654321", ...colors.slice(1)])).toBe(
    "linear-gradient(120deg, #DDCCBB 25%, #7A7A37 50%, #AABBCC 75%, #654321 85%, #000000 100%)",
  )
  expect(gradient.stops[0].position).toBe(85)
  const single = defaultGradient(["#000000"])
  expect(single.stops).toHaveLength(2)
  expect(single.stops[1].source).not.toBe("#000000")
  expect(removeStop(single)).toBe(single)
})

test("removing then adding mesh points uses open positions and honors the stop limit", () => {
  let gradient = { ...defaultGradient(colors), type: "mesh" }
  gradient = removeStop(gradient)
  while (gradient.stops.length < MAX_STOPS) {
    gradient = addStop(gradient, colors)
    const points = new Set(gradient.stops.map(stop => [stop.x, stop.y].join(",")))
    expect(points.size).toBe(gradient.stops.length)
  }
  expect(addStop(gradient, colors)).toBe(gradient)
  expect(gradientBackground(gradient, colors).match(/radial-gradient/g)).toHaveLength(MAX_STOPS)
})

test("WCAG comparisons use unrounded luminance on both sides of the threshold", () => {
  expect(contrastRatio("#FFFFFF", "#000000")).toBe(21)
  expect(contrastRatio(colors[0], colors[0])).toBe(1)
  expect(contrastRatio("#0000FF", "#FFFFFF")).toBeCloseTo(8.59247, 5)
  const fail = checkContrast(design, DEFAULT_PREVIEW)
  const pass = checkContrast(design, { ...DEFAULT_PREVIEW, foreground: 2 })
  expect(fail.ratio).toBeCloseTo(4.499915, 6)
  expect(pass.ratio).toBeCloseTo(4.500165, 6)
  expect(formatRatio(fail.ratio)).toBe("<4.50:1")
  expect(formatRatio(pass.ratio)).toBe("4.50:1")
  expect(contrastFixes(design, { ...DEFAULT_PREVIEW, foreground: 2 })).toEqual([])
  expect(contrastFixes(design, DEFAULT_PREVIEW)).toHaveLength(2)
})

test("AA fixes are verified against rendered colors and protect locks and duplicate swatches", () => {
  for (const locked of [0, 1]) {
    const palette = { ...design.palette, locks: colors.map((_, index) => index === locked) }
    const fixes = contrastFixes({ ...design, palette }, DEFAULT_PREVIEW)
    expect(fixes).toHaveLength(1)
    const [fix] = fixes
    expect(fix.design.palette.colors[locked]).toBe(colors[locked])
    expect(fix.design.palette.locks).toEqual(palette.locks)
    expect(fix.design.palette.roles).toEqual(palette.roles)
    expect(new Set(fix.design.palette.colors).size).toBe(colors.length)
    expect(checkContrast(fix.design, DEFAULT_PREVIEW).ratio).toBeGreaterThanOrEqual(AA_NORMAL)
  }
  expect(contrastFixes({ ...design, palette: { ...design.palette, locks: colors.map(() => true) } }, DEFAULT_PREVIEW)).toEqual([])
  expect(contrastFixes(design, { ...DEFAULT_PREVIEW, background: 0 })).toEqual([])
  expect(design.palette.colors).toEqual(colors)
})

test("a simulated alternate theme uses the actual site colors for contrast and fixes", () => {
  const dark = { ...design, themes: { dark: { text: "#AA0000", background: "#AB1010" } } }
  const controls = { ...DEFAULT_PREVIEW, siteMode: "dark", vision: "protanopia" }
  expect(checkContrast(dark, controls).ratio).toBe(contrastRatio("#AA0000", "#AB1010"))
  const fixes = contrastFixes(dark, controls)
  expect(fixes.length).toBeGreaterThan(0)
  for (const fix of fixes) {
    expect(fix.design.palette).toBe(dark.palette)
    expect(checkContrast(fix.design, controls).ratio).toBeGreaterThanOrEqual(AA_NORMAL)
    expect(fix.design.themes.dark[fix.selection.value]).toBe(fix.hex)
  }
})

test("color vision transforms use linear RGB, with neutral black and white endpoints", () => {
  for (const [mode, red] of Object.entries({
    none: "#FF0000", protanopia: "#6D5F00", deuteranopia: "#A39000", tritanopia: "#FF000F", grayscale: "#7F7F7F",
  })) {
    expect(simulateVision("#FF0000", mode)).toBe(red)
    for (const hex of ["#000000", "#FFFFFF"]) expect(simulateVision(hex, mode)).toBe(hex)
  }
})

test("old sessions and invalid tool fields recover without injecting CSS or losing the design", () => {
  expect(sessionData(design).tools).toEqual(DEFAULT_TOOLS)
  const gradient = defaultGradient(colors)
  gradient.stops[0].source = "red); background: url(bad)"
  const data = sessionData(design, {}, { foreground: 99, vision: "toString" }, { tab: "unknown", shadeIndex: -1, gradient })
  expect(data.tools).toEqual(DEFAULT_TOOLS)
  expect(data.preview).toMatchObject(DEFAULT_PREVIEW)
  expect(data.design).toBe(design)
})

test("an existing alternate theme cannot conceal the color offered by an AA fix", () => {
  const input = {
    ...design,
    palette: { ...design.palette, colors: ["#AAAABB", "#BBBBCC", "#12AAAB", "#5D5249", "#000000"] },
    themes: { dark: { background: "#141414", text: "#FEFEFE" } },
  }
  const fix = contrastFixes(input, DEFAULT_PREVIEW).find(({ selection }) => selection.value === "background")
  const result = checkContrast(fix.design, DEFAULT_PREVIEW)
  expect(fix.selection.target).toBe("theme")
  expect(result.background.color).toBe(fix.hex)
  expect(result.foreground.color).toBe("#AAAABB")
  expect(result.ratio).toBeGreaterThanOrEqual(AA_NORMAL)
  expect(fix.design.themes.dark).toEqual(input.themes.dark)
  expect(fix.design.palette).toBe(input.palette)
})
