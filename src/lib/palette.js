import { DEFAULT_ROLES } from "./preview.js"

export const DEFAULT_SEED = "#7652CD"
export const DEFAULT_HARMONY = "monochrome"
export const PALETTE_SIZE = 5
export const MAX_PALETTE_SIZE = 100

export const HARMONIES = {
  monochrome: "Monochrome",
  "monochrome-dark": "Monochrome dark",
  "monochrome-light": "Monochrome light",
  analogic: "Analogous",
  complement: "Complementary",
  "analogic-complement": "Analogous complementary",
  triad: "Triadic",
}

export function normalizeHex(value) {
  if (typeof value !== "string") return null
  const hex = value.trim().replace(/^#/, "").toUpperCase()
  if (/^[0-9A-F]{6}$/.test(hex)) return "#" + hex
  if (/^[0-9A-F]{3}$/.test(hex)) return "#" + [...hex].map((digit) => digit.repeat(2)).join("")
  return null
}

// Reserve all locks before taking the first candidate, including locks
// further down the strip. The API can also repeat a color within one reply.
export function availableColors(palette, colors) {
  const choices = new Set(colors)
  palette?.colors.forEach((color, index) => {
    if (palette.locks[index]) choices.delete(color)
  })
  return [...choices]
}

export function resizePalette(palette, count, colors) {
  const choices = availableColors(palette, colors)
  const positions = new Map()
  const resized = []
  const locks = []
  let unlocked = count - (palette?.locks.filter(Boolean).length ?? 0)
  if (unlocked < 0) throw new Error("Unlock colors or increase the palette size to keep all locked colors.")
  if (choices.length < unlocked) {
    throw new Error(`${choices.length} of ${unlocked} distinct colors available after locks. Try fewer colors or another harmony.`)
  }
  let next = 0

  palette?.colors.forEach((color, index) => {
    const locked = palette.locks[index]
    if (!locked && unlocked === 0) return
    positions.set(index, resized.length)
    resized.push(locked ? color : choices[next++])
    locks.push(locked)
    if (!locked) unlocked--
  })

  while (resized.length < count) {
    resized.push(choices[next++])
    locks.push(false)
  }

  const roles = Object.fromEntries(Object.entries(DEFAULT_ROLES).map(([role, fallback]) => [
    role, positions.get(palette?.roles[role]) ?? Math.min(fallback, count - 1),
  ]))
  return { colors: resized, locks, roles }
}

export function formatPalette(colors, format) {
  if (format === "css") {
    return ":root {\n" + colors.map((color, index) => `  --color-${index + 1}: ${color};`).join("\n") + "\n}"
  }
  return colors.join(", ")
}

export async function fetchPalette(seed, harmony, signal, count = PALETTE_SIZE) {
  const url = new URL("https://www.thecolorapi.com/scheme")
  url.search = new URLSearchParams({ hex: seed.slice(1), mode: harmony, count: String(count) }).toString()
  let response
  try {
    response = await fetch(url, { signal })
  } catch {
    throw new Error("The Color API is unreachable. Check your connection and try again.")
  }
  if (!response.ok) {
    throw new Error(`The Color API returned an error (${response.status}). Try again.`)
  }

  let data
  try {
    data = await response.json()
  } catch {
    throw new Error("The Color API returned unreadable data. Try again.")
  }

  const colors = Array.isArray(data?.colors) ? data.colors.map((color) => normalizeHex(color?.hex?.value)) : []
  if (colors.length < count || colors.some((color) => !color) || data.mode !== harmony) {
    throw new Error("The Color API returned an invalid palette. Try again.")
  }
  return colors
}
