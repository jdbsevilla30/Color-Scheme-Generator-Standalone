import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { unzipSync, strFromU8 } from "fflate"
import { DESIGN_DEFAULTS, DESIGN_JSON_LIMIT, TEMPLATES, VIEWPORTS, normalizeDesign, parseDesignJson, resolveTokens, textMetrics } from "../src/design/contract.js"
import { exportFiles } from "../src/design/exports.js"
import { FONT_PATH, fontFace } from "../src/design/render.js"
import { ENCODED_DESIGN_LIMIT, designShareUrl, readSharedDesign } from "../src/design/sharing.js"
import { zipWebsite } from "../src/design/exports.js"
import { shareUrl } from "../src/lib/snapshots.js"
import { designToFigma, fontCandidates } from "../figma-plugin/model.js"
import { TEMPLATE_MODELS } from "../src/design/templates.js"
import { fixture, palette } from "./fixtures.js"

const stylesheet = readFileSync(new URL("../src/design/site.css", import.meta.url), "utf8")

test("design validation fills optional fields and extracts independent known values", () => {
  const input = { version: 1, palette: { ...palette, seed: "abc" }, typography: { body: { lineHeight: 1.75, unknown: "<style>" } }, unrelated: 4 }
  const normalized = normalizeDesign(input)
  assert.deepEqual(normalized.typography.heading, DESIGN_DEFAULTS.typography.heading)
  assert.equal(normalized.typography.body.lineHeight, 1.75)
  assert.equal(normalized.palette.seed, "#AABBCC")
  assert.equal(normalized.unrelated, undefined)
  assert.equal(normalized.typography.body.unknown, undefined)
  assert.notEqual(normalized.palette.locks, input.palette.locks)
  assert.deepEqual(parseDesignJson(JSON.stringify(normalized)), normalized)
  assert.deepEqual(fixture({ palette: { ...palette, source: "image" } }).palette.source, "image")
})

test("invalid values fail before rendering or exporting", () => {
  const invalid = [
    { version: 9 }, { palette: { ...palette, seed: "#a" } }, { palette: { ...palette, locks: [] } },
    { palette: { ...palette, colors: new Array(5) } }, { palette: { ...palette, locks: new Array(5) } },
    { palette: { ...palette, roles: { background: 0 } } }, { template: "<script>" }, { viewport: 1440 },
    { typography: null }, { typography: { heading: null } },
    ...[{ font: "url(junk)" }, { font: "serif", weight: 500 }, { size: "skip", scale: "huge" },
      { lineHeight: 2.01 }, { lineHeight: 1.51 }, { letterSpacing: Infinity }, { weight: "400" }]
      .map((heading) => ({ typography: { heading } })),
  ]
  for (const override of invalid) {
    const input = { version: 1, palette, ...override }
    assert.throws(() => normalizeDesign(input))
    assert.throws(() => exportFiles(input, stylesheet))
  }
  assert.throws(() => fontFace("../bad.woff2"))
  assert.throws(() => parseDesignJson("{"))
  assert.throws(() => parseDesignJson(JSON.stringify(fixture()) + " ".repeat(DESIGN_JSON_LIMIT)), /limit/)
})

test("semantic colors and responsive text metrics resolve deterministically", () => {
  const tokens = resolveTokens(palette)
  assert.deepEqual(tokens, {
    background: "#FBF9FF", text: "#25213A", surface: "#EEE8FC", accent: "#7652CD",
    "accent-foreground": "#FFFFFF", border: "#BEB8CD", muted: "#433F57", focus: "#000000",
  })
  assert.equal(textMetrics(fixture().typography, "hero", 375).fontSize, 37)
  assert.equal(textMetrics(fixture().typography, "hero", 768).fontSize, 52)
  assert.equal(textMetrics(fixture({ typography: { body: { scale: "compact" } } }).typography, "body", 375).fontSize, 14)
})

test("design and legacy URLs round-trip with precedence, limits, and recovery", () => {
  const design = fixture({
    template: "dashboard", viewport: "mobile",
    typography: { heading: { font: "serif", weight: 400 }, body: { font: "mono", letterSpacing: 0.16 } },
  })
  for (const root of ["/", "/studio/"]) {
    const location = "https://example.org" + root + "?campaign=demo#preview"
    const legacy = shareUrl(palette, location)
    const link = designShareUrl(design, legacy)
    const url = new URL(link)
    assert.equal(url.pathname, root)
    assert.equal(url.hash, "#preview")
    assert.equal(url.searchParams.get("campaign"), "demo")
    assert.equal(url.searchParams.has("palette"), false)
    assert.equal(new URL(shareUrl(palette, link)).searchParams.has("design"), false)
    assert.deepEqual(readSharedDesign(link).design, design)
    assert.equal(designShareUrl(design, link), link)
    assert.ok(link.length < 2048, link.length)
    assert.deepEqual(readSharedDesign(legacy).palette, palette)
    assert.deepEqual(readSharedDesign(legacy.replace("#", "&" + url.search.slice(url.search.indexOf("design=")) + "#")).design, design)
    for (const value of ["%", "%ZZ", "%ED%A0%80", "", "x".repeat(ENCODED_DESIGN_LIMIT + 1),
      "%41".repeat(ENCODED_DESIGN_LIMIT / 2), "%7B%22version%22%3A2%7D", "%7B%22version%22%3A1%7D", "a&d%65sign=b"]) {
      const invalid = readSharedDesign(legacy.replace("#", "&design=" + value + "#"))
      assert.match(invalid.invalid, /invalid/)
      assert.deepEqual(invalid.palette, palette)
    }
  }
})

test("website CSS matches the browser copy field on both Windows and Unix checkouts", () => {
  const unix = stylesheet.replaceAll("\r\n", "\n")
  const windows = unix.replaceAll("\n", "\r\n")
  const copied = exportFiles(fixture(), unix)["styles.css"]
  assert.equal(exportFiles(fixture(), windows)["styles.css"], copied)
  assert.ok(!copied.includes("\r"))
})

test("all ZIP artifacts match their copy output and import into the Figma model at each width", () => {
  const fontBytes = new Uint8Array([1, 2, 3])
  const fontLicense = "Example test license"
  const layers = (item) => [item, ...(item.children ?? []).flatMap(layers)]
  for (const template of Object.keys(TEMPLATES)) {
    for (const [viewport, { width }] of Object.entries(VIEWPORTS)) {
      const design = fixture({ template, viewport })
      const files = exportFiles(design, stylesheet)
      const zip = unzipSync(zipWebsite(design, stylesheet, { fontBytes, fontLicense }))
      for (const [path, text] of Object.entries(files)) assert.equal(strFromU8(zip[path]), text)
      assert.deepEqual(zip[FONT_PATH], fontBytes)
      assert.equal(strFromU8(zip["assets/DM-Sans-OFL.txt"]), fontLicense)
      const spec = designToFigma(parseDesignJson(files["design.json"]))
      assert.equal(spec.width, width)
      assert.equal(spec.root.fill, "background")
      assert.equal(spec.root.direction, "VERTICAL")
      const nodes = layers(spec.root)
      assert.ok(nodes.some(({ component }) => component?.includes("card") || component === "Card"))
      assert.ok(nodes.some(({ stroke }) => stroke === "border"))
      assert.ok(nodes.some(({ metrics }) => metrics?.fontSize === (width === 375 ? 37 : 52)))
      assert.ok(nodes.some(({ direction }) => direction === "HORIZONTAL"))
      assert.match(files["tailwind-theme.css"], /@theme \{\s+--color-site-background:/)
      assert.match(files["shadcn-theme.css"], /--color-primary: var\(--primary\)/)
    }
  }
  const systemFonts = fixture({ typography: { heading: { font: "serif" }, body: { font: "sans" } } })
  assert.equal(unzipSync(zipWebsite(systemFonts, stylesheet))[FONT_PATH], undefined)
  assert.throws(() => zipWebsite(fixture(), stylesheet), /font/)
})

test("restaurant and event templates are simple pages with working in-page links and inert sample controls", () => {
  const layers = (item) => [item, ...(item.children ?? []).flatMap(layers)]
  assert.deepEqual(Object.keys(TEMPLATES), Object.keys(TEMPLATE_MODELS))
  for (const [template, label] of [["restaurant", "Restaurant page"], ["event", "Event page"]]) {
    assert.equal(TEMPLATES[template], label)
    assert.equal(normalizeDesign(fixture({ template })).template, template)
    const [header, main, footer] = TEMPLATE_MODELS[template].tree
    assert.deepEqual([header.tag, main.tag, footer.tag], ["header", "main", "footer"])
    const nodes = layers(main)
    const ids = new Set(nodes.map(({ attrs }) => attrs?.id).filter(Boolean))
    const nav = header.children.find(({ tag }) => tag === "nav")
    assert.ok(nav.children.length >= 2)
    for (const { attrs } of nav.children) assert.ok(ids.has(attrs.href.slice(1)), template + " nav target " + attrs.href)
    const sections = main.children.filter(({ tag, layout }) => tag === "section" && layout === "stack")
    assert.ok(sections.length >= 2 && sections.length <= 3)
    assert.ok(nodes.some(({ tag }) => tag === "h1"))
    assert.ok(nodes.some(({ layout, children }) => layout === "grid" && children.length === 3))
    assert.ok(nodes.some(({ tag, layout }) => tag === "a" && layout === "button"))
    for (const { tag, attrs = {} } of nodes) {
      if (tag === "form") assert.equal(attrs.action, undefined)
      if (tag === "button") assert.ok(attrs.type === "button" || (attrs.type === "submit" && attrs.disabled === ""))
    }
  }
})

test("Figma font mapping prefers requested weights and reports alternate families and styles", () => {
  const available = [{ family: "DM Sans", style: "Regular" }, { family: "DM Sans", style: "Semi Bold" }, { family: "Inter", style: "Bold" }]
  const candidates = fontCandidates({ font: "dm", weight: 600 }, available)
  assert.deepEqual(candidates[0], { font: available[1], substitution: null })
  assert.match(candidates[1].substitution, /DM Sans Regular/)
  assert.equal(fontCandidates({ font: "mono", weight: 700 }, available)[0].font.family, "Inter")
})
