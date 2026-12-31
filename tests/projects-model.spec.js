import { test, expect } from "@playwright/test"
import { projectAction } from "../src/projects/actions.js"
import { invitation, makeLibrary, parseLink, projectLink } from "../src/projects/links.js"
import { LIMITS, STARTER_PALETTE, mergeSnapshots, projectSnapshot, randomId } from "../src/projects/model.js"
import { defaultGradient } from "../src/lib/gradients.js"
import { refreshAssignment } from "../src/lib/assignment.js"
import { shareUrl } from "../src/lib/snapshots.js"
import { designShareUrl } from "../src/design/sharing.js"

const sample = () => projectSnapshot({ design: { version: 1, palette: STARTER_PALETTE } })
const owner = { owner: true, cloud: true }
function inMemory() {
  const data = new Map()
  const execute = async (cmd, access = owner) => {
    const copy = structuredClone(data)
    const result = await projectAction({
      get: async id => copy.get(id),
      put: async (id, value) => copy.set(id, structuredClone(value)),
      delete: async id => copy.delete(id),
    }, cmd, access)
    data.clear()
    for (const [key, value] of copy) data.set(key, value)
    return result
  }
  return { execute, data }
}

test("project links retain base paths, isolate grants and never leak into normal share links", async () => {
  const { design } = sample()
  const library = makeLibrary()
  const projectId = randomId()
  const grant = randomId()
  const { token } = await invitation(library, projectId, grant)
  expect((await invitation(library, projectId, grant)).token).toBe(token)
  expect((await invitation(library, randomId(), grant)).token).not.toBe(token)
  expect((await invitation(library, projectId, randomId())).token).not.toBe(token)
  for (const credentials of [library, { space: library.space, projectId, grant, token }]) {
    const url = new URL(projectLink("https://studio.example/a/b/?design=private&palette=data#live=old", credentials))
    expect(url.pathname).toBe("/a/b/")
    expect(url.search).toBe("")
    expect(parseLink(url.hash)).toEqual(credentials)
    expect(parseLink(url.hash + ".extra")).toBeNull()
    expect(parseLink(url.hash.slice(0, -1))).toBeNull()
    for (const link of [shareUrl(design.palette, url), designShareUrl(design, url)]) {
      expect(new URL(link).hash).toBe("")
      expect(link).not.toContain(credentials.token)
    }
  }
})

test("project projection removes private assets, drafts and tool choices only for cloud storage", () => {
  const item = sample()
  item.generator.seed = "#FAFAFA"
  item.preview.vision = "grayscale"
  item.tools.gradient = defaultGradient(item.design.palette.colors)
  item.tools.tab = "gradients"
  item.design.media = {
    logo: "bloom", image: "study", imageAlt: "Private description",
    imageFit: "contain", imageUpload: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0FgAAAAASUVORK5CYII=",
  }
  const local = projectSnapshot(item)
  const cloud = projectSnapshot(item, true)
  expect(local.design.media.imageAlt).toBe("Private description")
  expect(local.generator.seed).toBe("#FAFAFA")
  expect(cloud.generator.seed).toBe(STARTER_PALETTE.seed)
  expect(cloud.design.media).toEqual({ logo: "bloom", image: "study" })
  expect(cloud.tools.tab).toBe("shades")
  expect(cloud.preview.vision).toBe("none")
  expect(cloud.tools.gradient).toEqual(local.tools.gradient)
  expect(projectSnapshot(cloud, true)).toEqual(cloud)
})

test("unrelated fields, locks, individual swatches and Smart Auto merge without losing a change", () => {
  const original = sample()
  const left = sample()
  const right = sample()
  left.design.content = { heading: "Pines" }
  left.design.palette.colors[1] = "#AB28BA"
  left.design.palette.locks[1] = true
  right.design.content = { buttonLabel: "Try it" }
  right.design.palette.colors[3] = "#000054"
  right.design.typography.body.weight = 700
  left.design.palette = refreshAssignment(left.design.palette)
  right.design.palette = refreshAssignment(right.design.palette)
  const merged = mergeSnapshots(original, left, right, true)
  expect(merged.design.content).toEqual({ heading: "Pines", buttonLabel: "Try it" })
  expect(merged.design.palette.colors[1]).toBe("#AB28BA")
  expect(merged.design.palette.colors[3]).toBe("#000054")
  expect(merged.design.palette.locks[1]).toBe(true)
  expect(merged.design.palette).toEqual(refreshAssignment(merged.design.palette))
  expect(merged.design.typography.body.weight).toBe(700)
  expect(mergeSnapshots(original, right, left, true)).toEqual(merged)
  expect(original).toEqual(sample())
  right.design.content.heading = "Birch"
  expect(mergeSnapshots(original, left, right, true)).toBeNull()
  left.design.content = undefined
  right.design.palette.colors.pop()
  right.design.palette.locks.pop()
  expect(mergeSnapshots(original, left, right, true)).toBeNull()
})

test("a resize cannot silently redirect another editor’s new swatch references", () => {
  const original = sample()
  const shorter = sample()
  shorter.design.palette.colors.shift()
  shorter.design.palette.locks.shift()
  shorter.design.palette = refreshAssignment(shorter.design.palette)
  const other = sample()
  other.design.elementColors = { header: 1 }
  expect(mergeSnapshots(original, shorter, other, true)).toBeNull()
  other.design.elementColors = { header: "#123456" }
  expect(mergeSnapshots(original, shorter, other, true).design.elementColors).toEqual(other.design.elementColors)
  other.tools.gradient = defaultGradient(other.design.palette.colors.slice(0, 3))
  expect(mergeSnapshots(original, other, shorter, true)).toBeNull()
})

test("bounded history keeps named checkpoints, removes pruned bodies, and rollback preserves later edits", async () => {
  const { execute, data } = inMemory()
  const projectId = randomId()
  const submit = args => execute({ projectId, author: "A", ...args })
  await submit({ action: "create", name: "Evergreen", snapshot: sample() })
  await submit({ action: "checkpoint", base: 1, name: "Version to keep" })
  let project
  for (let base = 2; base < LIMITS.versions + 8; base++) {
    const snapshot = sample()
    snapshot.design.content = { heading: "Draft " + base }
    project = (await submit({ action: "save", base, snapshot })).project
  }
  expect(project.versions).toHaveLength(LIMITS.versions)
  expect(project.versions.at(-1).label).toBe("Version to keep")
  expect([...data.keys()].filter(key => key.startsWith("version:"))).toHaveLength(LIMITS.versions)
  await expect(submit({ action: "version", revision: 1 })).rejects.toThrow("no longer")
  const before = project.revision
  const restored = (await submit({ action: "restore", revision: 2, base: before })).project
  expect(restored.revision).toBe(before + 1)
  expect(restored.snapshot.design.content).toBeUndefined()
  expect((await submit({ action: "version", revision: before })).snapshot).toEqual(project.snapshot)
  await expect(submit({ action: "restore", revision: 2, base: before })).rejects.toMatchObject({ status: 409 })
  await expect(submit({ action: "delete", seq: project.seq })).rejects.toMatchObject({ status: 409 })
  await submit({ action: "delete", seq: restored.seq })
  expect([...data.keys()]).toEqual(["directory"])
})

test("validation rejects invalid names, folders and stale or oversized discussions atomically", async () => {
  const { execute, data } = inMemory()
  const projectId = randomId()
  const submit = args => execute({ projectId, author: "A", ...args })
  for (const name of ["  ", 24, null, "x".repeat(LIMITS.name + 1)]) {
    await expect(submit({ action: "create", name, snapshot: sample() })).rejects.toThrow("project name")
  }
  expect(data.size).toBe(0)
  const id = randomId()
  await submit({ action: "newFolder", id, name: "Example " })
  await expect(submit({ action: "newFolder", id: randomId(), name: " EXAMPLE" })).rejects.toThrow("already exists")
  await submit({ action: "create", name: "Sample", folder: id, snapshot: sample() })
  await expect(submit({ action: "rename", name: "Changed", seq: 0 })).rejects.toMatchObject({ status: 409 })
  await expect(submit({ action: "rename", name: "Changed", seq: 1, folder: randomId() })).rejects.toThrow("no longer")
  const comment = { action: "comment", id: randomId(), text: "Feedback", topic: "palette", base: 1 }
  for (const change of [{ swatch: 400 }, { topic: "unknown" }, { text: "z".repeat(LIMITS.text + 1) }, { base: 0 }]) {
    await expect(submit({ ...comment, ...change })).rejects.toThrow()
  }
  const { project } = await submit({ action: "read" })
  expect(project.name).toBe("Sample")
  expect(project.threads).toEqual([])
  expect(project.seq).toBe(1)
})
