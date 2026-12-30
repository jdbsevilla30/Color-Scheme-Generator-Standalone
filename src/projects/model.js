import { normalizeDesign } from "../design/contract.js"
import { sessionData } from "../lib/sessions.js"
import { refreshAssignment } from "../lib/assignment.js"

export const STARTER_PALETTE = refreshAssignment({
  seed: "#24674E", harmony: "analogic", assignment: "auto",
  colors: ["#17362C", "#24674E", "#BFC99F", "#EAEFE1", "#FAF8F0"],
  locks: [false, false, false, false, false],
})

export const LIMITS = { projects: 80, folders: 40, versions: 40, comments: 120, name: 64, author: 36, text: 800 }
export const ROLES = { owner: "Owner", editor: "Editor", commenter: "Commenter", viewer: "Viewer" }
export const TOPICS = { design: "Overall design", palette: "Palette", preview: "Website", type: "Typography", media: "Artwork", style: "Style" }
export const ID = /^[a-f0-9]{32}$/
export const KEY = /^[a-f0-9]{64}$/
export const canEdit = role => role === "owner" || role === "editor"
export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

export function randomId(length = 16) {
  return Array.from(crypto.getRandomValues(new Uint8Array(length)), n => n.toString(16).padStart(2, "0")).join("")
}

// Keep the workspace in the existing session format. A cloud document only
// includes committed design settings. Form drafts, local files and analysis
// tools belong to each person, even if an untrusted client submits them.
export function projectSnapshot(input, cloud = false) {
  const { design, generator, preview, tools } = input
  const { initialMode, gradient, ...rest } = design
  const media = rest.media
  if (cloud && media) {
    rest.media = {
      logo: media.logo, image: media.image,
      overlayEnabled: media.overlayEnabled, overlayOpacity: media.overlayOpacity,
    }
  }
  const normalized = normalizeDesign(rest)
  const current = sessionData(normalized, generator, preview, tools ?? { gradient })
  if ((tools?.gradient ?? gradient) && !current.tools.gradient) throw new Error("Invalid gradient.")
  if (!cloud) return current
  const siteMode = current.preview.siteMode ?? (current.preview.colorMode !== "palette" ? current.preview.colorMode : initialMode)
  return sessionData(normalized, {}, { siteMode }, { gradient: current.tools.gradient })
}

export function previewDesign(snapshot) {
  const { design, tools, preview } = snapshot
  const initialMode = preview.siteMode ?? (preview.colorMode === "palette" ? undefined : preview.colorMode)
  return {
    ...design,
    ...(initialMode && { initialMode }),
    ...(tools.gradient?.target && { gradient: tools.gradient }),
  }
}

function object(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

// Merge only canonical snapshots. Distinct fields can converge offline.
// A resize changes the meaning of indices, so overlapping resizes need review.
export function mergeSnapshots(base, mine, latest, cloud) {
  let conflict = false
  function merge(before, local, remote) {
    if (same(local, before)) return remote
    if (same(remote, before) || same(local, remote)) return local
    if (Array.isArray(local) && Array.isArray(remote) && Array.isArray(before) &&
        local.length === remote.length && before.length === local.length) {
      return local.map((value, i) => merge(before[i], value, remote[i]))
    }
    if ([before, local, remote].every(value => value === undefined || object(value))) {
      const entries = []
      for (const key of new Set([...Object.keys(before ?? {}), ...Object.keys(local ?? {}), ...Object.keys(remote ?? {})])) {
        const value = merge(before?.[key], local?.[key], remote?.[key])
        if (value !== undefined) entries.push([key, value])
      }
      return entries.length ? Object.fromEntries(entries) : undefined
    }
    conflict = true
    return local
  }
  const palettes = [base, mine, latest].map(item => item.design.palette)
  const [original, local, remote] = palettes
  const bothChanged = !same(original, local) && !same(original, remote) && !same(local, remote)
  if (bothChanged && palettes.some(p => p.colors.length !== original.colors.length)) return null
  // If a swatch moved or disappeared, an index can remain valid but now
  // point at a different color. Let the designer resolve new references.
  if (local.colors.length !== remote.colors.length) {
    const other = local.colors.length === original.colors.length ? mine : latest
    const references = snapshot => [
      Object.entries(snapshot.design.elementColors ?? {}).filter(([, source]) => Number.isInteger(source)),
      snapshot.tools.gradient?.stops.map(stop => stop.source).filter(Number.isInteger) ?? [],
    ]
    if (!same(references(base), references(other))) return null
  }
  // The smart roles are derived from swatches. Recompute them once after a merge.
  const auto = bothChanged && palettes.every(p => p.assignment === "auto")
  const editable = snapshot => auto ? {
    ...snapshot, design: { ...snapshot.design, palette: { ...snapshot.design.palette, roles: original.roles, shades: original.shades } },
  } : snapshot
  const merged = merge(editable(base), editable(mine), editable(latest))
  if (conflict) return null
  try {
    if (auto) merged.design.palette = refreshAssignment(merged.design.palette)
    return projectSnapshot(merged, cloud)
  } catch {
    // Individually valid edits can be incompatible, e.g. a deleted gradient source.
    return null
  }
}
