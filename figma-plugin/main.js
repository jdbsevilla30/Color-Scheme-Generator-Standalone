import { importDesign } from "./adapter.js"

figma.showUI(__html__, { width: 420, height: 430, themeColors: true })
let importing = false
figma.ui.onmessage = async (message) => {
  if (message?.type !== "import" || importing) return
  importing = true
  try {
    const result = await importDesign(figma, message.json, message.images)
    figma.ui.postMessage({ type: "imported", ...result })
  } catch (error) {
    figma.ui.postMessage({ type: "error", message: error.message || "Figma could not import this design." })
  } finally {
    importing = false
  }
}
