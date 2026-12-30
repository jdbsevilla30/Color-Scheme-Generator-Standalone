import { linearRgb, linearToHex, luminance } from "./color.js"

export const VISION_MODES = {
  none: "Original colors",
  protanopia: "Protanopia",
  deuteranopia: "Deuteranopia",
  tritanopia: "Tritanopia",
  grayscale: "Grayscale",
}

// Machado, Oliveira & Fernandes (2009), severity 1.0, applied in linear RGB.
// https://doi.org/10.1109/TVCG.2009.113
const MATRICES = {
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
}

export function simulateVision(hex, vision) {
  if (vision === "grayscale") return linearToHex(Array(3).fill(luminance(hex)))
  if (!Object.hasOwn(MATRICES, vision)) return hex
  const [r, g, b] = linearRgb(hex)
  return linearToHex(MATRICES[vision].map(([x, y, z]) => x * r + y * g + z * b))
}
