import { isLiveFragment } from "../live/fragment.js"
import { HARMONIES, MAX_PALETTE_SIZE, PALETTE_SIZE, normalizeHex } from "./palette.js"
import { ROLE_LABELS } from "./preview.js"
import { SHADE_STEPS } from "./shades.js"

const ROLE_KEYS = Object.keys(ROLE_LABELS)
const STORAGE_KEY = "chroma-history-v1"
const HISTORY_LIMIT = 12

export function validateSnapshot(data) {
  if (!data || typeof data.harmony !== "string" || !Object.hasOwn(HARMONIES, data.harmony)) return null
  if (data.source !== undefined && data.source !== "image") return null
  const seed = normalizeHex(data.seed)
  if (!seed || !Array.isArray(data.colors) || !data.colors.length || data.colors.length > MAX_PALETTE_SIZE) return null
  const colors = Array.from(data.colors, normalizeHex)
  if (colors.some((color) => !color)) return null
  if (!Array.isArray(data.locks) || data.locks.length !== colors.length || [...data.locks].some((lock) => typeof lock !== "boolean")) return null
  if (!data.roles || !ROLE_KEYS.every((role) => Number.isInteger(data.roles[role]) && data.roles[role] >= 0 && data.roles[role] < colors.length)) return null

  const roles = Object.fromEntries(ROLE_KEYS.map((role) => [role, data.roles[role]]))
  const snapshot = { seed, harmony: data.harmony, colors, locks: [...data.locks], roles, ...(data.source && { source: data.source }) }
  // Missing assignment means a pre-3.2 palette. Never upgrade its colors on read.
  if (data.assignment === undefined && data.shades === undefined) return snapshot
  if (!["auto", "manual"].includes(data.assignment)) return null
  const { shades = {} } = data
  if (!shades || typeof shades !== "object" || Array.isArray(shades)) return null
  const steps = {}
  for (const role of ROLE_KEYS) {
    if (!Object.hasOwn(shades, role)) continue
    if (!SHADE_STEPS.includes(shades[role])) return null
    if (shades[role] !== 500) steps[role] = shades[role]
  }
  return { ...snapshot, assignment: data.assignment, shades: steps }
}

function serialize({ seed, harmony, colors, locks, roles, source, assignment, shades }) {
  const extended = assignment || colors.length !== PALETTE_SIZE
  return [
    assignment ? "3" : extended ? "2" : "1",
    colors.map((color) => color.slice(1)).join("-"),
    seed.slice(1),
    harmony,
    locks.map(Number).join(""),
    ROLE_KEYS.map((role) => roles[role]).join(extended ? "-" : ""),
    ...(assignment ? [assignment, ROLE_KEYS.map(role => shades?.[role] ?? 500).join("-")] : []),
    ...(source ? [source] : []),
  ].join(".")
}

export function shareUrl(snapshot, location) {
  const url = new URL(location)
  if (/^#(?:project|library)(?:=|$)/.test(url.hash)) url.hash = ""
  if (isLiveFragment(url.hash)) url.hash = ""
  url.searchParams.delete("design")
  url.searchParams.set("palette", serialize(snapshot))
  return url.href
}

export function readSharedPalette(location) {
  const values = new URL(location).searchParams.getAll("palette")
  if (values.length === 0) return { palette: null, invalid: false }

  const [version, colorList, seed, harmony, locks, roles, ...rest] = values[0].split(".")
  const assignment = version === "3" ? rest.shift() : undefined
  const steps = version === "3" ? rest.shift() : undefined
  const [source, ...extra] = rest
  const legacy = version === "1"
  const rolePattern = legacy ? /^[0-4]{4}$/ : /^\d{1,2}(?:-\d{1,2}){3}$/
  if (values.length !== 1 || !["1", "2", "3"].includes(version) || extra.length || !/^[0-9a-f]{6}$/i.test(seed ?? "") ||
      (version === "3" && !/^\d{2,3}(?:-\d{2,3}){3}$/.test(steps ?? "")) ||
      !/^[0-9a-f]{6}(?:-[0-9a-f]{6})*$/i.test(colorList ?? "") || !/^[01]+$/.test(locks ?? "") || !rolePattern.test(roles ?? "")) {
    return { palette: null, invalid: true }
  }

  const colors = colorList.split("-")
  if (legacy && colors.length !== PALETTE_SIZE) return { palette: null, invalid: true }
  const roleIndices = legacy ? [...roles] : roles.split("-")
  const shadeSteps = steps?.split("-")
  const palette = validateSnapshot({
    seed, harmony, source, colors, locks: [...locks].map((value) => value === "1"),
    roles: Object.fromEntries(ROLE_KEYS.map((role, index) => [role, Number(roleIndices[index])])),
    assignment, shades: shadeSteps && Object.fromEntries(ROLE_KEYS.map((role, i) => [role, Number(shadeSteps[i])])),
  })
  return { palette, invalid: !palette }
}

export function loadHistory() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY))
    return Array.isArray(data) ? data.map(validateSnapshot).filter(Boolean).slice(0, HISTORY_LIMIT) : []
  } catch {
    return []
  }
}

export function saveHistory(history) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(history))
  } catch {
    // Recent palettes stay available for the current session.
  }
}

export function addToHistory(history, snapshot, previous) {
  const key = serialize(snapshot)
  const previousKey = previous && serialize(previous)
  const remaining = history.filter((entry) => {
    const entryKey = serialize(entry)
    return entryKey !== key && entryKey !== previousKey
  })
  return [snapshot, ...remaining].slice(0, HISTORY_LIMIT)
}
