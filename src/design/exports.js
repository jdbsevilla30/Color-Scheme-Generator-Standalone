import { strToU8, zipSync } from "fflate"
import { FONTS, designMode, resolveTokens } from "./contract.js"
import { elementOverrides } from "./element-colors.js"
import { cssDeclarations, FONT_PATH, fontFace, renderWebsite, siteDocument, usesBundledFont } from "./render.js"

function siteUtilities(tokens) {
  return Object.fromEntries(Object.entries(tokens).map(([key, color]) => ["color-site-" + key, color]))
}

function shadcnColors(tokens) {
  return {
    background: tokens.background, foreground: tokens.text,
    card: tokens.surface, "card-foreground": tokens.text,
    popover: tokens.surface, "popover-foreground": tokens.text,
    primary: tokens.accent, "primary-foreground": tokens["accent-foreground"],
    ...(tokens.hover && { "primary-hover": tokens.hover, "primary-hover-foreground": tokens["hover-foreground"] }),
    secondary: tokens.surface, "secondary-foreground": tokens.text,
    muted: tokens.surface, "muted-foreground": tokens.muted,
    accent: tokens.accent, "accent-foreground": tokens["accent-foreground"],
    border: tokens.border, input: tokens.border, ring: tokens.focus,
  }
}

function themeArtifacts({ design, tokens }, font) {
  const { heading, body } = design.typography
  const families = { "font-heading": FONTS[heading.font].stack, "font-body": FONTS[body.font].stack }
  // Provide explicit element overrides as extra utilities. Keep the underlying
  // palette roles available to the receiving project.
  const elements = Object.fromEntries(Object.entries(elementOverrides(design)).map(([key, value]) =>
    ["element-" + key.replace(/[A-Z]/g, char => "-" + char.toLowerCase()), value]))
  const framework = {
    ...siteUtilities(tokens),
    ...Object.fromEntries(Object.entries(elements).map(([key, color]) => ["color-" + key, color])),
  }
  const shadcn = { ...shadcnColors(tokens), ...elements }
  const utilities = Object.fromEntries(Object.keys(shadcn).map((key) => ["color-" + key, `var(--${key})`]))
  // Default to the visible site. A receiving app can switch to the opposite
  // theme using the same colors as the preview's checkbox.
  const mode = design.initialMode ?? designMode(design)
  const other = mode === "dark" ? "light" : "dark"
  const alternate = design.palette.assignment && resolveTokens(design.palette, other, design.themes?.[other])
  const variant = map => alternate ? `\n.${other} {\n${cssDeclarations(map(alternate))}\n}\n` : ""
  return {
    "tailwind-theme.css": `/* Design utilities for Tailwind CSS v4 */\n${font}@theme {\n${cssDeclarations({ ...framework, ...families })}\n}\n${variant(siteUtilities)}`,
    "shadcn-theme.css": `/* Generated shadcn/ui theme overrides */\n${font}:root, .${alternate ? mode : "dark"} {\n${cssDeclarations(shadcn)}\n}\n${variant(shadcnColors)}\n@theme inline {\n${cssDeclarations({ ...utilities, ...families })}\n}\n`,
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
      "The design.json file records the palette, template and website settings.",
      "Select Design system then Figma in the editor to download the local plugin.",
      "Import design.json there to create editable frames and design variables.",
      ...(site.design.media?.imageUpload || site.design.media?.logoUpload ? [
        "Your resized images are embedded in index.html and design.json.",
        "Share those files only with people who should see the images.",
      ] : []),
      "",
      "For standalone copy and paste, save HTML and CSS under the filenames above.",
      "For Tailwind v4, import tailwind-theme.css in the Tailwind entry stylesheet.",
      "Try bg-site-background, text-site-text, and font-heading.",
      ...(site.design.elementColors ? [
        "Custom website colors add element utilities to both theme files.",
        "For example, a custom heading color provides text-element-heading.",
      ] : []),
      "For shadcn/ui, import shadcn-theme.css after the receiving theme defaults,",
      "or merge its blocks into the theme stylesheet after the corresponding rules.",
      ...(site.design.palette.assignment ? [
        "Both theme files start in the exported website mode. To switch modes,",
        "apply .light or .dark to the root element. Use one class at a time.",
      ] : ["The snippet applies the selected palette to both light and dark selectors."]),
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
