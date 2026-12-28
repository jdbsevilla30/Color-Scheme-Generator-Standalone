import { normalizeDesign } from "../src/design/contract.js"

export const palette = {
  seed: "#7652CD", harmony: "monochrome",
  colors: ["#25213A", "#7652CD", "#A692DC", "#EEE8FC", "#FBF9FF"],
  locks: [false, false, false, false, false],
  roles: { background: 4, text: 0, surface: 3, accent: 1 },
}
export const fixture = (overrides = {}) => normalizeDesign({ version: 1, palette, ...overrides })
