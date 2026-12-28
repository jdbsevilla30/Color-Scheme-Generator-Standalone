import bundledFont from "@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2?inline"
import stylesheet from "./site.css?raw"
import { fontFace, renderVisualDesign, siteDocument, usesBundledFont } from "./render.js"

export function previewDocument(design) {
  const site = renderVisualDesign(design, stylesheet)
  const font = usesBundledFont(design) ? fontFace(bundledFont) : ""
  return siteDocument(site, { inlineCss: font + site.css })
}
