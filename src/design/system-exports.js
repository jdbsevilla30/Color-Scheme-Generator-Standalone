import { strToU8, zipSync } from "fflate"
import { fontAssets } from "./browser.js"
import { FONT_PATH, cssDeclarations, fontFace } from "./render.js"
import reactSource from "./components.jsx?raw"
import cssSource from "./design-system.css?raw"

// Textareas normalize Windows newlines. Match them in clipboard and ZIP output.
const react = reactSource.replaceAll("\r\n", "\n")
const styles = cssSource.replaceAll("\r\n", "\n")

const px = value => value + "px"

function values(prefix, entries, unit = "") {
  return Object.fromEntries(Object.entries(entries).map(([key, value]) => [
    prefix + key.replace(/[A-Z]/g, letter => "-" + letter.toLowerCase()), value + unit,
  ]))
}

function foundations(system) {
  const type = {}
  for (const [key, t] of Object.entries(system.typography)) {
    Object.assign(type, values(key + "-", {
      font: t.stack, size: px(t.fontSize), mobile: px(t.mobileSize), weight: t.weight,
      leading: t.lineHeight, tracking: t.letterSpacing + "em",
    }))
  }
  return {
    ...type, ...values("space-", system.spacing, "px"), ...values("radius-", system.radius, "px"),
    ...values("border-", system.border, "px"), ...values("shadow-", system.shadows),
    "button-padding": system.buttonStyle === "pill" ? "1.35em" : "12px",
    ...values("element-", system.overrides),
    ...Object.fromEntries(system.palette.map((color, i) => ["swatch-" + (i + 1), color])),
  }
}

function themeValues({ themes, gradient }, mode) {
  const colors = themes[mode]
  function fill(target, fallback) {
    if (gradient?.target !== target) return fallback
    const tint = gradient.tints[mode]
    return (tint === "transparent" ? "" : `linear-gradient(${tint}, ${tint}), `) + gradient.background
  }
  return {
    ...colors,
    "page-fill": fill("page", "var(--ds-background)"),
    "hero-fill": fill("hero", "var(--ds-hero)"),
    "card-fill": fill("cards", "var(--ds-surface)"),
    "button-fill": fill("buttons", "var(--ds-button)"),
  }
}

// Both the live React examples and the downloaded stylesheet use these values.
export function systemProperties(system, mode) {
  const css = values("--ds-", { ...foundations(system), ...themeValues(system, mode) })
  // The editor's Fontsource face uses a different family name than the ZIP.
  for (const [key, type] of Object.entries(system.typography)) {
    if (type.family === "DM Sans") css["--ds-" + key + "-font"] = '"DM Sans Variable", Arial, sans-serif'
  }
  return css
}

function stylesheet(system, font) {
  const root = { ...foundations(system), ...themeValues(system, system.mode) }
  const css = entries => cssDeclarations(values("ds-", entries))
  const blocks = Object.keys(system.themes).map(mode =>
    `[data-ds-theme="${mode}"] {\n${css(themeValues(system, mode))}\n}`)
  return `${font}:root {\n${css(root)}\n}\n${blocks.join("\n")}\n\n${styles}`
}

function tailwindTheme(system) {
  const mappings = {}
  function map(namespace, entries, prefix = "") {
    for (const key of Object.keys(entries)) mappings[namespace + "-" + key] = "var(--ds-" + prefix + key + ")"
  }
  // Tailwind resolves text-hero as a color if the fill and type share a name.
  for (const role of Object.keys(system.themes[system.mode])) {
    const name = role === "hero" ? "hero-background" : role
    mappings["color-" + name] = `var(--ds-${role})`
  }
  map("spacing", system.spacing, "space-")
  map("radius", system.radius, "radius-")
  map("shadow", system.shadows, "shadow-")
  function type(key, mobile = false) {
    const name = "text-" + key + (mobile ? "-mobile" : "")
    mappings[name] = `var(--ds-${key}-${mobile ? "mobile" : "size"})`
    mappings[name + "--line-height"] = `var(--ds-${key}-leading)`
    mappings[name + "--letter-spacing"] = `var(--ds-${key}-tracking)`
    mappings[name + "--font-weight"] = `var(--ds-${key}-weight)`
  }
  for (const [key, settings] of Object.entries(system.typography)) {
    type(key)
    if (settings.mobileSize !== settings.fontSize) type(key, true)
  }
  mappings["font-heading"] = "var(--ds-hero-font)"
  mappings["font-body"] = "var(--ds-body-font)"
  return `@import "./design-system.css";\n\n@theme inline {\n${cssDeclarations(mappings)}\n}\n`
}

function example({ mode }) {
  const sample = theme => `<section class="ds-page" data-ds-theme="${theme}">
    <h2 class="ds-heading">${theme === "light" ? "Light" : "Dark"} theme</h2>
    <article class="ds-card">
      <h3 class="ds-subheading">Join the newsletter</h3>
      <label class="ds-field">Email address<input type="email" placeholder="you@example.com"></label>
      <div>
        <button class="ds-button" type="button">Subscribe</button>
        <button class="ds-button" data-variant="secondary" type="button">Learn more</button>
      </div>
    </article>
    <div class="ds-notice" data-tone="success">Success · Your work is saved.</div>
    <div class="ds-notice" data-tone="warning">Warning · Review your changes.</div>
    <div class="ds-notice" data-tone="error">Error · Check the address.</div>
    <div class="ds-notice" data-tone="info">Info · These controls are examples.</div>
  </section>`
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Design system examples</title>
<link rel="stylesheet" href="design-system.css">
<style>
  body { margin: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr)); }
  section { padding: 5%; display: grid; gap: var(--ds-space-lg); align-content: center; min-height: 100vh; }
  h2, h3 { margin: 0; }
  .ds-card > div { display: flex; flex-wrap: wrap; gap: var(--ds-space-sm); }
</style>
</head>
<body>
  ${sample(mode)}
  ${sample(mode === "light" ? "dark" : "light")}
</body>
</html>\n`
}

export const CODE_FILES = {
  "design-system.css": "CSS", "tailwind.css": "Tailwind v4", "components.jsx": "React", "tokens.json": "Tokens JSON",
}

export function systemFiles(system) {
  const font = Object.values(system.typography).some(t => t.family === "DM Sans") ? fontFace() : ""
  return {
    "tokens.json": JSON.stringify(system, null, 2) + "\n",
    "design-system.css": stylesheet(system, font),
    "tailwind.css": tailwindTheme(system),
    "components.jsx": react,
    "index.html": example(system),
    "README.txt": [
      "Design system", "",
      "Open index.html to compare both themes offline. The controls are examples.",
      "Load design-system.css and add class=\"ds-page\" to the container.",
      `The default theme is ${system.mode}. Set data-ds-theme="light" or "dark" on a container to switch.`,
      "Use var(--ds-primary) with var(--ds-on-primary) for a matching text color.",
      "Use ds-display, ds-heading, ds-subheading and ds-body for typography.",
      ...(font ? ["Keep assets/ beside the CSS for DM Sans and its license."] : []),
      "",
      "Tailwind CSS v4", 'After @import "tailwindcss", add @import "./tailwind.css".',
      "Try bg-primary text-on-primary, rounded-card, p-panel or font-heading text-section.",
      "Use bg-hero-background text-heading font-heading text-hero-mobile sm:text-hero for a responsive title.",
      "",
      "React", "Keep components.jsx beside design-system.css in a project with JSX support.",
      'import { Button, Card, Notice, TextField } from "./components.jsx"',
      '<Card><TextField label="Name" /><Button>Save</Button><Button variant="secondary">Cancel</Button></Card>',
      '<Notice tone="success">Saved</Notice>  // success, warning, error or info',
      "",
      "tokens.json stores both themes and the applied palette. Sizes are in px,",
      "letter spacing in em and line heights are multipliers.",
      "For Figma use design.json from the editor’s Figma tab or the website ZIP.",
      "",
    ].join("\n"),
  }
}

export function archiveSystem(files) {
  const binary = Object.fromEntries(Object.entries(files).map(([name, contents]) => [name, strToU8(contents)]))
  if (files["design-system.css"].startsWith("@font-face")) {
    const { fontBytes, fontLicense } = fontAssets()
    binary[FONT_PATH] = fontBytes
    binary["assets/DM-Sans-OFL.txt"] = strToU8(fontLicense)
  }
  return zipSync(binary)
}
