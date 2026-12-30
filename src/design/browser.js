import bundledFont from "@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2?inline"
import fontLicense from "@fontsource-variable/dm-sans/LICENSE?raw"
import stylesheet from "./site.css?raw"
import { exportFiles, zipWebsite } from "./exports.js"
import { fontFace, renderWebsite, siteDocument, usesBundledFont } from "./render.js"

export function previewDocument(design, mode, vision) {
  const site = renderWebsite(design, stylesheet, { preview: true, mode, vision })
  const font = usesBundledFont(site.design) ? fontFace(bundledFont) : ""
  return siteDocument(site, { inlineCss: font + site.css })
}

export function copyArtifact(design, path) {
  return exportFiles(design, stylesheet)[path]
}

export function fontAssets() {
  const fontBytes = Uint8Array.from(atob(bundledFont.split(",")[1]), (character) => character.charCodeAt(0))
  return { fontBytes, fontLicense }
}

export function downloadWebsite(design) {
  const zip = zipWebsite(design, stylesheet, fontAssets())
  downloadFile(`${design.template}-website.zip`, zip, "application/zip")
}

export function downloadUrl(filename, url) {
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = filename
  anchor.click()
}

export function downloadFile(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  try {
    downloadUrl(filename, url)
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
