import { normalizeDesign, parseDesignJson } from "./contract.js"
import { isLiveFragment } from "../live/fragment.js"
import { readSharedPalette } from "../lib/snapshots.js"

export const DESIGN_QUERY = "design"
export const ENCODED_DESIGN_LIMIT = 4096

export function designShareUrl(input, location) {
  const url = new URL(location)
  if (isLiveFragment(url.hash)) url.hash = ""
  const encoded = encodeURIComponent(JSON.stringify(normalizeDesign(input)))
  if (encoded.length > ENCODED_DESIGN_LIMIT) throw new Error("This design is too large to share.")
  url.searchParams.delete("palette")
  url.searchParams.delete(DESIGN_QUERY)
  url.search += (url.search ? "&" : "?") + DESIGN_QUERY + "=" + encoded
  return url.href
}

export function readSharedDesign(location) {
  const url = new URL(location)
  // Read the encoded value directly to enforce the limit before decoding.
  const fields = url.search.slice(1).split("&").filter((part) => {
    const key = part.split("=", 1)[0]
    return key === DESIGN_QUERY || (key.includes("%") && new URLSearchParams(key).has(DESIGN_QUERY))
  })
  if (fields.length === 1) {
    try {
      const field = fields[0]
      const separator = field.indexOf("=")
      const encoded = separator === -1 ? "" : field.slice(separator + 1)
      if (!encoded || encoded.length > ENCODED_DESIGN_LIMIT) throw new Error("Invalid size.")
      const design = parseDesignJson(decodeURIComponent(encoded))
      return { design, palette: design.palette, invalid: false }
    } catch {
      // A valid legacy palette can still be recovered from this URL.
    }
  }
  const legacy = readSharedPalette(location)
  const invalid = fields.length > 0 || legacy.invalid
  return {
    ...legacy, design: null,
    invalid: invalid ? (legacy.palette
      ? "This preview link is invalid. The shared palette was restored."
      : "This share link is invalid. Using the default seed and harmony.") : false,
  }
}
