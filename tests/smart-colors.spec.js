import { expect, test } from "@playwright/test"
import { normalizeDesign, parseDesignJson, resolveTokens, designMode } from "../src/design/contract.js"
import { resolveElementColors } from "../src/design/element-colors.js"
import { exportFiles } from "../src/design/exports.js"
import { designShareUrl, readSharedDesign } from "../src/design/sharing.js"
import { assignColors, baseRoleColors, setManualRole } from "../src/lib/assignment.js"
import { checkContrast, contrastFixes, formatRatio } from "../src/lib/contrast.js"
import { contrastRatio, DEFAULT_ROLES } from "../src/lib/preview.js"
import { DEFAULT_PREVIEW } from "../src/lib/sessions.js"
import { addToHistory, readSharedPalette, shareUrl, validateSnapshot } from "../src/lib/snapshots.js"
import { websiteChecks } from "../src/lib/website-contrast.js"

const url = "https://example.org/studio/?project=1#preview"
const legacy = {
  seed: "#24674E", harmony: "analogic",
  colors: ["#225C46", "#23605C", "#245665", "#244569", "#25326E"],
  locks: [true, false, false, true, false], roles: DEFAULT_ROLES,
}

test("the reported Analogous palette needs derived colors even with the best possible raw pair", () => {
  const before = structuredClone(legacy)
  const { colors } = legacy
  const old = checkContrast({ palette: legacy }, DEFAULT_PREVIEW)
  expect(formatRatio(old.ratio)).toBe("1.53:1")
  expect(formatRatio(Math.max(...colors.flatMap(a => colors.map(b => contrastRatio(a, b)))))).toBe("1.65:1")
  const palette = assignColors(legacy)
  expect(legacy).toEqual(before)
  expect(palette.colors).toBe(legacy.colors)
  expect(palette.locks).toBe(legacy.locks)
  expect(palette.assignment).toBe("auto")
  expect(designMode({ palette })).toBe("dark")
  expect(palette.shades).toEqual({ text: 50, accent: 200 })
  expect(baseRoleColors(palette)).toEqual({
    background: "#25326E", surface: "#244569", text: "#F1F5F3", accent: "#B3C6C4",
  })
  const result = checkContrast({ palette }, DEFAULT_PREVIEW)
  expect(formatRatio(result.ratio)).toBe("10.85:1")
  expect(formatRatio(contrastRatio(result.roles.text, result.roles.surface))).toBe("8.96:1")
  expect(formatRatio(result.buttonRatio)).toBe("11.79:1")
  expect(baseRoleColors(assignColors({ ...legacy, colors: [...colors].reverse() }))).toEqual(baseRoleColors(palette))
})

test("Smart Auto uses readable raw colors regardless of position, lock state or source", () => {
  const colors = ["#EAEFE1", "#FAF8F0", "#24674E", "#17362C", "#BFC99F"]
  const palette = assignColors({ ...legacy, source: "image", colors, locks: colors.map(() => true) })
  expect(palette.roles).toEqual({ background: 1, text: 3, surface: 0, accent: 2 })
  expect(palette.shades).toEqual({})
  expect(palette.source).toBe("image")
  expect(palette.locks.every(Boolean)).toBe(true)
  expect(assignColors(palette)).toEqual(palette)
  expect(readSharedPalette(shareUrl(palette, url)).palette).toEqual(palette)
})

test("a targeted AA edit of a raw swatch also refreshes the Smart Auto website", () => {
  const colors = ["#17362C", "#24674E", "#BFC99F", "#EAEFE1", "#FAF8F0"]
  const palette = assignColors({ ...legacy, colors, locks: colors.map(() => false) })
  const preview = { ...DEFAULT_PREVIEW, foreground: 0, background: 1 }
  const fixes = contrastFixes({ palette }, preview)
  expect(fixes).toHaveLength(2)
  for (const { design, hex, selection } of fixes) {
    expect(design.palette.colors).toEqual(colors.map((color, i) => i === selection.index ? hex : color))
    expect(design.palette).toEqual(assignColors(design.palette))
    expect(checkContrast(design, preview).ratio).toBeGreaterThanOrEqual(4.5)
    for (const mode of ["light", "dark"]) expect(websiteChecks(design, mode).filter(row => !row.passed)).toEqual([])
  }
})

test("one-shot repair keeps manual sources, and assigning one role clears just its shade", () => {
  const fixed = assignColors(legacy, { repair: true })
  expect(fixed.assignment).toBe("manual")
  expect(fixed.roles).toEqual(legacy.roles)
  expect(fixed.colors).toEqual(legacy.colors)
  expect(fixed.locks).toEqual(legacy.locks)
  expect(fixed.shades).toEqual({ text: 50, accent: 200 })
  const changed = setManualRole(assignColors(legacy), "text", 4)
  expect(changed.assignment).toBe("manual")
  expect(changed.shades).toEqual({ accent: 200 })
  expect(checkContrast({ palette: changed }, DEFAULT_PREVIEW).ratio).toBe(1)
  const repair = assignColors(changed, { repair: true })
  expect(repair.roles).toEqual(changed.roles)
  expect(repair.shades).toEqual(fixed.shades)
  expect(websiteChecks({ palette: repair }, "dark").every(row => row.passed)).toBe(true)
  expect(assignColors(repair)).toEqual(assignColors(legacy))
})

test("repairing an invisible button leaves readable manual card and text colors alone", () => {
  const palette = {
    ...legacy, assignment: "manual", colors: ["#000000", "#FFFFFF", "#151515", "#AAAAAA", "#FFFFFF"],
  }
  const repaired = assignColors(palette, { repair: true })
  expect(repaired.roles).toEqual(palette.roles)
  expect(Object.keys(repaired.shades)).toEqual(["accent"])
  expect(baseRoleColors(repaired)).toMatchObject({ background: "#FFFFFF", surface: "#AAAAAA", text: "#000000" })
  expect(websiteChecks({ palette: repaired }, "light").filter(row => !row.passed)).toEqual([])
})

test("both themes meet unrounded targets with 1–100 swatches, near duplicates, extremes and mixed palettes", () => {
  const sets = [
    legacy.colors, ["#000000"], ["#FFFFFF"], ["#777777"], ["#FF0000"], ["#FFFF00"],
    ["#FFFFFF", "#000000"], ["#FFFFFF", "#FFFFFE", "#FFFEFD"], ["#000000", "#000001"],
    ["#797951", "#FFFFFF", "#7A7A37"], Array(100).fill("#456789"),
    Array.from({ length: 100 }, (_, index) => "#" + (0x112200 + index).toString(16).toUpperCase()),
  ]
  let seed = 0x24674E
  for (let i = 0; i < 128; i++) {
    sets.push(Array.from({ length: 1 + i % 17 }, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return "#" + (seed >>> 8).toString(16).padStart(6, "0").toUpperCase()
    }))
  }
  for (const colors of sets) {
    const palette = assignColors({ ...legacy, seed: colors[0], colors, locks: colors.map((_, i) => i % 2 === 0) })
    const design = normalizeDesign({ version: 1, palette })
    for (const mode of ["light", "dark"]) {
      const tokens = resolveTokens(palette, mode)
      const context = mode + " " + colors.join(",")
      expect(tokens.background, context).not.toBe(tokens.surface)
      expect(tokens.hover, context).not.toBe(tokens.focus)
      for (const fill of [tokens.background, tokens.surface]) {
        for (const ink of [tokens.text, tokens.muted]) expect(contrastRatio(ink, fill), context).toBeGreaterThanOrEqual(4.5)
        for (const ink of [tokens.accent, tokens.border, tokens.focus, tokens.hover]) {
          expect(contrastRatio(ink, fill), context).toBeGreaterThanOrEqual(3)
        }
      }
      expect(contrastRatio(tokens.accent, tokens["accent-foreground"]), context).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(tokens.hover, tokens["hover-foreground"]), context).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(tokens.hover, tokens.accent), context).toBeGreaterThanOrEqual(1.2)
      const outline = { ...design, appearance: { buttonStyle: "outline" } }
      expect(websiteChecks(outline, mode).filter(row => !row.passed), context).toEqual([])
    }
  }
})

test("the audit uses real card, page, outline, hover and text overrides without changing them", () => {
  const palette = assignColors(legacy)
  const design = normalizeDesign({
    version: 1, palette, appearance: { buttonStyle: "outline" },
    themes: { light: { text: "#FFFFFF" } },
    elementColors: { page: "#FFFFFF", card: "#FFFFFF", hero: 0, heading: 0, button: "#FFFFFF",
      border: "#FFFFFF", buttonHover: "#000000", buttonText: "#000000" },
  })
  const saved = structuredClone(design)
  const checks = websiteChecks(design, "dark")
  const failed = checks.filter(c => !c.passed).map(c => c.label)
  expect(failed).toEqual(expect.arrayContaining(["Page text", "Card text", "Heading", "Borders", "Button label",
    "Button visibility", "Hover label", "Focus ring"]))
  const card = checkContrast(design, { ...DEFAULT_PREVIEW, background: "surface" })
  expect(card.background.color).toBe("#FFFFFF")
  expect(card.background.field).toBe("card")
  expect(card.ratio).toBe(checks.find(row => row.label === "Card text").ratio)
  const elements = resolveElementColors(design, resolveTokens(palette, "dark"))
  expect(elements.buttonFill).toBe("#25326E")
  expect(card.buttonRatio).toBe(contrastRatio("#000000", elements.buttonFill))
  expect(websiteChecks(design, "light")[0].ratio).toBe(1)
  expect(design).toEqual(saved)
})

test("readable custom headings and footer copy cannot hide other text on the same fill", () => {
  const palette = assignColors(legacy)
  const { text, muted, background } = resolveTokens(palette, "dark")
  const design = {
    palette, template: "editorial",
    elementColors: { hero: text, heading: background, description: background, section1: background,
      section1Background: text, footer: background, footerBackground: text, card: muted },
  }
  const results = template => Object.fromEntries(websiteChecks({ ...design, template }, "dark").map(row => [row.label, row.passed]))
  expect(results("editorial")).toMatchObject({
    Heading: true, Description: true, "Hero label": false, "Section 1 heading": true,
    "Section 1 text": false, "Footer text": true, "Footer link": false,
  })
  expect(results("auth")["Card secondary text"]).toBe(false)
  const saas = results("saas")
  expect(saas["Card secondary text"]).toBeUndefined()
  expect(saas["Hero label"]).toBeUndefined()
  expect(saas["Section 1 text"]).toBeUndefined()
})

test("history, both URL formats and JSON preserve role sources, mode and shades without upgrading legacy snapshots", () => {
  const auto = assignColors(legacy)
  const manual = { ...auto, assignment: "manual" }
  expect(addToHistory([legacy, auto], manual)).toEqual([manual, legacy, auto])
  for (const palette of [legacy, auto, manual]) {
    const link = shareUrl(palette, url)
    expect(readSharedPalette(link)).toEqual({ palette, invalid: false })
    expect(new URL(link).searchParams.get("palette")).toMatch(palette.assignment ? /^3\./ : /^1\./)
    const design = normalizeDesign({ version: 1, palette, initialMode: "light" })
    const full = designShareUrl(design, link)
    expect(readSharedDesign(full).design).toEqual(design)
    expect(new URL(full).searchParams.has("palette")).toBe(false)
    expect(new URL(full).hash).toBe("#preview")
    const files = exportFiles(design, "")
    expect(parseDesignJson(files["design.json"])).toEqual(design)
    const tokens = resolveTokens(palette, "light")
    expect(files["styles.css"]).toContain("--site-text: " + tokens.text)
    expect(files["tailwind-theme.css"]).toContain("--color-site-text: " + tokens.text)
    expect(files["shadcn-theme.css"]).toContain("--foreground: " + tokens.text)
    if (palette.assignment) {
      expect(files["tailwind-theme.css"]).toContain("--color-site-hover: " + tokens.hover)
      expect(files["shadcn-theme.css"]).toContain("--primary-hover: " + tokens.hover)
    }
  }
})

test("invalid modes, shade steps and truncated palette links are rejected", () => {
  const auto = assignColors(legacy)
  for (const invalid of [
    { assignment: "smart" }, { assignment: null }, { assignment: ["auto"] }, { assignment: undefined },
    { shades: [] }, { shades: null }, { shades: { surface: -1 } }, { shades: { accent: 55 } },
    { shades: { background: "50" } }, { shades: { text: "#FFFFFF" } },
  ]) {
    const palette = { ...auto, ...invalid }
    expect(validateSnapshot(palette)).toBeNull()
    expect(() => normalizeDesign({ version: 1, palette })).toThrow(/palette/)
  }
  for (const initialMode of ["auto", "unknown", ["light"], null]) {
    expect(() => normalizeDesign({ version: 1, palette: auto, initialMode })).toThrow(/mode/)
  }
  const link = shareUrl(auto, url)
  for (const invalid of [link.replace(".auto.", ".bad."), link.replace(".auto.", "."), link.replace("-50-", "-60-"),
    link.replace("-200", ""), link.replace("#preview", ".extra.bad")]) {
    expect(readSharedPalette(invalid)).toEqual({ palette: null, invalid: true })
  }
})
