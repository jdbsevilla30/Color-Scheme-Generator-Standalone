export const CONTENT_FIELDS = {
  siteName: { label: "Website name", limit: 60 },
  heading: { label: "Main heading", limit: 120 },
  description: { label: "Description", limit: 280 },
  buttonLabel: { label: "Button label", limit: 48 },
  section1: { label: "First section heading", limit: 80 },
  section2: { label: "Second section heading", limit: 80 },
  section3: { label: "Third section heading", limit: 80 },
  footer: { label: "Footer text", limit: 120 },
}

export const LOGOS = { none: "Text only", monogram: "Initials", bloom: "Bloom", peak: "Peaks", orbit: "Orbit", tiles: "Tiles" }
export const IMAGES = {
  none: "No image", coffee: "Coffee break", house: "Modern house", lake: "Mountain lake",
  bag: "Studio collection", phone: "Mobile dashboard", space: "Space flight", study: "Reading room",
}
export const IMAGE_FITS = { cover: "Fill frame (crop)", contain: "Show full image" }
export const SPACING = { compact: "Compact", standard: "Standard", relaxed: "Relaxed" }
const DENSITY = { compact: 0.75, standard: 1, relaxed: 1.35 }
export const BUTTON_STYLES = { solid: "Solid", outline: "Outline", pill: "Pill", raised: "Raised" }
export const DEFAULT_APPEARANCE = { radius: 10, spacing: "standard", buttonStyle: "solid" }
export const MAX_RADIUS = 32
export const ALT_LIMIT = 120
// Limit the encoded sizes, including the data URL prefix, for the 30 local saves.
export const UPLOAD_LIMITS = { logo: 16000, image: 100000 }

function group(value) {
  if (value === undefined) return {}
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid website customization.")
  return value
}

function plainText(value, limit) {
  if (typeof value !== "string" || value.length > limit) throw new Error("Invalid website text.")
  // Keep pasted control characters and a truncated surrogate out of HTML and URLs.
  return value.replace(/[\s\p{Cc}]+/gu, " ").trim().replace(/[\ud800-\udfff]/gu, "�")
}

export function normalizeContent(content) {
  const fields = group(content)
  const result = {}
  for (const [key, { limit }] of Object.entries(CONTENT_FIELDS)) {
    if (fields[key] === undefined) continue
    const value = plainText(fields[key], limit)
    if (value) result[key] = value
  }
  return result
}

function pick(value, choices) {
  if (typeof value !== "string" || !Object.hasOwn(choices, value)) throw new Error("Invalid website option.")
  return value
}

function copyFlags(source, result, keys) {
  for (const key of keys) {
    if (source?.[key] === undefined) continue
    if (typeof source[key] !== "boolean") throw new Error("Invalid website option.")
    result[key] = source[key]
  }
}

function normalizeAppearance(appearance) {
  const { radius, spacing, buttonStyle } = group(appearance)
  /** @type {{radius?: number, spacing?: string, buttonStyle?: string, roundedCorners?: boolean, cardBorders?: boolean, shadows?: boolean, showThemeSwitch?: boolean}} */
  const result = {}
  if (radius !== undefined) {
    if (!Number.isInteger(radius) || radius < 0 || radius > MAX_RADIUS) throw new Error("Invalid border radius.")
    result.radius = radius
  }
  if (spacing !== undefined) result.spacing = pick(spacing, SPACING)
  if (buttonStyle !== undefined) result.buttonStyle = pick(buttonStyle, BUTTON_STYLES)
  copyFlags(appearance, result, ["roundedCorners", "cardBorders", "shadows", "showThemeSwitch"])
  return result
}

// Resolve older designs from the existing controls without migrating their
// saved data. A raised button used to cast a shadow only on the button.
export function resolveAppearance(appearance) {
  const settings = { ...DEFAULT_APPEARANCE, ...normalizeAppearance(appearance) }
  return {
    ...settings,
    roundedCorners: settings.roundedCorners ?? (settings.radius > 0),
    cardBorders: settings.cardBorders ?? true,
    shadows: settings.shadows ?? (settings.buttonStyle === "raised"),
    showThemeSwitch: settings.showThemeSwitch ?? true,
  }
}

// Only canvas-encoded raster data is accepted. Never use an arbitrary URL or
// user-supplied markup in a preview, downloaded document or restored session.
function raster(value, limit) {
  if (typeof value !== "string" || value.length > limit ||
      !/^data:image\/(?:webp;base64,UklGR|png;base64,iVBORw0KGgo)[A-Za-z0-9+/]+={0,2}$/u.test(value)) {
    throw new Error("Invalid website image.")
  }
  return value
}

export function normalizeMedia(media) {
  const { logo, image, logoUpload, imageUpload, imageAlt, imageFit, overlayOpacity, logoTintOpacity } = group(media)
  const result = {}
  copyFlags(media, result, ["overlayEnabled"])
  if (logo !== undefined) result.logo = pick(logo, LOGOS)
  if (image !== undefined) result.image = pick(image, IMAGES)
  for (const [key, value] of Object.entries({ overlayOpacity, logoTintOpacity })) {
    if (value === undefined) continue
    if (!Number.isInteger(value) || value < 0 || value > 100) throw new Error("Invalid image opacity.")
    if (key !== "logoTintOpacity" || logoUpload) result[key] = value
  }
  if (logoUpload !== undefined) result.logoUpload = raster(logoUpload, UPLOAD_LIMITS.logo)
  if (imageUpload !== undefined) {
    result.imageUpload = raster(imageUpload, UPLOAD_LIMITS.image)
    if (imageAlt !== undefined) result.imageAlt = plainText(imageAlt, ALT_LIMIT)
    if (imageFit !== undefined) result.imageFit = pick(imageFit, IMAGE_FITS)
  }
  return result
}

export function normalizeCustomizations(input) {
  const content = normalizeContent(input.content)
  const appearance = normalizeAppearance(input.appearance)
  const media = normalizeMedia(input.media)
  return {
    ...(Object.keys(content).length && { content }),
    ...(Object.keys(appearance).length && { appearance }),
    ...(Object.keys(media).length && { media }),
  }
}

// Fill in the active template's sample copy every time. Only explicit edits
// travel between templates, including fields that the current page lacks.
export function resolvePageSettings(model, { content = undefined, appearance = undefined, media = undefined }) {
  const edits = normalizeContent(content)
  const fields = { ...model.defaults, ...edits }
  if (edits.siteName) {
    for (const [key, sample] of Object.entries(model.defaults)) {
      if (!edits[key]) fields[key] = sample.replaceAll(model.title, () => edits.siteName)
    }
  }
  const words = fields.siteName.match(/[\p{L}\p{N}]+/gu) ?? [fields.siteName]
  fields.initials = words.slice(0, 2).map(word => [...word][0]).join("").toUpperCase()
  const { radius, spacing, buttonStyle, roundedCorners, cardBorders, shadows, showThemeSwitch } = resolveAppearance(appearance)
  return {
    fields, buttonStyle, showThemeSwitch,
    shadowScope: !shadows ? "none" : appearance?.shadows ? "all" : "buttons",
    imageAlt: plainText(media?.imageAlt ?? "", ALT_LIMIT),
    imageFit: media?.imageFit ?? "cover",
    variables: {
      radius: roundedCorners ? radius + "px" : "0px",
      "pill-radius": appearance?.roundedCorners === false ? "0px" : "999px",
      density: DENSITY[spacing],
      "card-border-width": cardBorders ? "1px" : "0px",
    },
  }
}
