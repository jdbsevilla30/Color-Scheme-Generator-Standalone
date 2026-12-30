import assert from "node:assert/strict"
import test from "node:test"
import { sharedDesign } from "../src/design/contract.js"
import { designShareUrl, readSharedDesign } from "../src/design/sharing.js"
import { renderVisualDesign, renderWebsite } from "../src/design/render.js"
import { defaultGradient } from "../src/lib/gradients.js"
import { shareUrl } from "../src/lib/snapshots.js"
import { applyChanges, changesBetween, liveUrl, mergeDesign, permits, projection, readLiveFragment, retryDelay, secret } from "../src/live/protocol.js"
import { fixture } from "./fixtures.js"

test("live routing isolates credentials and standard codecs retain unrelated fragments", () => {
  const path = "https://example.test/project/?palette=legacy&campaign=a"
  const link = { id: secret(16), viewer: secret() }
  const url = new URL(liveUrl(path, link))
  assert.equal(url.pathname, "/project/")
  assert.equal(url.search, "?campaign=a")
  assert.deepEqual(readLiveFragment(url.hash), link)
  assert.equal(readLiveFragment("#live=invalid"), null)
  assert.equal(readLiveFragment("#other"), undefined)
  assert.equal(new URL(designShareUrl(fixture(), url)).hash, "")
  assert.equal(new URL(shareUrl(fixture().palette, url)).hash, "")
  assert.equal(new URL(designShareUrl(fixture(), path + "#other")).hash, "#other")
})

test("canonical patches validate whole groups and public projection excludes palette metadata", () => {
  const old = fixture()
  const state = fixture({ template: "portfolio", viewport: "mobile" })
  assert.deepEqual(changesBetween(old, state), { template: "portfolio", viewport: "mobile" })
  assert.deepEqual(mergeDesign(old, changesBetween(old, state)), state)
  assert.deepEqual(Object.keys(projection(state).palette), ["colors", "roles"])
  assert.throws(() => mergeDesign(old, { roles: {} }))
  assert.throws(() => mergeDesign(old, { template: "unknown" }))
  assert.throws(() => mergeDesign(old, { palette: { colors: old.palette.colors } }))
  assert.equal(retryDelay(0, 0), 400)
  assert.equal(retryDelay(8, 1), 15000)
})

test("live updates match preview links, remove overrides and keep uploads out of viewer and export data", () => {
  const initial = fixture()
  const upload = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg=="
  const editor = fixture({
    template: "cafe", viewport: "1080p", initialMode: "dark",
    palette: { ...initial.palette, assignment: "manual", shades: { background: 100, text: 900 }, source: "image" },
    content: { heading: "Slow mornings & coffee" },
    themes: { dark: { accent: "#BBCCDD" } }, appearance: { buttonStyle: "pill", radius: 8 },
    elementColors: { heading: 1, button: "#354A6C" },
    gradient: { ...defaultGradient(initial.palette.colors), target: "hero" },
    media: {
      image: "lake", logo: "peak", overlayEnabled: true, overlayOpacity: 45,
      imageUpload: upload, logoUpload: upload, imageAlt: "Private title", imageFit: "contain", logoTintOpacity: 22,
    },
  })
  const shared = sharedDesign(editor)
  assert.deepEqual(shared.media, { image: "lake", logo: "peak", overlayEnabled: true, overlayOpacity: 45 })
  assert.deepEqual(readSharedDesign(designShareUrl(editor, "https://example.test")).design, shared)
  assert.deepEqual(mergeDesign(initial, changesBetween(initial, editor)), shared)
  const viewer = projection(editor)
  assert.deepEqual(Object.keys(viewer.palette), ["colors", "roles", "assignment", "shades"])
  assert.deepEqual(viewer.media, shared.media)
  const site = renderVisualDesign(viewer, "")
  const expected = renderWebsite(shared, "")
  assert.equal(site.css, expected.css)
  assert.equal(site.markup, expected.markup)
  assert.equal(editor.media.imageUpload, upload)
  const reset = changesBetween(shared, initial)
  for (const key of ["initialMode", "themes", "content", "appearance", "elementColors", "gradient", "media"]) {
    assert.equal(reset[key], null)
  }
  assert.deepEqual(mergeDesign(shared, reset), initial)
  assert.deepEqual(applyChanges(viewer, changesBetween(viewer, projection(initial))), projection(initial))
  for (const key of ["palette", "template", "viewport", "typography"]) {
    assert.throws(() => mergeDesign(shared, { [key]: null }))
  }
})

test("artifact permission checks cover compound ZIP, copy and unlisted formats", () => {
  assert.equal(permits({}, "index.html"), false)
  assert.equal(permits({ html: true }, "website.zip"), false)
  assert.equal(permits({ figma: true }, "website.zip"), false)
  assert.equal(permits({ html: true, figma: true }, "website.zip"), true)
  assert.equal(permits({ html: true, figma: true, copy: true }, "website.zip", true), false)
  assert.equal(permits({ figma: true }, "design.json", true), false)
  assert.equal(permits({ figma: true, copy: true }, "design.json", true), true)
  assert.equal(permits({ other: true }, "palette.json"), true)
  assert.equal(permits({ html: true }, "constructor"), false)
})
