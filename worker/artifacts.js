import stylesheet from "../src/design/site.css"
import font from "../node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2"
import fontLicense from "../node_modules/@fontsource-variable/dm-sans/LICENSE"
import { exportFiles, zipWebsite } from "../src/design/exports.js"

export function artifact(design, format) {
  if (format === "website.zip") {
    return { body: zipWebsite(design, stylesheet, { fontBytes: new Uint8Array(font), fontLicense }), type: "application/zip" }
  }
  if (format === "palette.json") return { body: JSON.stringify(design.palette, null, 2), type: "application/json" }
  const body = exportFiles(design, stylesheet)[format]
  // Stylesheet downloads and clipboard responses are self-contained.
  const css = format.endsWith(".css")
  return {
    body: css ? body.replace('assets/dm-sans-latin-wght-normal.woff2', fontUrl) : body,
    type: format.endsWith(".json") ? "application/json" : css ? "text/css" : "text/html",
  }
}

const fontUrl = "data:font/woff2;base64," + btoa(Array.from(new Uint8Array(font), (byte) => String.fromCharCode(byte)).join(""))
