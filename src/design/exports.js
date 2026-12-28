import { strToU8, zipSync } from "fflate"
import { FONTS } from "./contract.js"
import { cssDeclarations, FONT_PATH, fontFace, renderWebsite, siteDocument, usesBundledFont } from "./render.js"

function themeArtifacts({ design, tokens }, font) {
  const { heading, body } = design.typography
  const families = { "font-heading": FONTS[heading.font].stack, "font-body": FONTS[body.font].stack }
  const framework = Object.fromEntries(Object.entries(tokens).map(([key, color]) => ["color-site-" + key, color]))
  const shadcn = {
    background: tokens.background, foreground: tokens.text,
    card: tokens.surface, "card-foreground": tokens.text,
    popover: tokens.surface, "popover-foreground": tokens.text,
    primary: tokens.accent, "primary-foreground": tokens["accent-foreground"],
    secondary: tokens.surface, "secondary-foreground": tokens.text,
    muted: tokens.surface, "muted-foreground": tokens.muted,
    accent: tokens.accent, "accent-foreground": tokens["accent-foreground"],
    border: tokens.border, input: tokens.border, ring: tokens.focus,
  }
  const utilities = Object.fromEntries(Object.keys(shadcn).map((key) => ["color-" + key, `var(--${key})`]))
  return {
    "tailwind-theme.css": `/* Design utilities for Tailwind CSS v4 */\n${font}@theme {\n${cssDeclarations({ ...framework, ...families })}\n}\n`,
    "shadcn-theme.css": `/* Generated shadcn/ui theme overrides */\n${font}:root, .dark {\n${cssDeclarations(shadcn)}\n}\n\n@theme inline {\n${cssDeclarations({ ...utilities, ...families })}\n}\n`,
  }
}

export const EXPORT_FORMATS = {
  "index.html": "HTML",
  "styles.css": "CSS",
  "design.json": "Design JSON",
  "tailwind-theme.css": "Tailwind v4 theme CSS",
  "shadcn-theme.css": "shadcn/ui theme CSS",
}

export function exportFiles(input, stylesheet) {
  const site = renderWebsite(input, stylesheet)
  const font = usesBundledFont(site.design) ? fontFace() : ""
  return {
    "index.html": siteDocument(site),
    "styles.css": font + site.css,
    "design.json": JSON.stringify(site.design, null, 2) + "\n",
    ...themeArtifacts(site, font),
    "README.txt": [
      "Website export",
      "",
      "Keep index.html and styles.css in the same directory and serve that directory",
      "with a static server. The page responds to the visitor's window size.",
      "The forms, filters, and commerce controls are sample UI.",
      "",
      "Import design.json in the Color Scheme Generator Figma plugin.",
      "The saved viewport specifies the width of the editable Figma frame.",
      "",
      "For standalone copy and paste, save HTML and CSS under the filenames above.",
      "For Tailwind v4, import tailwind-theme.css in the Tailwind entry stylesheet.",
      "Try bg-site-background, text-site-text, and font-heading.",
      "For shadcn/ui, import shadcn-theme.css after the receiving theme defaults,",
      "or merge its blocks into the theme stylesheet after the corresponding rules.",
      "The snippet applies the selected palette to both light and dark selectors.",
      "It leaves unrelated tokens, such as destructive and sidebar, to the project.",
      ...(font ? [
        "",
        "Keep the assets folder alongside each stylesheet that declares DM Sans.",
        "When merging CSS into a different directory, update the font URL to match.",
        "The assets folder also contains the DM Sans redistribution license.",
      ] : []),
      "",
    ].join("\n"),
  }
}

/** @param {{fontBytes?: Uint8Array, fontLicense?: string}} [assets] */
export function zipWebsite(input, stylesheet, assets = {}) {
  const { fontBytes, fontLicense } = assets
  const files = exportFiles(input, stylesheet)
  /** @type {import("fflate").Zippable} */
  const binary = Object.fromEntries(Object.entries(files).map(([path, value]) => [path, strToU8(value)]))
  if (files["styles.css"].startsWith("@font-face")) {
    if (!fontBytes?.length || !fontLicense) throw new Error("The bundled font could not be included.")
    binary[FONT_PATH] = fontBytes
    binary["assets/DM-Sans-OFL.txt"] = strToU8(fontLicense)
  }
  return zipSync(binary)
}
