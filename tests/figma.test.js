import assert from "node:assert/strict"
import test from "node:test"
import { importDesign } from "../figma-plugin/adapter.js"
import { TEMPLATES } from "../src/design/contract.js"
import { fixture } from "./fixtures.js"

function mockFigma({ failText = false, failFont = false } = {}) {
  let serial = 0
  const resources = []
  const calls = []
  const loaded = []
  const page = create("PAGE", "Existing page")

  function create(type, name, parent = null, tracked = true) {
    const item = {
      type, name, id: String(++serial), children: [], height: 100, parent,
      appendChild(child) {
        if (child.parent) child.parent.children = child.parent.children.filter((entry) => entry !== child)
        this.children.push(child)
        child.parent = this
      },
      resize(width, height) { Object.assign(this, { width, height }) },
      remove() { this.removed = true; this.parent?.children.splice(this.parent.children.indexOf(this), 1) },
      setValueForMode(mode, color) { this.color = color },
      async setTextStyleIdAsync(id) {
        assert.ok(loaded.some((font) => font.family === this.fontName.family && font.style === this.fontName.style))
        if (failText) throw new Error("Failed to set text style")
        this.textStyleId = id
      },
      createInstance() {
        function clone(source, root) {
          const copy = create(root ? "INSTANCE" : source.type, source.name, null, root)
          for (const key of ["characters", "fills", "fontName", "textStyleId", "master"]) copy[key] = source[key]
          source.children.forEach((child) => copy.appendChild(clone(child, false)))
          return copy
        }
        const instance = clone(this, true)
        instance.master = this
        return instance
      },
    }
    if (tracked) resources.push(item)
    parent?.appendChild(item)
    return item
  }

  const existing = create("FRAME", "Existing design", page)
  page.selection = [existing]
  const api = {
    currentPage: page,
    viewport: { center: { x: 0, y: 0 }, scrollAndZoomIntoView: () => calls.push("zoom") },
    createFrame: () => create("FRAME", "", page),
    createText: () => create("TEXT", "", page),
    createComponent: () => create("COMPONENT", "", page),
    createTextStyle: () => create("TEXT_STYLE", ""),
    listAvailableFontsAsync: async () => [{ fontName: { family: "Inter", style: "Regular" } }],
    async loadFontAsync(font) {
      if (failFont) throw new Error("Font unavailable")
      loaded.push(font)
    },
    variables: {
      createVariableCollection: (name) => Object.assign(create("COLLECTION", name), { defaultModeId: "default" }),
      createVariable: (name) => create("VARIABLE", name),
      setBoundVariableForPaint: (paint, key, variable) => ({ ...paint, [key + "Alias"]: variable.id }),
    },
    commitUndo: () => calls.push("undo"),
  }
  return { api, page, existing, resources, calls }
}

test("Figma adapter builds every template with editable, styled content and reusable instances", async () => {
  for (const template of Object.keys(TEMPLATES)) {
    const { api, page, existing, resources, calls } = mockFigma()
    const result = await importDesign(api, JSON.stringify(fixture({ template, viewport: "mobile" })))
    assert.match(result.name, /375 px/)
    assert.equal(result.substitutions.length, 2)
    assert.equal(page.children[0], existing)
    assert.equal(page.selection[0].width, 375)
    assert.equal(page.selection[0].layoutMode, "VERTICAL")
    assert.equal(resources.filter(({ type }) => type === "VARIABLE").length, 8)
    assert.ok(resources.some(({ type, fills }) => type === "TEXT" && fills[0].colorAlias))
    const instances = resources.filter(({ type }) => type === "INSTANCE")
    assert.ok(instances.length > 1)
    const reused = instances.find((instance) => instances.some((other) => other !== instance && other.master === instance.master))
    assert.ok(reused)
    assert.deepEqual(calls, ["zoom", "undo"])
  }
})

test("validation and font failures create no resources, and later failures roll back the import", async () => {
  for (const scenario of [
    { json: "{}", error: /version/ },
    { failFont: true, error: /font/ },
    { failText: true, error: /text style/ },
  ]) {
    const { api, page, existing, resources, calls } = mockFigma(scenario)
    await assert.rejects(importDesign(api, scenario.json ?? JSON.stringify(fixture())), scenario.error)
    assert.deepEqual(page.children, [existing])
    assert.deepEqual(page.selection, [existing])
    assert.deepEqual(calls, [])
    assert.ok(resources.every((item) => item === page || item === existing || item.removed))
  }
})
