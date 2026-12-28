import bundledFont from "@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2?inline"
import fontLicense from "@fontsource-variable/dm-sans/LICENSE?raw"
import stylesheet from "./site.css?raw"
import { exportFiles, zipWebsite } from "./exports.js"
import { fontFace, renderWebsite, siteDocument, usesBundledFont } from "./render.js"

export function previewDocument(design, mode) {
  const site = renderWebsite(design, stylesheet, { preview: true, mode })
  const font = usesBundledFont(site.design) ? fontFace(bundledFont) : ""
  return siteDocument(site, { inlineCss: font + site.css })
}

export function copyArtifact(design, path) {
  return exportFiles(design, stylesheet)[path]
}

export function downloadWebsite(design) {
  const fontBytes = Uint8Array.from(atob(bundledFont.split(",")[1]), (character) => character.charCodeAt(0))
  const zip = zipWebsite(design, stylesheet, { fontBytes, fontLicense })
  const url = URL.createObjectURL(new Blob([zip], { type: "application/zip" }))
  try {
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = `${design.template}-website.zip`
    anchor.click()
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
