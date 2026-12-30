import { mockFigma } from "./mock-figma.js"
import { test, expect } from "@playwright/test"
import { runInNewContext } from "node:vm"
import { importDesign } from "../figma-plugin/adapter.js"
import { designToFigma, fontCandidates } from "../figma-plugin/model.js"
import { pluginFiles } from "../figma-plugin/bundle.js"
import { TEMPLATES, VIEWPORTS } from "../src/design/contract.js"
import { exportFiles } from "../src/design/exports.js"
import { designSystem } from "../src/design/system.js"
import { assignColors } from "../src/lib/assignment.js"
import { defaultGradient } from "../src/lib/gradients.js"

const palette = assignColors({
  colors: ["#A8D3C4", "#FFFDEF", "#354A6C", "#68616D", "#EFCDAA"], seed: "#354A6C",
  harmony: "analogic", locks: [true, false, false, true, false],
})
const base = { version: 1, palette, template: "cafe", initialMode: "dark" }
const json = input => exportFiles(input, "")["design.json"]
const descend = item => [item, ...(item.children ?? []).flatMap(descend)]

test("all 17 templates import at all four widths with Auto Layout, both themes and editable components", async () => {
  for (const template of Object.keys(TEMPLATES)) {
    for (const [viewport, { width }] of Object.entries(VIEWPORTS)) {
      const input = { ...base, template, viewport, content: { siteName: "New Studio", heading: "Only good things" } }
      const { api, page, existing, resources, calls } = mockFigma()
      const { name, substitutions } = await importDesign(api, json(input))
      expect(name).toBe("New Studio · " + width + " px")
      expect(substitutions).toHaveLength(2)
      const [root] = page.selection
      expect(page.children).toHaveLength(3)
      expect(page.children[0]).toBe(existing)
      expect(root.width).toBe(width)
      expect(root.layoutMode).toBe("VERTICAL")
      expect(root.layoutSizingVertical).toBe("HUG")
      expect(root.fills[0].alias).toBe("background")
      const layers = descend(root)
      const heading = layers.find(item => item.characters === input.content.heading)
      expect(heading.fontSize).toBe(width === 375 ? 37 : 52)
      expect(heading.textStyleId).toBeTruthy()
      expect(layers.some(item => item.characters === "New Studio")).toBe(true)
      expect(layers.some(item => item.type === "INSTANCE")).toBe(true)
      expect(resources.find(item => item.type === "COLLECTION").bound).toEqual({ first: "Dark", second: "Light" })
      expect(resources.some(item => item.type === "VARIABLE" && item.name === "success")).toBe(true)
      expect(resources.filter(item => item.type === "TEXT_STYLE")).toHaveLength(5)
      expect(calls).toEqual(["zoom", "undo"])
    }
  }
})

test("font fallback, master reuse, status variables and overrides survive a single-mode file", async () => {
  const available = [{ family: "Arial", style: "Regular" }, { family: "DM Sans", style: "Semi Bold" }]
  expect(fontCandidates({ font: "dm", weight: 600 }, available)[0]).toEqual({ font: available[1], substitution: null })
  const input = {
    ...base, template: "saas", viewport: "mobile",
    content: { buttonLabel: "Try it", heading: "<svg onload='alert(1)'>" },
    appearance: { shadows: true, showThemeSwitch: false, radius: 24, cardBorders: false, spacing: "relaxed" },
    elementColors: { heading: 2, button: "#BEBEDA", buttonText: "#202020" },
  }
  const { api, page, resources } = mockFigma({ oneMode: true })
  const { substitutions } = await importDesign(api, json(input))
  expect(substitutions.join(" ")).toContain("one mode")
  const layers = descend(page.selection[0])
  expect(layers.find(node => node.characters === input.content.heading).fills[0].alias).toBe("element/heading")
  expect(layers.some(node => node.name === "Theme switch")).toBe(false)
  const cards = layers.filter(node => node.master?.name === "Card")
  expect(cards).toHaveLength(3)
  expect(new Set(cards.map(node => node.master)).size).toBe(1)
  expect(cards.map(node => node.children[0].characters)).toEqual(["Plan the week", "Keep decisions close", "Share progress"])
  expect(cards[0].effects[0].type).toBe("DROP_SHADOW")
  expect(cards[0].layoutSizingVertical).toBe("HUG")
  expect(cards[0].strokes).toBeUndefined()
  expect(cards[0].bound.cornerRadius.bound.first).toBe(24)
  expect(cards[0].bound.paddingLeft.bound.first).toBe(27)
  const buttons = layers.filter(node => node.master?.name === "Button")
  expect(buttons.map(node => node.children[0].characters)).toEqual(["Try it", "Sign up (sample)"])
  expect(buttons[0].fills[0].alias).toBe("element/button")
  expect(buttons[0].children[0].fills[0].alias).toBe("element/buttonText")
  expect(resources.some(item => item.name === "Light/primary")).toBe(true)
})

test("preset vectors, uploads, tints, gradients and disabled effects map to distinct layers", async () => {
  for (const type of ["linear", "radial", "mesh"]) {
    const input = { ...base,
      gradient: { ...defaultGradient(palette.colors), type, target: "hero" },
      media: { overlayEnabled: true }, elementColors: { illustration: 1, logo: 2 },
    }
    const spec = designToFigma(input)
    expect(spec.themes.dark.primary).toBe(designSystem(input).themes.dark.primary)
    const { api, page } = mockFigma()
    await importDesign(api, json(input))
    const layers = descend(page.selection[0])
    expect(layers.filter(node => node.type === "VECTOR").map(node => node.fills[0].alias))
      .toEqual(["element/logo", "element/illustration"])
    const intro = layers.find(node => node.name === "Introduction")
    expect(intro.fills.some(paint => paint.type === (type === "linear" ? "GRADIENT_LINEAR" : "GRADIENT_RADIAL"))).toBe(true)
  }
  const upload = "data:image/png;base64,iVBORw0KGgoAAAA="
  const input = { ...base, media: { logoUpload: upload, imageUpload: upload, imageFit: "contain", overlayEnabled: true, overlayOpacity: 40 },
    gradient: { ...defaultGradient(palette.colors), target: "hero", enabled: false } }
  const { api, page } = mockFigma()
  await importDesign(api, json(input), { logo: new Uint8Array([137]), hero: new Uint8Array([137]) })
  const nodes = descend(page.selection[0])
  expect(nodes.find(node => node.name === "Introduction").fills).toEqual([])
  const hero = nodes.find(node => node.name === "Hero image")
  expect(hero.fills[1]).toMatchObject({ type: "IMAGE", scaleMode: "FIT" })
  expect(hero.fills[2]).toMatchObject({ alias: "element/imageOverlay", opacity: 0.4 })
})

test("repeated imports avoid existing frames and include reusable controls even when the page omits them", async () => {
  const { api, page, existing } = mockFigma()
  const raw = json({ ...base, template: "dashboard" })
  await importDesign(api, raw)
  const [first] = page.selection
  const shelf = page.children.find(node => node.name.endsWith("Components"))
  expect(shelf.children.map(node => node.name)).toEqual(expect.arrayContaining(["Button", "Secondary button", "Card", "Input", "Notice / success"]))
  expect(first.x).toBeGreaterThan(existing.width)
  await importDesign(api, raw)
  expect(page.selection[0].x).toBeGreaterThan(shelf.x + shelf.width)
  expect(page.children).toContain(first)
})

test("invalid input and failed imports preserve existing artwork, selection and resources", async () => {
  for (const [fail, message] of [["validation", /version/], ["font", /font/], ["variable", /Variable/],
    ["text", /text style/], ["art", /SVG/], ["zoom", /Viewport/]]) {
    const { api, page, existing, resources, calls } = mockFigma({ fail })
    await expect(importDesign(api, fail === "validation" ? "{}" : json(base))).rejects.toThrow(message)
    expect(page.children).toEqual([existing])
    expect(page.selection).toEqual([existing])
    expect(calls).toEqual([])
    expect(resources.slice(2).every(item => item.removed)).toBe(true)
    if (fail === "font" || fail === "validation") expect(resources).toHaveLength(2)
  }
})

test("the compiled main runs without browser globals, reports errors and accepts a retry", async () => {
  const files = await pluginFiles()
  const { api, calls } = mockFigma()
  runInNewContext(files["main.js"], { figma: api, __html__: files["ui.html"] })
  expect(api.html).toContain("Create editable design")
  expect(JSON.parse(files["manifest.json"]).networkAccess.allowedDomains).toEqual(["none"])
  await api.ui.onmessage({ type: "import", json: "null" })
  expect(calls[0].type).toBe("error")
  const request = { type: "import", json: json(base) }
  await Promise.all([api.ui.onmessage(request), api.ui.onmessage(request)])
  expect(calls.map(call => call.type ?? call)).toEqual(["error", "zoom", "undo", "imported"])
})
