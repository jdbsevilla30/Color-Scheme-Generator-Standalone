import { FONTS, VIEWPORTS, normalizeDesign, resolveTokens, textMetrics } from "../src/design/contract.js"
import { resolvePageSettings } from "../src/design/customization.js"
import { DEFAULT_OVERLAY_OPACITY, elementOverrides, outlineButton } from "../src/design/element-colors.js"
import { designSystem } from "../src/design/system.js"
import { LAYOUT, TEMPLATE_MODELS } from "../src/design/templates.js"
import { buttonTextColor } from "../src/lib/preview.js"
import { placedGradient } from "../src/lib/gradients.js"

const WEIGHTS = {
  400: ["Regular", "Normal", "Book", "Roman"],
  500: ["Medium"],
  600: ["Semi Bold", "Semibold", "Demi Bold"],
  700: ["Bold"],
}

export function fontCandidates(settings, available) {
  const { label, families } = FONTS[settings.font]
  const byFamily = new Map()
  for (const font of available) {
    if (!byFamily.has(font.family)) byFamily.set(font.family, [])
    byFamily.get(font.family).push(font)
  }
  const all = new Set([...families, "Inter", "Arial", ...byFamily.keys()])
  const candidates = []
  for (const family of all) {
    const fonts = byFamily.get(family) ?? []
    const preferred = fonts.filter(font => WEIGHTS[settings.weight].includes(font.style))
    const defaults = fonts.filter(font => WEIGHTS[400].includes(font.style))
    for (const font of new Set([...preferred, ...defaults, ...fonts])) {
      candidates.push({
        font,
        substitution: family === label && preferred.includes(font) ? null
          : `${label} ${settings.weight} → ${font.family} ${font.style}`,
      })
    }
  }
  return candidates
}

// Use the same token names as the code exports. Explicit element colors stay
// independent. Otherwise bind the layer to its inherited role, so a variable
// edit also changes every affected component instance.
function figmaThemes(design, system) {
  const result = {}
  for (const [mode, colors] of Object.entries(system.themes)) {
    const base = resolveTokens(design.palette, mode, design.themes?.[mode])
    const overrides = system.overrides
    const palette = Object.fromEntries(system.palette.map((hex, i) => ["palette/" + (i + 1), hex]))
    result[mode] = {
      ...colors, ...palette,
      ...(overrides.page && { "base/page": base.background }),
      ...(overrides.card && { "base/surface": base.surface }),
      ...(overrides.logo && { "on-logo": buttonTextColor(overrides.logo) }),
      ...(overrides.illustration && { "on-illustration": buttonTextColor(overrides.illustration) }),
      ...Object.fromEntries(Object.entries(overrides).map(([key, hex]) => ["element/" + key, hex])),
    }
  }
  return result
}

export function designToFigma(input) {
  const design = normalizeDesign(input)
  const system = designSystem(design)
  const { width } = VIEWPORTS[design.viewport]
  const model = TEMPLATE_MODELS[design.template]
  const { fields, variables, showThemeSwitch, imageFit } = resolvePageSettings(model, design)
  const { name: title, mode, spacing, radius, shadows, border } = system
  const media = design.media
  const custom = elementOverrides(design)
  const element = (key, fallback) => custom[key] ? "element/" + key : fallback
  const paper = custom.page ? "base/page" : "background"
  const surface = custom.card ? "base/surface" : "surface"
  const narrow = width < LAYOUT.mobile
  const small = width < LAYOUT.tablet
  const inner = Math.min(width - 2 * (narrow ? LAYOUT.mobileGutter : LAYOUT.gutter), LAYOUT.maxWidth)
  const pageGutter = (width - inner) / 2
  const gap = narrow ? LAYOUT.mobileSectionGap * variables.density : spacing.section
  const gradient = placedGradient(design.gradient)
  const paint = target => gradient?.target === target ? target : undefined
  const metrics = {}
  for (const key of ["hero", "section", "card", "body"]) metrics[key] = textMetrics(design.typography, key, width)
  metrics.wordmark = { ...metrics.card, fontSize: Math.round(metrics.body.fontSize * 1.14), lineHeight: 1.2 }
  const frame = (name, children, props) => ({
    kind: "frame", name, direction: "VERTICAL", padding: [0, 0], gap: spacing.md, children, ...props,
  })
  const text = (name, value, type = "body", ink = "text", props) => ({
    kind: "text", name, value, type, ink, metrics: metrics[type], ...props,
  })
  const shadow = key => shadows[key] !== "none" ? key : undefined

  function action(label, secondary = false) {
    const outline = outlineButton(design)
    const accent = element("button", outline ? element("border", "primary") : "primary")
    const ink = element("buttonText", outline ? "text" : custom.button ? "button-text" : "on-primary")
    const component = secondary ? "Secondary button" : "Button"
    const long = label.length > 20
    return frame(label, [text("Label", label, "body", secondary ? "on-secondary" : ink, { width: long ? undefined : "hug" })], {
      component, width: long ? undefined : "hug", center: true, minHeight: 42,
      radius: radius.button, radiusRole: "button", shadow: shadow("button"),
      padding: [8, system.buttonStyle === "pill" ? 1.35 * metrics.body.fontSize : 12],
      fill: secondary ? "secondary" : outline ? paper : accent,
      stroke: secondary ? "secondary" : element("button", element("border", "primary")), strokeWeight: secondary ? 1 : border.button,
      gradient: secondary ? undefined : paint("buttons"),
    })
  }

  function control(name, value, component = "Input", ink = "text") {
    return frame(name, [text("Value", value, "body", ink)], {
      component, fill: paper, stroke: "border",
      radius: radius.control, radiusRole: "control", minHeight: 42, padding: [8, 12],
    })
  }

  function panel(name, children, component, article = true) {
    return frame(name, children, {
      component, fill: "surface", stroke: !article || border.card ? "border" : undefined,
      padding: [spacing.panel, spacing.panel], paddingRole: "panel", radius: radius.card, radiusRole: "card",
      shadow: article ? shadow("card") : undefined, gradient: article ? paint("cards") : undefined,
    })
  }

  function artwork(asset, available) {
    const logo = asset === "logo"
    const hero = asset === "hero"
    const upload = logo ? media?.logoUpload : hero && media?.imageUpload
    const preset = logo ? media?.logo ?? model.logo : hero ? media?.image ?? model.image : asset
    if (!upload && preset === "none") return null
    const label = logo ? "Logo" : hero ? "Hero image" : "Card illustration"
    if (!upload && preset === "monogram") {
      return frame(label, [text("Initials", fields.initials, "body", custom.logo ? "on-logo" : "on-primary", { width: "hug" })],
        { fixedWidth: 36, height: 36, center: true, radius: 18, fill: element("logo", "primary") })
    }
    const accent = logo ? "logo" : "illustration"
    const fixedWidth = logo ? 34 : available
    return {
      kind: upload ? "image" : "vector", name: label, asset: upload ? asset : preset,
      fixedWidth, height: logo ? 34 : Math.round(available * 9 / 14),
      fit: logo || imageFit === "contain" ? "FIT" : "FILL",
      radius: logo ? 0 : hero ? radius.card : radius.control,
      overlay: hero && custom.imageOverlay ? (media?.overlayOpacity ?? DEFAULT_OVERLAY_OPACITY) / 100 : 0,
      inks: {
        accent: element(accent, "primary"), "accent-foreground": custom[accent] ? "on-" + accent : "on-primary",
        surface: element("imageBackground", surface), background: paper, text: "text",
      },
    }
  }

  function convert(item, available = inner) {
    const { layout, name, tag, component, children, edit, attrs = {} } = item
    const value = edit ? fields[edit] : item.text
    const nested = (size = available) => children.map(child => convert(child, size)).filter(Boolean)
    if (item.asset) return artwork(item.asset, available)
    if (layout === "register-only" || attrs["data-action"] === "register" || layout === "annual-price") return null
    if (layout === "button") return action(value)
    if (layout === "control") {
      const content = tag === "select" ? children[0].text + "  ▾" : attrs.value || attrs.placeholder || name
      return control(name, content, component, attrs.placeholder ? "muted" : "text")
    }
    if (attrs.type === "checkbox") return text(name, "☐", "body", "text", { width: "hug" })
    if (tag === "progress") {
      const progress = frame("Progress", [], { height: 8, fill: "primary", fixedWidth: available * attrs.value / attrs.max })
      return frame(name, [progress], { fill: paper, radius: 4 })
    }
    if (value !== undefined) {
      const type = edit === "siteName" ? "wordmark" : item.type ?? "body"
      const ink = edit ? element(edit, item.ink ?? "text") : item.ink ?? "text"
      return text(edit || name, tag === "li" ? "• " + value : value, type, ink)
    }
    if (layout === "grid") {
      const columns = narrow ? 1 : small ? 2 : 3
      const rows = []
      const size = (available - (columns - 1) * spacing.lg) / columns
      for (let i = 0; i < children.length; i += columns) {
        const cards = children.slice(i, i + columns).map(child => ({ ...convert(child, size), fixedWidth: size }))
        rows.push(frame("Row " + (rows.length + 1), cards, { direction: "HORIZONTAL", gap: spacing.lg, align: "MIN" }))
      }
      return frame(name, rows, { gap: spacing.lg })
    }
    if (layout === "bar") {
      const header = tag === "header"
      const contents = nested()
      if (header && showThemeSwitch) contents.push(text("Theme switch", (mode === "dark" ? "☑" : "☐") + " Dark mode"))
      if (!small) {
        for (const child of contents.slice(1)) child.width = "hug"
      }
      return frame(name, contents, {
        direction: small ? "VERTICAL" : "HORIZONTAL", padding: [16 * variables.density, pageGutter],
        gap: spacing.lg, fill: element(header ? "header" : "footerBackground", surface), stroke: "border",
      })
    }
    if (layout === "wordmark") return frame(name, nested(), { direction: "HORIZONTAL", gap: 8 })
    if (layout === "row" || layout === "table-row" || layout === "line" || layout === "switch") {
      const table = layout === "table-row"
      const stack = narrow && !table && layout !== "switch" && tag !== "nav"
      const contents = nested()
      if (tag === "nav" && !small) contents.forEach(child => { child.width = "hug" })
      return frame(name, contents, {
        direction: stack ? "VERTICAL" : "HORIZONTAL", gap: table ? 10 : spacing.lg,
        padding: table ? [10, 10] : [0, 0], stroke: table ? "border" : undefined,
        fill: item.fill === "surface" ? surface : undefined,
      })
    }
    if (layout === "content") {
      let content = nested()
      // The feed and account templates use a main column and a sidebar.
      if (!small && ["social", "auth"].includes(design.template)) {
        const index = design.template === "auth" && content[0].children.length === 1 ? 0 : 1
        const columns = children.slice(index, index + 2).map((child, i) => {
          const size = (inner - gap) * (i ? 0.4 : 0.6)
          return { ...convert(child, size), fixedWidth: size }
        })
        content.splice(index, 2, frame("Columns", columns, { direction: "HORIZONTAL", gap, align: "MIN" }))
      }
      return frame(name, content, { padding: [gap, pageGutter], gap })
    }
    if (layout === "hero") {
      const vertical = narrow ? 12 : 28
      const pad = custom.hero || paint("hero") ? vertical : 0
      const row = width >= 760
      const size = available - 2 * pad
      const image = artwork("hero", row ? (size - gap) / 2.06 : size)
      const content = [convert(children[0], image && row ? size - gap - image.fixedWidth : size)]
      if (image) {
        if (row && design.template === "fashion") content.unshift(image)
        else content.push(image)
      }
      return frame(name, content, {
        direction: image && row ? "HORIZONTAL" : "VERTICAL", padding: [vertical * variables.density, pad],
        gap: row ? gap : 20 * variables.density, fill: element("hero"), gradient: paint("hero"), radius: radius.card,
      })
    }
    if (layout === "panel") {
      const width = tag === "form" ? Math.min(576, available) : available
      const result = panel(name, nested(width - 2 * spacing.panel), component, tag === "article")
      if (tag === "form") result.fixedWidth = width
      return result
    }
    if (tag === "section") {
      const fill = element(children[0].edit + "Background")
      const pad = fill ? spacing.panel : 0
      return frame(name, nested(available - 2 * pad), { fill, radius: radius.card, padding: [pad, pad] })
    }
    if (layout === "field") return frame(name, nested(), { gap: 4 })
    if (layout === "artwork") return frame(name, nested(), { minHeight: 132, center: true, fill: element("imageBackground", paper), radius: radius.card })
    if (layout?.startsWith("paper-")) {
      const [fixedWidth, height] = layout === "paper-deskpad" ? [112, 76] : layout === "paper-cards" ? [94, 64] : [82, 96]
      return frame(name, [], { fixedWidth, height, radius: 3, fill: element("illustration", "primary"), stroke: "border" })
    }
    if (layout === "detail") return frame(name, nested(), { stroke: "border", padding: [10, 10] })
    return frame(name, nested(), { gap: layout === "table" ? 0 : spacing.md })
  }

  return {
    title, width, mode, metrics, typography: design.typography, themes: figmaThemes(design, system),
    spacing, radius, gradient, tint: system.gradient?.tints[mode], palette: system.palette,
    buttonStyle: system.buttonStyle,
    root: frame(title + " · " + width + " px", model.tree.map(item => convert(item)), {
      fixedWidth: width, gap: 0, fill: "background", gradient: paint("page"),
    }),
    library: [
      action("Primary action"), action("Secondary action", true),
      control("Text field", "Enter text", "Input", "muted"),
      panel("Card", [text("Title", "Card heading", "card"), text("Body", "Add your description here.")], "Card"),
      ...["success", "warning", "error", "info"].map(tone => frame(tone, [
        text("Message", tone[0].toUpperCase() + tone.slice(1), "body", "on-" + tone),
      ], { component: "Notice / " + tone, fill: tone, radius: radius.control, radiusRole: "control", padding: [spacing.sm, spacing.md] })),
    ],
  }
}
