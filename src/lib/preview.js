export const ROLE_LABELS = {
  background: "Background",
  text: "Text",
  surface: "Surface",
  accent: "Accent",
}

export const DEFAULT_ROLES = {
  background: 4,
  text: 0,
  surface: 3,
  accent: 1,
}

function rgbChannels(hex) {
  return [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255)
}

function luminance(hex) {
  const [red, green, blue] = rgbChannels(hex).map((value) =>
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
  )
  return red * 0.2126 + green * 0.7152 + blue * 0.0722
}

export function contrastRatio(foreground, background) {
  const first = luminance(foreground)
  const second = luminance(background)
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
}

export function buttonTextColor(accent) {
  return contrastRatio("#000000", accent) >= contrastRatio("#FFFFFF", accent) ? "#000000" : "#FFFFFF"
}

function toHsl(hex) {
  const [red, green, blue] = rgbChannels(hex)
  const min = Math.min(red, green, blue)
  const max = Math.max(red, green, blue)
  const lightness = (max + min) / 2
  const delta = max - min
  if (delta === 0) return [0, 0, lightness * 100]

  let sector
  if (max === red) sector = (green - blue) / delta
  else if (max === green) sector = 2 + (blue - red) / delta
  else sector = 4 + (red - green) / delta
  const saturation = delta / (1 - Math.abs(2 * lightness - 1))
  return [sector * 60, saturation * 100, lightness * 100]
}

const HARMONY_OFFSETS = {
  monochrome: [[0, -34], [0, -17], [0, 0], [0, 17], [0, 34]],
  "monochrome-dark": [[0, -47], [0, -33], [0, -20], [0, -9], [0, 0]],
  "monochrome-light": [[0, 0], [0, 9], [0, 20], [0, 33], [0, 47]],
  analogic: [[-40, 0], [-20, 0], [0, 0], [20, 0], [40, 0]],
  complement: [[0, -15], [0, 0], [0, 20], [180, 0], [180, 20]],
  "analogic-complement": [[-34, 0], [0, 0], [34, 0], [160, 0], [180, 0]],
  triad: [[0, -15], [0, 0], [120, 0], [240, 0], [240, 20]],
}

export function harmonyStrip(seed, mode) {
  const [hue, saturation, lightness] = toHsl(seed)
  return HARMONY_OFFSETS[mode].map(([turn, shade]) =>
    `hsl(${hue + turn} ${saturation}% ${Math.min(100, Math.max(0, lightness + shade))}%)`,
  )
}
