import { tint, toOklab } from "./color.js"

// Positive weights blend toward white, negative weights toward black.
// The center is the original sRGB value, even at the gamut boundaries.
const WEIGHTS = [
  [50, 0.94], [100, 0.84], [200, 0.66], [300, 0.44], [400, 0.22],
  [500, 0],
  [600, -0.12], [700, -0.24], [800, -0.36], [900, -0.48], [950, -0.66],
]

export const SHADE_STEPS = WEIGHTS.map(([step]) => step)

export function shadeAt(base, step = 500) {
  if (step === 500) return base
  const weight = WEIGHTS.find(([key]) => key === step)[1]
  return tint(toOklab(base), weight > 0 ? 1 : 0, Math.abs(weight))
}

export function shadeScale(base) {
  const lab = toOklab(base)
  return WEIGHTS.map(([step, weight]) => ({
    step,
    hex: step === 500 ? base : tint(lab, weight > 0 ? 1 : 0, Math.abs(weight)),
  }))
}

export function formatShades(colors, index, format = "css") {
  const scales = {}
  colors.forEach((color, position) => {
    if (index != null && index !== position) return
    scales[`color-${position + 1}`] = Object.fromEntries(shadeScale(color).map(({ step, hex }) => [step, hex]))
  })
  if (format === "json") return JSON.stringify(scales, null, 2) + "\n"
  const properties = Object.entries(scales).flatMap(([name, scale]) =>
    Object.entries(scale).map(([step, hex]) => `  --${name}-${step}: ${hex};`),
  )
  return `${format === "tailwind" ? "@theme" : ":root"} {\n${properties.join("\n")}\n}\n`
}
