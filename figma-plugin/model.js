import { FONTS, VIEWPORTS, normalizeDesign, resolveTokens, textMetrics } from "../src/design/contract.js"
import { LAYOUT, TEMPLATE_MODELS } from "../src/design/templates.js"

const WEIGHTS = {
  400: ["Regular", "Normal", "Book", "Roman"],
  500: ["Medium"],
  600: ["Semi Bold", "Semibold", "Demi Bold"],
  700: ["Bold"],
}

export function fontCandidates(settings, available) {
  const { label, families } = FONTS[settings.font]
  const inFamily = (family) => available.filter((font) => font.family === family)
  const matchingWeight = (fonts) => fonts.filter((font) => WEIGHTS[settings.weight].includes(font.style))
  const fontName = ({ family, style }) => family + " " + style
  const all = [...new Set([...families, "Inter", "Arial", ...available.map((font) => font.family)])]
  return all.flatMap((family) => {
    const fonts = inFamily(family)
    const preferred = matchingWeight(fonts)
    const defaults = fonts.filter((font) => WEIGHTS[400].includes(font.style))
    return [...new Set([...preferred, ...defaults, ...fonts])].map((font) => ({
      font,
      substitution: family === label && preferred.includes(font) ? null : `${label} ${settings.weight} → ${fontName(font)}`,
    }))
  })
}

export function designToFigma(input) {
  const design = normalizeDesign(input)
  const width = VIEWPORTS[design.viewport]
  const { title, tree } = TEMPLATE_MODELS[design.template]
  const narrow = width < LAYOUT.mobile
  const gutter = narrow ? LAYOUT.mobileGutter : LAYOUT.gutter
  const inner = Math.min(width - 2 * gutter, LAYOUT.maxWidth)
  const pageGutter = (width - inner) / 2
  const sectionGap = narrow ? LAYOUT.mobileSectionGap : LAYOUT.sectionGap

  function convert(item) {
    const { layout, name, tag, component, fill, stroke, children } = item
    const type = item.type ?? "body"
    function label(value, ink = item.ink ?? "text", limit) {
      return { kind: "text", name: "Text", value, type, ink, metrics: textMetrics(design.typography, type, width), limit }
    }

    function frame(overrides = {}, contents = children.map(convert)) {
      return {
        kind: "frame", name, direction: "VERTICAL", padding: [0, 0], gap: LAYOUT.stackGap,
        children: contents, fill, stroke, component, ...overrides,
      }
    }

    if (layout === "button") {
      return frame({ width: "hug", radius: 6, minHeight: 42, padding: [8, 12], stroke: "accent" }, [{ ...label(item.text), width: "hug" }])
    }
    if (layout === "control") {
      const content = tag === "select" ? children[0].text + "  ▾" : item.attrs.placeholder || name
      return frame({ radius: 6, minHeight: 42, padding: [8, 12] }, [label(content, tag === "input" ? "muted" : "text")])
    }
    if (item.text !== undefined) return { ...label(item.text, item.ink, tag === "h1" ? inner * 0.73 : undefined), name }
    if (layout === "grid") {
      const columns = narrow ? 1 : width < LAYOUT.tablet ? 2 : 3
      const rows = []
      for (let i = 0; i < children.length; i += columns) {
        const cards = children.slice(i, i + columns).map((child) => ({
          ...convert(child), fixedWidth: (inner - (columns - 1) * LAYOUT.rowGap) / columns,
        }))
        rows.push(frame({ name: `Row ${rows.length + 1}`, direction: "HORIZONTAL", gap: LAYOUT.rowGap }, cards))
      }
      return frame({ gap: LAYOUT.rowGap }, rows)
    }
    if (layout === "bar") {
      return frame({
        direction: narrow ? "VERTICAL" : "HORIZONTAL", spacing: narrow ? "PACKED" : "SPACE_BETWEEN",
        padding: [16, pageGutter], gap: LAYOUT.rowGap,
      }, children.map((child) => ({ ...convert(child), width: "hug" })))
    }
    if (layout === "row" || layout === "table-row") {
      const table = layout === "table-row"
      const nav = tag === "nav"
      return frame({
        direction: narrow && !nav && !table ? "VERTICAL" : "HORIZONTAL",
        gap: table ? 10 : LAYOUT.rowGap, padding: table ? [10, 10] : [0, 0],
        stroke: table ? "border" : stroke,
      }, children.map((child) => ({ ...convert(child), ...(nav && { width: "hug" }) })))
    }
    if (layout === "content") return frame({ padding: [sectionGap, pageGutter], gap: sectionGap })
    if (layout === "hero") return frame({ padding: [narrow ? 12 : 28, 0] })
    if (layout === "panel") return frame({ padding: [LAYOUT.panelPadding, LAYOUT.panelPadding], radius: LAYOUT.radius })
    if (layout === "field") return frame({ gap: 4 })
    if (layout === "artwork") return frame({ minHeight: 132, center: true, radius: LAYOUT.radius })
    if (layout?.startsWith("paper-")) return frame({ fixedWidth: 94, height: 76, radius: 3 })
    return frame({ gap: layout === "table" ? 0 : LAYOUT.stackGap })
  }

  return {
    title, width, typography: design.typography, tokens: resolveTokens(design.palette),
    root: {
      kind: "frame", name: title + " · " + width + " px", fixedWidth: width,
      direction: "VERTICAL", padding: [0, 0], gap: 0, fill: "background", children: tree.map(convert),
    },
  }
}
