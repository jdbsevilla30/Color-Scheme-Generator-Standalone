import { COLOR_MODES, normalizeDesign } from "../design/contract.js"
import { normalizeGradient } from "./gradients.js"
import { HARMONIES, MAX_PALETTE_SIZE, normalizeHex } from "./palette.js"
import { CONTRAST_ROLES } from "./contrast.js"
import { VISION_MODES } from "./vision.js"

const PREFIX = "chroma-session-v1:"
export const SESSION_LIMIT = 30
export const DEFAULT_PREVIEW = { colorMode: "palette", foreground: "text", background: "background", vision: "none" }
export const DEFAULT_TOOLS = { tab: "shades", shadeIndex: null, gradient: null }

// Each visit owns one key, so two open tabs never replace each other's work.
export function newSessionId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export function sessionData(design, generator = {}, preview = {}, tools = {}) {
  const { palette } = design
  const { seed, harmony, count } = generator
  const { colorMode, siteMode, foreground, background, vision } = preview
  const { tab, shadeIndex, gradient } = tools ?? {}
  const mode = (value) => typeof value === "string" && Object.hasOwn(COLOR_MODES, value)
  const swatch = (value) => Number.isInteger(value) && value >= 0 && value < palette.colors.length
  const role = (value) => swatch(value) || (typeof value === "string" && Object.hasOwn(CONTRAST_ROLES, value))
  return {
    design,
    generator: {
      seed: normalizeHex(seed) ?? palette.seed,
      harmony: typeof harmony === "string" && Object.hasOwn(HARMONIES, harmony) ? harmony : palette.harmony,
      count: Number.isInteger(count) && count >= 1 && count <= MAX_PALETTE_SIZE ? count : palette.colors.length,
    },
    preview: {
      colorMode: mode(colorMode) ? colorMode : DEFAULT_PREVIEW.colorMode,
      siteMode: mode(siteMode) ? siteMode : undefined,
      foreground: role(foreground) ? foreground : DEFAULT_PREVIEW.foreground,
      background: role(background) ? background : DEFAULT_PREVIEW.background,
      vision: typeof vision === "string" && Object.hasOwn(VISION_MODES, vision) ? vision : DEFAULT_PREVIEW.vision,
    },
    tools: {
      tab: ["shades", "gradients", "accessibility"].includes(tab) ? tab : DEFAULT_TOOLS.tab,
      shadeIndex: swatch(shadeIndex) ? shadeIndex : null,
      gradient: normalizeGradient(gradient, palette.colors.length),
    },
  }
}

export function loadSessions() {
  const entries = []
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key?.startsWith(PREFIX)) continue
      try {
        const { savedAt, design, generator, preview, tools } = JSON.parse(localStorage.getItem(key))
        if (!Number.isSafeInteger(savedAt) || !Number.isFinite(new Date(savedAt).getTime())) continue
        const data = sessionData(normalizeDesign(design), generator, preview, tools)
        entries.push({ id: key.slice(PREFIX.length), savedAt, ...data })
      } catch {
        // A damaged entry must not prevent restoring the other visits.
      }
    }
  } catch {
    // The editor also works when the browser blocks local storage.
  }
  return entries.sort((a, b) => b.savedAt - a.savedAt)
}

export function removeSession(id) {
  try {
    localStorage.removeItem(PREFIX + id)
    return true
  } catch {
    return false
  }
}

export function saveSession(id, data) {
  const key = PREFIX + id
  const savedAt = Date.now()
  try {
    const isNew = localStorage.getItem(key) === null
    localStorage.setItem(key, JSON.stringify({ savedAt, ...data }))
    if (isNew) {
      // Only retire old visits once the new one has been written successfully.
      const previous = loadSessions().filter(entry => entry.id !== id)
      for (const entry of previous.slice(SESSION_LIMIT - 1)) removeSession(entry.id)
    }
    return { id, savedAt }
  } catch {
    return null
  }
}
