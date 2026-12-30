// Hex inputs throughout the editor are normalized, opaque sRGB colors.
export function rgbChannels(hex) {
  return [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255)
}

export function linearRgb(hex) {
  return rgbChannels(hex).map((value) =>
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
  )
}

export function linearToHex(rgb) {
  return "#" + rgb.map((channel) => {
    const value = Math.min(1, Math.max(0, channel))
    const encoded = value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055
    return Math.round(encoded * 255).toString(16).padStart(2, "0")
  }).join("").toUpperCase()
}

export function luminance(hex) {
  const [red, green, blue] = linearRgb(hex)
  return red * 0.2126 + green * 0.7152 + blue * 0.0722
}

// Björn Ottosson's Oklab transforms, https://bottosson.github.io/posts/oklab/
/** @returns {[number, number, number]} */
export function toOklab(hex) {
  const [r, g, b] = linearRgb(hex)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

/** @param {number[]} lab */
export function fromOklab([lightness, a, b]) {
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3
  return linearToHex([
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ])
}

// Interpolate toward a neutral in perceptual space, keeping the original hue.
export function tint([lightness, a, b], target, amount) {
  return fromOklab([lightness + (target - lightness) * amount, a * (1 - amount), b * (1 - amount)])
}
