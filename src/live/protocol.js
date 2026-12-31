import { sharedDesign } from "../design/contract.js"
import { isLiveFragment } from "./fragment.js"

export const VERSION = 1
export const MAX_BYTES = 16 * 1024
export const HOUR = 3600000
export const MAX_LIFETIME = 24 * HOUR
export const PING = '{"v":1,"type":"ping"}'
export const PONG = '{"v":1,"type":"pong"}'
export const TOKEN = /^[a-f0-9]{48}$/
export const ROOM = /^[a-f0-9]{32}$/
const OPTIONAL_GROUPS = ["themes", "content", "media", "appearance", "elementColors", "gradient", "initialMode"]
export const GROUPS = ["palette", "template", "viewport", "typography", ...OPTIONAL_GROUPS]
export const FLAGS = {
  html: "Allow HTML and CSS exports",
  figma: "Allow Figma-compatible Design JSON",
  other: "Allow other design exports",
  copy: "Allow app-provided copy",
  contextMenu: "Deter context menu use",
  shortcuts: "Deter developer tools shortcuts",
}

export const ARTIFACTS = {
  "index.html": ["HTML", "html"],
  "styles.css": ["CSS", "html"],
  "tailwind-theme.css": ["Tailwind theme CSS", "html"],
  "shadcn-theme.css": ["shadcn/ui theme CSS", "html"],
  "design.json": ["Design JSON", "figma"],
  "palette.json": ["Palette JSON", "other"],
  "website.zip": ["Website ZIP", "html", "figma"],
}
export const TERMINAL = { expired: "Expired", revoked: "Revoked", ended: "Session ended", unavailable: "Link unavailable", removed: "Removed from session" }
export const CLOSE = { expired: 4401, revoked: 4402, ended: 4403, unavailable: 4404, auth_required: 4405, replaced: 4406, removed: 4407 }

export function secret(bytes = 24) {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (byte) => byte.toString(16).padStart(2, "0")).join("")
}

export function permits(policy, format, copy = false) {
  return Object.hasOwn(ARTIFACTS, format) && (!copy || (policy.copy === true && format !== "website.zip")) &&
    ARTIFACTS[format].slice(1).every((flag) => policy[flag] === true)
}

export function projection(design) {
  const { version, palette, ...visual } = sharedDesign(design)
  const { colors, roles } = palette
  const mapping = "assignment" in palette ? { assignment: palette.assignment, shades: palette.shades } : {}
  return { version, palette: { colors, roles, ...mapping }, ...visual }
}

export function changesBetween(previous, next) {
  return Object.fromEntries(GROUPS.filter((key) => JSON.stringify(previous[key]) !== JSON.stringify(next[key])).map((key) => [key, next[key] ?? null]))
}

// A null group removes a previous override. Viewer snapshots deliberately
// omit editor metadata and cannot pass through full palette validation.
export function applyChanges(state, changes) {
  const next = { ...state, ...changes }
  for (const key of OPTIONAL_GROUPS) {
    if (changes[key] === null) delete next[key]
  }
  return next
}

export function mergeDesign(state, changes) {
  if (!changes || typeof changes !== "object" || Array.isArray(changes) ||
      !Object.keys(changes).length || !Object.keys(changes).every((key) => GROUPS.includes(key))) throw new Error("Invalid changes")
  return sharedDesign(applyChanges(state, changes))
}

export function liveUrl(location, { id, viewer }) {
  const url = new URL(location)
  url.searchParams.delete("design")
  url.searchParams.delete("palette")
  url.hash = "live=" + id + "." + viewer
  return url.href
}

export function readLiveFragment(hash) {
  if (!isLiveFragment(hash)) return undefined
  const [id, viewer, ...extra] = hash.slice(6).split(".")
  return ROOM.test(id) && TOKEN.test(viewer) && !extra.length ? { id, viewer } : null
}

export function retryDelay(attempt, random = Math.random()) {
  return Math.min(15000, 500 * 2 ** attempt * (0.8 + random * 0.4))
}
