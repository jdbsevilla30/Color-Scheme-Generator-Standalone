import { expect, test } from "@playwright/test"
import { normalizeDesign, resolveTokens } from "../src/design/contract.js"
import { designSystem } from "../src/design/system.js"
import { assignColors } from "../src/lib/assignment.js"
import { defaultGradient, setPlacement } from "../src/lib/gradients.js"
import { AA_NORMAL, contrastRatio, UI_CONTRAST } from "../src/lib/preview.js"

function design(colors) {
  const palette = assignColors({ colors, seed: colors[0], harmony: "analogic", locks: colors.map(() => true) })
  return normalizeDesign({ version: 1, palette })
}

test("one to 100 swatches produce a deterministic system with legible action and status colors", () => {
  const sets = [
    ["#000000"], ["#FFFFFF"], ["#123456"], ["#777777"], ["#FF0000"], ["#FFFF00"], ["#BFAB30"],
    ["#000000", "#010101"], ["#FFFFFF", "#FFFFEE"],
    ["#225C46", "#23605C", "#245665", "#244569", "#25326E"],
    Array.from({ length: 100 }, (_, i) => "#" + (0x112200 + i).toString(16).toUpperCase()),
  ]
  for (const colors of sets) {
    const input = design(colors)
    const before = structuredClone(input)
    const system = designSystem(input)
    expect(system).toEqual(designSystem(input))
    expect(input).toEqual(before)
    expect(system.palette).toEqual(colors)
    for (const [mode, theme] of Object.entries(system.themes)) {
      const { background, accent, surface, text } = resolveTokens(input.palette, mode)
      expect(theme).toMatchObject({ primary: accent, background, surface, text })
      expect(theme.primary).not.toBe(theme.secondary)
      for (const role of ["primary", "secondary", "success", "warning", "error", "info"]) {
        expect(contrastRatio(theme[role], theme.background)).toBeGreaterThanOrEqual(UI_CONTRAST)
        expect(contrastRatio(theme[role], theme["on-" + role])).toBeGreaterThanOrEqual(AA_NORMAL)
      }
    }
  }
})

test("manual and legacy palettes, website overrides and typography keep their exact values", () => {
  const input = design(["#123456", "#FFFEEE", "#579840"])
  const palette = { ...input.palette, assignment: "manual" }
  const custom = {
    ...input, palette, initialMode: "dark", content: { siteName: " Meadow  Coffee " },
    typography: { heading: { font: "serif", weight: 700, scale: "generous" }, body: { scale: "compact", letterSpacing: 0.02 } },
    themes: { light: { accent: "#112233" }, dark: { text: "#124" } },
    elementColors: { button: 2, buttonText: "#EDC", border: 0, page: "#121212", card: "#123", buttonHover: "#345" },
    appearance: { buttonStyle: "pill", spacing: "relaxed", radius: 23, shadows: true, roundedCorners: false, cardBorders: false },
  }
  const system = designSystem(custom)
  expect(system.name).toBe("Meadow Coffee")
  expect(system.mode).toBe("dark")
  expect(system.themes.light.primary).toBe("#112233")
  expect(system.themes.dark).toMatchObject({
    text: "#112244", button: "#579840", "button-text": "#EEDDCC", "button-hover": "#334455",
    background: "#121212", surface: "#112233", border: "#123456",
  })
  expect(system.typography.hero).toMatchObject({ family: "Georgia", weight: 700, fontSize: 64, mobileSize: 46 })
  expect(system.typography.body).toMatchObject({ fontSize: 14, letterSpacing: 0.02 })
  expect(system.radius).toEqual({ card: 0, control: 0, button: 0 })
  expect(system.border.card).toBe(0)
  expect(system.spacing.panel).toBe(27)
  expect(system.shadows.card).not.toBe("none")
  delete palette.assignment
  delete palette.shades
  const legacy = designSystem({ ...input, palette })
  for (const mode of ["light", "dark"]) expect(legacy.themes[mode].primary).toBe(resolveTokens(palette, mode).accent)
})

test("only enabled effects are exported and unsafe data never enters the token model", () => {
  const input = design(["#123456", "#FEDCBA"])
  const gradient = setPlacement(defaultGradient(input.palette.colors), true, "buttons")
  const enabled = designSystem({ ...input, gradient, appearance: { buttonStyle: "outline" } })
  expect(enabled.gradient.background).toContain("linear-gradient")
  expect(enabled.border.button).toBe(1)
  const disabled = designSystem({ ...input, gradient: { ...gradient, enabled: false },
    media: { imageUpload: "data:image/png;base64,iVBORw0KGgoAAAA=", overlayEnabled: false, imageAlt: "Private photo" },
    elementColors: { imageOverlay: "#123" }, appearance: { buttonStyle: "outline" } })
  expect(JSON.stringify(disabled)).not.toMatch(/imageOverlay|data:image|Private photo|gradient/)
  expect(disabled.border.button).toBe(2)
  expect(() => designSystem({ ...input, version: 2 })).toThrow(/version/)
  expect(() => designSystem({ ...input, themes: { dark: { text: "url(x)" } } })).toThrow(/color/)
  expect(() => designSystem({ ...input, typography: { body: { font: "url(x)" } } })).toThrow(/font/)
})
