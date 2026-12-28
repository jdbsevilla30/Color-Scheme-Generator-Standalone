import assert from "node:assert/strict"
import test from "node:test"
import { designShareUrl } from "../src/design/sharing.js"
import { shareUrl } from "../src/lib/snapshots.js"
import { changesBetween, liveUrl, mergeDesign, permits, projection, readLiveFragment, retryDelay, secret } from "../src/live/protocol.js"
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
