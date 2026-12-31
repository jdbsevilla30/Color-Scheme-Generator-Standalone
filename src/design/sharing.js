import { isLiveFragment } from "../live/fragment.js"
import { deflateSync, inflateSync, strFromU8, strToU8 } from "fflate"
import { DESIGN_JSON_LIMIT, parseDesignJson, sharedDesign } from "./contract.js"
import { readSharedPalette } from "../lib/snapshots.js"

export const DESIGN_QUERY = "design"
export const ENCODED_DESIGN_LIMIT = 4096

export function designShareUrl(input, location) {
  const url = new URL(location)
  if (/^#(?:project|library)(?:=|$)/.test(url.hash)) url.hash = ""
  if (isLiveFragment(url.hash)) url.hash = ""
  const json = JSON.stringify(sharedDesign(input))
  // HTTP URLs escape apostrophes, so count those bytes before enforcing the limit.
  let encoded = encodeURIComponent(json).replaceAll("'", "%27")
  // JSON separators are safe in a query value. Keep even 100 colors and
  // eight custom stops within the link budget without changing older URLs.
  if (encoded.length > ENCODED_DESIGN_LIMIT) encoded = encoded.replaceAll("%2C", ",").replaceAll("%3A", ":")
  if (encoded.length > ENCODED_DESIGN_LIMIT) {
    const packed = deflateSync(strToU8(json))
    encoded = "~" + btoa(String.fromCharCode(...packed)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")
  }
  if (encoded.length > ENCODED_DESIGN_LIMIT) throw new Error("This preview link is too long. Shorten the website text or download the website ZIP.")
  url.searchParams.delete("palette")
  url.searchParams.delete(DESIGN_QUERY)
  url.search += (url.search ? "&" : "?") + DESIGN_QUERY + "=" + encoded
  return url.href
}

function decodeDesign(encoded) {
  // URLSearchParams can rewrite spaces as "+" and the compression flag as "%7E".
  const value = decodeURIComponent(encoded.replaceAll("+", " "))
  if (!value.startsWith("~")) return value
  if (!/^~[A-Za-z0-9_-]+$/.test(value)) throw new Error("Invalid preview link.")
  const binary = atob(value.slice(1).replaceAll("-", "+").replaceAll("_", "/"))
  // The fixed output buffer bounds decompression before JSON parsing.
  const bytes = inflateSync(Uint8Array.from(binary, c => c.charCodeAt(0)), { out: new Uint8Array(DESIGN_JSON_LIMIT + 1) })
  if (bytes.length > DESIGN_JSON_LIMIT) throw new Error("Invalid size.")
  return strFromU8(bytes)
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
      const design = parseDesignJson(decodeDesign(encoded))
      if (design.media?.imageUpload || design.media?.logoUpload) throw new Error("Unexpected upload.")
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
