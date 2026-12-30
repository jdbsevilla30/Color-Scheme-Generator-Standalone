import { mockFigma } from "./mock-figma.js"
import assert from "node:assert/strict"
import test from "node:test"
import { importDesign } from "../figma-plugin/adapter.js"
import { fixture } from "./fixtures.js"

test("Figma keeps reusable instances and variable bindings in the original six mobile layouts", async () => {
  for (const template of ["saas", "portfolio", "dashboard", "storefront", "restaurant", "event"]) {
    const { api, page, existing, resources, calls } = mockFigma()
    const result = await importDesign(api, JSON.stringify(fixture({ template, viewport: "mobile" })))
    assert.match(result.name, /375 px/)
    assert.equal(result.substitutions.length, 2)
    assert.equal(page.children[0], existing)
    assert.equal(page.selection[0].width, 375)
    assert.equal(page.selection[0].layoutMode, "VERTICAL")
    const variables = resources.filter(({ type }) => type === "VARIABLE")
    assert.equal(variables.filter(v => v.kind === "COLOR").length, 31)
    assert.equal(variables.filter(v => v.kind === "FLOAT").length, 9)
    assert.ok(variables.every(v => v.bound.first !== undefined && v.bound.second !== undefined))
    assert.ok(resources.some(({ type, fills }) => type === "TEXT" && fills[0].alias))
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
    { fail: "font", error: /font/ },
    { fail: "text", error: /text style/ },
  ]) {
    const { api, page, existing, resources, calls } = mockFigma(scenario)
    await assert.rejects(importDesign(api, scenario.json ?? JSON.stringify(fixture())), scenario.error)
    assert.deepEqual(page.children, [existing])
    assert.deepEqual(page.selection, [existing])
    assert.deepEqual(calls, [])
    assert.ok(resources.every((item) => item === page || item === existing || item.removed))
  }
})
